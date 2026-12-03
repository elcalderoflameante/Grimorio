import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:virtual_waiter_app/api.dart';
import 'package:virtual_waiter_app/conversation.dart';
import 'package:virtual_waiter_app/main.dart';

const tableId = '10000000-0000-4000-8000-000000000001';
const productId = '20000000-0000-4000-8000-000000000002';
http.Response jsonResponse(Object data, [int status = 200]) => http.Response(
  jsonEncode(data),
  status,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

void main() {
  setUpAll(() async {
    if (!const bool.fromEnvironment('BRASA_CAPTURE')) return;
    TestWidgetsFlutterBinding.ensureInitialized();
    for (final entry in {
      'Lato': 'assets/fonts/Lato-Regular.ttf',
      'Cinzel': 'assets/fonts/Cinzel.ttf',
      'MaterialIcons': 'fonts/MaterialIcons-Regular.otf',
    }.entries) {
      final loader = FontLoader(entry.key)
        ..addFont(rootBundle.load(entry.value));
      await loader.load();
    }
  });
  test('temporary passwords do not establish a kiosk session', () async {
    final api = BrasaApi(
      client: MockClient(
        (_) async => jsonResponse({
          'mustChangePassword': true,
          'accessToken': 'never-stored',
        }),
      ),
      baseUrl: 'http://localhost/api',
    );
    addTearDown(api.close);
    await expectLater(
      api.login('operator@example.invalid', 'test-password'),
      throwsA(isA<BrasaError>()),
    );
    expect(api.authenticated, false);
  });

  test(
    'a failed turn retries the same IDs without duplicating the user message',
    () async {
      final requests = <Json>[];
      final api = BrasaApi(
        baseUrl: 'http://localhost/api',
        client: MockClient((request) async {
          if (request.url.path.endsWith('/auth/login')) {
            return jsonResponse({'accessToken': 'test-token'});
          }
          expect(request.headers['Authorization'], 'Bearer test-token');
          expect(
            request.url.path,
            '/api/kiosk/virtual-waiter/tables/$tableId/conversation',
          );
          requests.add(jsonDecode(request.body) as Json);
          if (requests.length == 1) {
            return jsonResponse({'message': 'Interrupción'}, 503);
          }
          return jsonResponse({
            'kind': 'clarification',
            'text': '¿En qué término?',
            'lines': [],
          });
        }),
      );
      addTearDown(api.close);
      await api.login('operator@example.invalid', 'test-password');
      final chat = Conversation(api, tableId);
      await expectLater(chat.send('Un ribeye'), throwsA(isA<BrasaError>()));
      expect(chat.hasPending, true);
      await chat.send('otro texto no debe reemplazar el intento pendiente');
      expect(requests[0], requests[1]);
      expect(chat.messages.where((m) => m.user).length, 1);
      expect(chat.hasPending, false);
      expect(chat.messages.last.text, '¿En qué término?');
    },
  );

  test('expired sessions clear the token and notify the application', () async {
    var expired = false;
    final api = BrasaApi(
      baseUrl: 'http://localhost/api',
      client: MockClient(
        (request) async => request.url.path.endsWith('/auth/login')
            ? jsonResponse({'accessToken': 'test-token'})
            : jsonResponse({'message': 'Expired'}, 401),
      ),
    );
    addTearDown(api.close);
    api.onExpired = () => expired = true;
    await api.login('operator@example.invalid', 'test-password');
    await expectLater(api.tables(), throwsA(isA<BrasaError>()));
    expect(api.authenticated, false);
    expect(expired, true);
  });

  test('API URL cannot contain embedded credentials or query data', () {
    expect(
      () => BrasaApi(baseUrl: 'https://user:secret@example.invalid/api'),
      throwsArgumentError,
    );
    expect(
      () => BrasaApi(baseUrl: 'https://example.invalid/api?key=secret'),
      throwsArgumentError,
    );
  });

  for (final size in [
    const Size(390, 844),
    const Size(1024, 600),
    const Size(1280, 800),
  ]) {
    testWidgets('login, assigned table, text dialogue and menu fit $size', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final writes = <String>[];
      final api = BrasaApi(
        baseUrl: 'http://localhost/api',
        client: MockClient((request) async {
          final path = request.url.path;
          if (request.method != 'GET') writes.add(path);
          if (path.endsWith('/auth/login')) {
            return jsonResponse({'accessToken': 'test-token'});
          }
          if (path.endsWith('/tables')) {
            return jsonResponse([
              {'id': tableId, 'code': 'VIP 1', 'area': 'Prueba'},
            ]);
          }
          if (path.endsWith('/context')) {
            return jsonResponse({
              'conversationEnabled': true,
              'hasActiveOrder': false,
              'proposalEnabled': true,
              'menu': {
                'items': [
                  {
                    'id': productId,
                    'name': 'Ribeye de prueba',
                    'description': 'Con acompañamiento',
                    'isAvailable': true,
                    'price': 11.5,
                    'modifierGroups': [],
                  },
                ],
              },
            });
          }
          if (path.endsWith('/conversation')) {
            return jsonResponse({
              'kind': 'clarification',
              'text': '¿En qué término?',
              'lines': [
                {
                  'menuItemId': productId,
                  'quantity': 1,
                  'modifierOptionIds': [],
                  'notes': '',
                },
              ],
            });
          }
          throw StateError('Unexpected request: $path');
        }),
      );
      addTearDown(api.close);
      await tester.pumpWidget(BrasaApp(api: api));
      if (const bool.fromEnvironment('BRASA_CAPTURE')) {
        await tester.runAsync(() async {
          final context = tester.element(find.byType(Scaffold));
          await precacheImage(
            const AssetImage('assets/caldero-hall.png'),
            context,
          );
          if (context.mounted) {
            await precacheImage(
              const AssetImage('assets/ecf_logo.png'),
              context,
            );
          }
        });
        await tester.pumpAndSettle();
      }
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Correo'),
        'operator@example.invalid',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Contraseña'),
        'test-password',
      );
      await tester.tap(find.text('Ingresar'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mesa VIP 1'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Tu mensaje'),
        'Un ribeye',
      );
      await tester.tap(find.byTooltip('Enviar'));
      await tester.pumpAndSettle();
      expect(find.text('¿En qué término?'), findsOneWidget);
      expect(find.text('Propuesta por completar'), findsOneWidget);
      if (const bool.fromEnvironment('BRASA_CAPTURE')) {
        await expectLater(
          find.byType(Scaffold),
          matchesGoldenFile(
            '../../../.tmp/kiosk-ui/brasa-${size.width.toInt()}.png',
          ),
        );
      }
      await tester.tap(find.text('Menú'));
      await tester.pumpAndSettle();
      expect(find.text('Ribeye de prueba'), findsOneWidget);
      await tester.tap(find.byTooltip('Agregar Ribeye de prueba'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Agregar una unidad'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Agregar'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Pedido'));
      await tester.pumpAndSettle();
      expect(find.text('2 × Ribeye de prueba'), findsOneWidget);
      expect(find.text('\$23.00'), findsWidgets);
      await tester.tap(find.text('Revisar y confirmar'));
      await tester.pumpAndSettle();
      expect(find.text('¿Confirmar pedido?'), findsOneWidget);
      await tester.tap(find.text('Volver'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Quitar plato'));
      await tester.pumpAndSettle();
      expect(find.text('2 × Ribeye de prueba'), findsNothing);
      expect(tester.takeException(), isNull);
      expect(
        writes.every(
          (path) =>
              path.endsWith('/auth/login') || path.endsWith('/conversation'),
        ),
        true,
      );
      await tester.tap(find.byTooltip('Opciones de mesa'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cerrar sesión'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Cerrar sesión'));
      await tester.pumpAndSettle();
      expect(find.text('Acceso de configuración'), findsOneWidget);
      expect(api.authenticated, false);
    });
  }
}
