import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

typedef Json = Map<String, dynamic>;

class BrasaApi {
  BrasaApi({http.Client? client, String? baseUrl})
    : _client = client ?? http.Client(),
      base = Uri.parse(
        baseUrl ??
            const String.fromEnvironment(
              'API_BASE_URL',
              defaultValue: 'http://10.0.2.2:5186/api',
            ),
      ) {
    if (!base.hasAuthority ||
        base.userInfo.isNotEmpty ||
        base.hasQuery ||
        base.hasFragment ||
        !['http', 'https'].contains(base.scheme) ||
        (kReleaseMode && base.scheme != 'https')) {
      throw ArgumentError(
        'Configura una URL API valida; release requiere HTTPS.',
      );
    }
  }

  final http.Client _client;
  final Uri base;
  String? _token;
  void Function()? onExpired;
  bool get authenticated => _token != null;

  void logout() => _token = null;
  void close() => _client.close();

  Future<void> login(String email, String password) async {
    logout();
    final result =
        await request('POST', '/auth/login', {
              'email': email.trim(),
              'password': password,
            })
            as Json;
    if (result['mustChangePassword'] == true) {
      throw const BrasaError(
        'Cambia tu contraseña temporal desde el ERP antes de ingresar.',
      );
    }
    final token = result['accessToken'];
    if (token is! String || token.isEmpty) {
      throw const BrasaError('No se pudo iniciar la sesión.');
    }
    _token = token;
  }

  Future<List<Json>> tables() async =>
      (await request('GET', '/kiosk/virtual-waiter/tables') as List)
          .cast<Json>();

  Future<Json> context(String tableId) async =>
      await request(
            'GET',
            '/kiosk/virtual-waiter/tables/${_id(tableId)}/context',
          )
          as Json;

  Future<Json> converse(String tableId, Json turn) async =>
      await request(
            'POST',
            '/kiosk/virtual-waiter/tables/${_id(tableId)}/conversation',
            turn,
          )
          as Json;

  Future<Json> order(String tableId, Json body) async =>
      await request(
            'POST',
            '/kiosk/virtual-waiter/tables/${_id(tableId)}/order',
            body,
          )
          as Json;

  Future<Json> service(String tableId, int type) async =>
      await request(
            'POST',
            '/kiosk/virtual-waiter/tables/${_id(tableId)}/request',
            {'type': type},
          )
          as Json;

  Uri? imageUrl(String? path) {
    if (path == null || path.isEmpty) return null;
    final resolved = base.resolve(path);
    if (!['http', 'https'].contains(resolved.scheme) ||
        resolved.userInfo.isNotEmpty ||
        (base.scheme == 'https' && resolved.scheme != 'https')) {
      return null;
    }
    return resolved;
  }

  String _id(String id) {
    if (!RegExp(r'^[a-fA-F0-9-]{36}$').hasMatch(id)) {
      throw ArgumentError('Mesa invalida.');
    }
    return id;
  }

  Future<dynamic> request(String method, String path, [Json? body]) async {
    final uri = Uri.parse(
      '${base.toString().replaceFirst(RegExp(r'/$'), '')}$path',
    );
    final request = http.Request(method, uri)..followRedirects = false;
    request.headers['Content-Type'] = 'application/json';
    if (_token != null) request.headers['Authorization'] = 'Bearer $_token';
    if (body != null) request.body = jsonEncode(body);
    final response = await (() async => http.Response.fromStream(
      await _client.send(request),
    ))().timeout(const Duration(seconds: 35));
    dynamic data;
    try {
      data = jsonDecode(utf8.decode(response.bodyBytes));
    } catch (_) {
      data = null;
    }
    if (response.statusCode == 401 && _token != null) {
      logout();
      onExpired?.call();
      throw const BrasaError('La sesión venció. Ingresa nuevamente.');
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw BrasaError(
        data is Map && data['message'] is String
            ? data['message'] as String
            : response.statusCode == 404
            ? 'El kiosco o la mesa no están habilitados en este entorno.'
            : response.statusCode == 403
            ? 'Tu usuario no tiene permiso para configurar el kiosco.'
            : response.statusCode == 429
            ? 'Espera un momento antes de continuar.'
            : 'No se pudo completar la operación (${response.statusCode}).',
        statusCode: response.statusCode,
      );
    }
    if (data == null) {
      throw const BrasaError('Respuesta del servidor no válida.');
    }
    return data;
  }
}

class BrasaError implements Exception {
  const BrasaError(this.message, {this.statusCode});
  final String message;
  final int? statusCode;
  @override
  String toString() => message;
}
