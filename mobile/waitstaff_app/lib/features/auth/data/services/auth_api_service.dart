import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../models/auth_models.dart';

final authApiServiceProvider = Provider<AuthApiService>((ref) {
  return AuthApiService(ref.read(dioProvider));
});

class AuthApiService {
  AuthApiService(this._dio);

  final Dio _dio;

  Future<void> changeOwnPin({
    required String currentPin,
    required String newPin,
    required String confirmPin,
    required String accessToken,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/auth/change-pin',
      data: {
        'currentPin': currentPin,
        'newPin': newPin,
        'confirmPin': confirmPin,
      },
      // Bind this sensitive action to the session that opened the form.
      options: Options(
        extra: const {'skipAuth': true},
        headers: {'Authorization': 'Bearer $accessToken'},
      ),
    );
    if (response.data?['success'] != true) {
      throw const FormatException('El servidor no confirmó el cambio de PIN.');
    }
  }

  Future<AuthSession> login(LoginRequest request) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/auth/login',
      data: request.toJson(),
      options: Options(extra: const {'skipAuth': true}),
    );

    final data = response.data;
    if (data == null) {
      throw const FormatException('Respuesta vacia del servidor');
    }
    if (data['mustChangePassword'] == true) {
      throw DioException(
        requestOptions: response.requestOptions,
        response: Response(
          requestOptions: response.requestOptions,
          statusCode: 403,
          data: {
            'message':
                'Ingresa a la web con tu contrasena temporal y cambiala antes de usar la app.',
          },
        ),
      );
    }

    return AuthSession.fromJson(data);
  }

  Future<List<PinBranch>> getWaitstaffBranches() async {
    final response = await _dio.get<List<dynamic>>(
      '/auth/waitstaff/branches',
      options: Options(extra: const {'skipAuth': true}),
    );
    return (response.data ?? const [])
        .map((item) => PinBranch.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<List<PinUser>> getWaitstaffUsers(String branchId) async {
    final response = await _dio.get<List<dynamic>>(
      '/auth/waitstaff/users',
      queryParameters: {'branchId': branchId},
      options: Options(extra: const {'skipAuth': true}),
    );
    return (response.data ?? const [])
        .map((item) => PinUser.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<AuthSession> loginWithPin({
    required String branchId,
    required String userId,
    required String pin,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/auth/waitstaff/login',
      data: {'branchId': branchId, 'userId': userId, 'pin': pin},
      options: Options(extra: const {'skipAuth': true}),
    );
    if (response.data == null) {
      throw const FormatException('Respuesta vacía del servidor');
    }
    return AuthSession.fromJson(response.data!);
  }
}
