import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../core/api_config.dart';
import 'api_service.dart' show UnauthorizedException;

class AuthService {
  final http.Client? _client;
  Future<void> _tokenWrites = Future.value();
  AuthService({http.Client? client}) : _client = client;

  static const _keyBranchId = 'login_branch_id';
  static const _keyUserId = 'login_user_id';
  static const _keyToken = 'auth_token';
  static const _keyStationId = 'station_id';
  static const _keyStationName = 'station_name';
  static const _keyStationIds = 'station_ids';
  static const _keyStationNames = 'station_names';

  String get serverUrl => ApiConfig.baseUrl;

  Future<T> _write<T>(Future<T> Function(SharedPreferences prefs) operation) {
    final result = _tokenWrites.then<T>(
      (_) async => operation(await SharedPreferences.getInstance()),
    );
    _tokenWrites = result.then<void>(
      (_) {},
      onError: (Object _, StackTrace _) {},
    );
    return result;
  }

  Map<String, dynamic> _claims(String? token) {
    try {
      final parts = token?.split('.');
      if (parts == null || parts.length != 3) return {};
      return jsonDecode(
            utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
          )
          as Map<String, dynamic>;
    } catch (_) {
      return {};
    }
  }

  // Expiry is for the local warning only; authentication is validated by the API.
  DateTime? getTokenExpiry(String token) {
    final exp = _claims(token)['exp'];
    if (exp is! num || !exp.isFinite || exp <= 0) return null;
    try {
      return DateTime.fromMillisecondsSinceEpoch(
        (exp * 1000).toInt(),
        isUtc: true,
      );
    } catch (_) {
      return null;
    }
  }

