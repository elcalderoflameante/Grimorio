import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:waitstaff_app/features/auth/data/models/auth_models.dart';
import 'package:waitstaff_app/features/auth/data/services/auth_api_service.dart';
import 'package:waitstaff_app/features/auth/presentation/widgets/account_menu.dart';
import 'package:waitstaff_app/features/auth/presentation/widgets/change_pin_dialog.dart';

void main() {
  final session = AuthSession(
    userId: 'owner',
    email: 'checks@example.invalid',
    firstName: 'Ana',
    lastName: 'Checks',
    accessToken: 'owner-token',
    refreshToken: 'unused',
    expiresAt: DateTime.utc(2099),
    permissions: const [],
  );
  late Dio dio;
  late List<RequestOptions> requests;
  bool? changed;
  void Function(RequestOptions, RequestInterceptorHandler)? reply;
  setUp(() {
    requests = [];
    changed = null;
    reply = null;
    dio = Dio(BaseOptions(baseUrl: 'https://example.invalid/api'));
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (request, handler) {
          requests.add(request);
          if (reply != null) {
            reply!(request, handler);
          } else {
            handler.resolve(
              Response(requestOptions: request, data: {'success': true}),
            );
          }
        },
      ),
    );
  });
  tearDown(() => dio.close());

  Future<void> open(
    WidgetTester tester, {
    double width = 420,
    double scale = 1,
    double keyboard = 0,
  }) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = Size(width, 900);
    tester.view.viewInsets = FakeViewPadding(bottom: keyboard);
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetViewInsets);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authApiServiceProvider.overrideWithValue(AuthApiService(dio)),
        ],
        child: MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                child: const Text('Abrir'),
                onPressed: () async {
                  changed = await showDialog<bool>(
                    context: context,
                    barrierDismissible: false,
                    builder: (_) => ChangePinDialog(session: session),
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Abrir'));
    await tester.pumpAndSettle();
  }

  Future<void> fill(
    WidgetTester tester, {
    String current = '1234',
    String next = '0042',
    String? confirmation,
  }) async {
    for (final entry in {
      'current-pin': current,
      'new-pin': next,
      'confirm-pin': confirmation ?? next,
    }.entries) {
      final field = find.byKey(ValueKey(entry.key));
      await tester.ensureVisible(field);
      await tester.enterText(field, entry.value);
    }
    await tester.ensureVisible(find.text('Guardar PIN'));
  }

  testWidgets(
    'account menu groups PIN change and logout without requiring admin access',
    (tester) async {
      await tester.pumpWidget(
        const ProviderScope(
          child: MaterialApp(home: Scaffold(appBar: null, body: AccountMenu())),
        ),
      );
      await tester.tap(find.byTooltip('Mi cuenta'));
      await tester.pumpAndSettle();
      expect(find.text('Cambiar PIN'), findsOneWidget);
      expect(find.text('Cerrar sesión'), findsOneWidget);
      expect(requests, isEmpty);
    },
  );

  testWidgets(
    'PIN fields are masked and validation blocks incomplete, equal and mismatched values',
    (tester) async {
      await open(tester);
      for (final field in tester.widgetList<TextField>(
        find.byType(TextField),
      )) {
        expect(field.obscureText, isTrue);
        expect(field.enableSuggestions, isFalse);
      }
      await fill(tester, current: '123');
      await tester.tap(find.text('Guardar PIN'));
      await tester.pumpAndSettle();
      expect(requests, isEmpty);
      await fill(tester, next: '1234');
      await tester.tap(find.text('Guardar PIN'));
      await tester.pumpAndSettle();
      expect(
        find.text('El nuevo PIN debe ser diferente del actual.'),
        findsOneWidget,
      );
      await fill(tester, confirmation: '0099');
      await tester.tap(find.text('Guardar PIN'));
      await tester.pumpAndSettle();
      expect(find.text('La confirmación no coincide.'), findsOneWidget);
      expect(requests, isEmpty);
    },
  );

  testWidgets(
    'double submission sends once, preserves leading zeros and binds the original session',
    (tester) async {
      final response = Completer<void>();
      reply = (request, handler) {
        response.future.then(
          (_) => handler.resolve(
            Response(requestOptions: request, data: {'success': true}),
          ),
        );
      };
      await open(tester);
      await fill(tester);
      final save = tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Guardar PIN'),
          )
          .onPressed!;
      save();
      save();
      for (var i = 0; i < 20 && requests.isEmpty; i++) {
        await tester.pump(const Duration(milliseconds: 10));
      }
      expect(requests.length, 1);
      expect(requests.single.path, '/auth/change-pin');
      expect(requests.single.headers['Authorization'], 'Bearer owner-token');
      expect(requests.single.extra['skipAuth'], isTrue);
      expect(requests.single.data, {
        'currentPin': '1234',
        'newPin': '0042',
        'confirmPin': '0042',
      });
      expect(
        tester
            .widget<TextButton>(find.widgetWithText(TextButton, 'Cancelar'))
            .onPressed,
        isNull,
      );
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(ChangePinDialog), findsOneWidget);
      response.complete();
      await tester.pumpAndSettle();
      expect(changed, isTrue);
      expect(find.byType(ChangePinDialog), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'wrong current PIN stays editable and permits an explicit retry',
    (tester) async {
      reply = (request, handler) => handler.reject(
        DioException(
          requestOptions: request,
          type: DioExceptionType.badResponse,
          response: Response(
            requestOptions: request,
            statusCode: 400,
            data: {'message': 'El PIN actual no es correcto.'},
          ),
        ),
      );
      await open(tester);
      await fill(tester);
      await tester.tap(find.text('Guardar PIN'));
      await tester.pumpAndSettle();
      expect(find.text('El PIN actual no es correcto.'), findsOneWidget);
      expect(changed, isNull);
      reply = null;
      await fill(tester, current: '4321');
      await tester.tap(find.text('Guardar PIN'));
      await tester.pumpAndSettle();
      expect(requests.length, 2);
      expect(changed, isTrue);
    },
  );

  testWidgets(
    'connection loss never claims success or automatically resends a credential change',
    (tester) async {
      reply = (request, handler) => handler.reject(
        DioException(
          requestOptions: request,
          type: DioExceptionType.connectionError,
        ),
      );
      await open(tester);
      await fill(tester);
      await tester.tap(find.text('Guardar PIN'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('Es posible que ya se haya aplicado.'),
        findsOneWidget,
      );
      expect(changed, isNull);
      await tester.pump(const Duration(seconds: 10));
      expect(requests.length, 1);
    },
  );

  testWidgets('rate limit is explained without closing the form', (
    tester,
  ) async {
    reply = (request, handler) => handler.reject(
      DioException(
        requestOptions: request,
        type: DioExceptionType.badResponse,
        response: Response(requestOptions: request, statusCode: 429),
      ),
    );
    await open(tester);
    await fill(tester);
    await tester.tap(find.text('Guardar PIN'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Demasiados intentos.'), findsOneWidget);
    expect(changed, isNull);
  });

  testWidgets(
    'form fits a narrow phone with large text and the keyboard visible',
    (tester) async {
      await open(tester, width: 320, scale: 1.5, keyboard: 280);
      await fill(tester);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Guardar PIN'));
      await tester.pumpAndSettle();
      expect(changed, isTrue);
      expect(tester.takeException(), isNull);
    },
  );
}