  KdsLoginSelection _selection(SharedPreferences prefs) {
    final claims = _claims(prefs.getString(_keyToken));
    return KdsLoginSelection(
      branchId: prefs.getString(_keyBranchId) ?? claims['BranchId'] as String?,
      userId:
          prefs.getString(_keyUserId) ??
          (claims['nameid'] ??
                  claims['sub'] ??
                  claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'])
              as String?,
    );
  }

  Future<KdsLoginSelection> getSavedLogin() async =>
      _selection(await SharedPreferences.getInstance());

  Future<bool> replaceToken(String previous, String next) =>
      _write((prefs) async {
        if (prefs.getString(_keyToken) != previous) return false;
        await prefs.setString(_keyToken, next);
        return true;
      });

  Future<String> renewSession(String token) async {
    final uri = Uri.parse('${ApiConfig.baseUrl}/auth/kds/renew');
    final headers = {
      'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
    };
    final response =
        await (_client?.post(uri, headers: headers) ??
                http.post(uri, headers: headers))
            .timeout(const Duration(seconds: 15));
    if (response.statusCode == 401 || response.statusCode == 403) {
      throw UnauthorizedException();
    }
    if (response.statusCode != 200) {
      throw Exception(
        'No se pudo renovar la sesion (HTTP ${response.statusCode}).',
      );
    }
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    final next = body['accessToken'] as String?;
    if (next == null || getTokenExpiry(next) == null) {
      throw const FormatException('Sesion no valida.');
    }
    return next;
  }

  Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_keyToken);
  }

  Future<List<String>> getSavedStationIds() async {
    final prefs = await SharedPreferences.getInstance();
    final ids = prefs.getStringList(_keyStationIds);
    if (ids != null && ids.isNotEmpty) return ids;

    final legacyId = prefs.getString(_keyStationId);
    if (legacyId == null || legacyId.isEmpty) return [];
    return [legacyId];
  }

  Future<List<String>> getSavedStationNames() async {
    final prefs = await SharedPreferences.getInstance();
    final names = prefs.getStringList(_keyStationNames);
    if (names != null && names.isNotEmpty) return names;

    final legacyName = prefs.getString(_keyStationName);
    if (legacyName == null || legacyName.isEmpty) return [];
    return [legacyName];
  }

  Future<void> saveStations(List<String> ids, List<String> names) =>
      _write((prefs) async {
        await prefs.setStringList(_keyStationIds, ids);
        await prefs.setStringList(_keyStationNames, names);
        if (ids.isNotEmpty) {
          await prefs.setString(_keyStationId, ids.first);
          await prefs.setString(
            _keyStationName,
            names.isNotEmpty ? names.first : '',
          );
        } else {
          await prefs.remove(_keyStationId);
          await prefs.remove(_keyStationName);
        }
      });

  Future<void> clearStation() => _write(_clearStations);

  Future<void> _clearStations(SharedPreferences prefs) async {
    await prefs.remove(_keyStationId);
    await prefs.remove(_keyStationName);
    await prefs.remove(_keyStationIds);
    await prefs.remove(_keyStationNames);
  }

  Future<List<KdsBranch>> getKdsBranches() async {
    final url = Uri.parse('${ApiConfig.baseUrl}/auth/kds/branches');
    final response = await http.get(url).timeout(const Duration(seconds: 15));

    if (response.statusCode != 200) {
      throw Exception('No se pudieron cargar las sucursales.');
    }

    final data = jsonDecode(response.body) as List<dynamic>;
    return data
        .map((e) => KdsBranch.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<KdsUser>> getKdsUsers(String branchId) async {
    final url = Uri.parse(
      '${ApiConfig.baseUrl}/auth/kds/users?branchId=$branchId',
    );
    final response = await http.get(url).timeout(const Duration(seconds: 15));

    if (response.statusCode != 200) {
      throw Exception('No se pudieron cargar los usuarios KDS.');
    }

    final data = jsonDecode(response.body) as List<dynamic>;
    return data
        .map((e) => KdsUser.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<String> login(String branchId, String userId, String pin) async {
    final url = Uri.parse('${ApiConfig.baseUrl}/auth/kds/login');
    final headers = {'Content-Type': 'application/json'};
    final body = jsonEncode({
      'branchId': branchId,
      'userId': userId,
      'pin': pin,
    });
    final response =
        await (_client?.post(url, headers: headers, body: body) ??
                http.post(url, headers: headers, body: body))
            .timeout(const Duration(seconds: 15));

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final token = data['accessToken'] as String?;
      if (token == null || getTokenExpiry(token) == null) {
        throw const FormatException('Sesion no valida.');
      }
      await _write((prefs) async {
        final previousBranch = _selection(prefs).branchId;
        if (previousBranch != null && previousBranch != branchId) {
          await _clearStations(prefs);
        }
        await prefs.setString(_keyBranchId, branchId);
        await prefs.setString(_keyUserId, userId);
        await prefs.setString(_keyToken, token);
      });
      return token;
    } else if (response.statusCode == 401) {
      throw Exception('PIN incorrecto.');
    } else {
      throw Exception('Error del servidor (${response.statusCode}).');
    }
  }

  Future<void> logout() async {
    await _write((prefs) async {
      final saved = _selection(prefs);
      if (saved.branchId != null) {
        await prefs.setString(_keyBranchId, saved.branchId!);
      }
      if (saved.userId != null) {
        await prefs.setString(_keyUserId, saved.userId!);
      }
      await prefs.remove(_keyToken);
    });
  }
}

class KdsLoginSelection {
  final String? branchId;
  final String? userId;
  const KdsLoginSelection({this.branchId, this.userId});
}

class KdsBranch {
  final String id;
  final String name;
  final String code;

  KdsBranch({required this.id, required this.name, required this.code});

  factory KdsBranch.fromJson(Map<String, dynamic> json) => KdsBranch(
    id: json['id'] as String,
    name: json['name'] as String? ?? '',
    code: json['code'] as String? ?? '',
  );
}

class KdsUser {
  final String id;
  final String firstName;
  final String lastName;
  final bool hasKdsPin;

  KdsUser({
    required this.id,
    required this.firstName,
    required this.lastName,
    required this.hasKdsPin,
  });

  String get displayName => '$firstName $lastName'.trim();

  factory KdsUser.fromJson(Map<String, dynamic> json) => KdsUser(
    id: json['id'] as String,
    firstName: json['firstName'] as String? ?? '',
    lastName: json['lastName'] as String? ?? '',
    hasKdsPin: json['hasKdsPin'] as bool? ?? false,
  );
}
