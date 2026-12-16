import 'dart:convert';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:inventory_app/api.dart';
import 'package:inventory_app/main.dart';

Json draft() => {
  'id': 'count',
  'areaName': 'Bar',
  'businessDate': '2026-12-15',
  'status': 'Draft',
  'lines': <Json>[
    {
      'id': 'line',
      'articleName': 'Cerveza',
      'warehouseName': 'Bar',
      'unitSymbol': 'u',
      'quantity': null,
      'countedAt': null,
      'notes': null,
    },
  ],
};
http.Response saved(http.Request request) {
  final result = draft();
  final body = jsonDecode(request.body) as Json;
  (result['lines'] as List).first.addAll({
    'quantity': body['quantity'],
    'notes': body['notes'],
    'countedAt': '2026-12-15T22:00:00Z',
  });
  return http.Response(jsonEncode(result), 200);
}

final quantity = find.byKey(const ValueKey('quantity-line'));

void main() {
  testWidgets(
    'Conflict reload disables editing until the server value arrives',
    (tester) async {
      final remote = Completer<http.Response>();
      final api = InventoryApi(
        client: MockClient((request) async {
          if (request.method == 'PUT') {
            return http.Response(
              '{"message":"Otra persona actualizo este articulo"}',
              400,
            );
          }
          return remote.future;
        }),
      );
      addTearDown(api.close);
      await tester.pumpWidget(
        MaterialApp(
          home: CountPage(api: api, initial: draft()),
        ),
      );
      await tester.enterText(quantity, '2');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Descartar y recargar'));
      await tester.pump();
      expect(tester.widget<TextField>(quantity).enabled, isFalse);
      final latest = draft();
      (latest['lines'] as List).first['quantity'] = 8;
      remote.complete(http.Response(jsonEncode(latest), 200));
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(quantity).enabled, isTrue);
      expect(tester.widget<TextField>(quantity).controller!.text, '8');
    },
  );

  testWidgets(
    'Keyboard Next saves the current row and focuses the following quantity',
    (tester) async {
      final count = draft();
      (count['lines'] as List).add({
        ...((draft()['lines'] as List).first as Json),
        'id': 'next',
        'articleName': 'Agua',
      });
      var saves = 0;
      final api = InventoryApi(
        client: MockClient((request) async {
          saves++;
          final body = jsonDecode(request.body) as Json;
          final id = request.url.path.split('/').last;
          final value = (count['lines'] as List).cast<Json>().singleWhere(
            (l) => l['id'] == id,
          );
          value.addAll({
            'quantity': body['quantity'],
            'notes': body['notes'],
            'countedAt': '2026-12-15T22:00:00Z',
          });
          return http.Response(jsonEncode(count), 200);
        }),
      );
      addTearDown(api.close);
      await tester.pumpWidget(
        MaterialApp(
          home: CountPage(api: api, initial: count),
        ),
      );
      await tester.enterText(quantity, '3');
      await tester.testTextInput.receiveAction(TextInputAction.next);
      await tester.pumpAndSettle();
      final next = find.byKey(const ValueKey('quantity-next'));
      expect(tester.widget<TextField>(next).focusNode!.hasFocus, isTrue);
      await tester.enterText(next, '0');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(saves, 2);
      expect(find.textContaining('2 de 2 guardados'), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets('Going back saves inline input before leaving the count', (
    tester,
  ) async {
    var saves = 0;
    final api = InventoryApi(
      client: MockClient((request) async {
        saves++;
        return saved(request);
      }),
    );
    addTearDown(api.close);
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => CountPage(api: api, initial: draft()),
                ),
              ),
              child: const Text('Abrir área'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Abrir área'));
    await tester.pumpAndSettle();
    await tester.enterText(quantity, '6');
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(saves, 1);
    expect(find.text('Abrir área'), findsOneWidget);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets(
    'A failed save on back keeps the input unless the person discards it',
    (tester) async {
      final api = InventoryApi(
        client: MockClient(
          (_) async => http.Response('{"message":"Sin servidor"}', 503),
        ),
      );
      addTearDown(api.close);
      await tester.pumpWidget(
        MaterialApp(
          home: CountPage(api: api, initial: draft()),
        ),
      );
      await tester.enterText(quantity, '7');
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text('Hay cambios sin guardar'), findsOneWidget);
      await tester.tap(find.text('Seguir contando'));
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(quantity).controller!.text, '7');
    },
  );

  testWidgets('Count preserves server order and refreshes without reordering', (
    tester,
  ) async {
    final count = draft();
    count['lines'] = ['Longaniza', 'Carne', 'Agua']
        .map(
          (name) => <String, dynamic>{
            ...(draft()['lines'] as List).first as Json,
            'id': name,
            'articleName': name,
          },
        )
        .toList();
    final api = InventoryApi(
      client: MockClient((_) async => http.Response(jsonEncode(count), 200)),
    );
    addTearDown(api.close);
    await tester.pumpWidget(
      MaterialApp(
        home: CountPage(api: api, initial: count),
      ),
    );
    expect(
      tester.getTopLeft(find.text('Longaniza')).dy,
      lessThan(tester.getTopLeft(find.text('Carne')).dy),
    );
    await tester.tap(find.byTooltip('Actualizar conteo'));
    await tester.pumpAndSettle();
    expect(
      tester.getTopLeft(find.text('Longaniza')).dy,
      lessThan(tester.getTopLeft(find.text('Carne')).dy),
    );
  });

  testWidgets(
    'Quantity is entered in the list and zero saves with keyboard Done',
    (tester) async {
      var saves = 0;
      final api = InventoryApi(
        client: MockClient((request) async {
          expect(request.method, 'PUT');
          expect(jsonDecode(request.body)['quantity'], 0);
          saves++;
          return saved(request);
        }),
      );
      addTearDown(api.close);
      await tester.pumpWidget(
        MaterialApp(
          home: CountPage(api: api, initial: draft()),
        ),
      );
      expect(find.byType(AlertDialog), findsNothing);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Guardar y enviar (0/1)'),
            )
            .onPressed,
        isNull,
      );
      await tester.enterText(quantity, '0');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(saves, 1);
      expect(find.text('Guardado'), findsOneWidget);
      expect(find.textContaining('1 de 1 guardados'), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Guardar y enviar (1/1)'),
            )
            .onPressed,
        isNotNull,
      );
    },
  );

  testWidgets('Network failure keeps the typed quantity and permits retry', (
    tester,
  ) async {
    var fail = true;
    final api = InventoryApi(
      client: MockClient(
        (request) async => fail
            ? http.Response('{"message":"Servidor no disponible"}', 503)
            : saved(request),
      ),
    );
    addTearDown(api.close);
    await tester.pumpWidget(
      MaterialApp(
        home: CountPage(api: api, initial: draft()),
      ),
    );
    await tester.enterText(quantity, '3,5');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(quantity).controller!.text, '3,5');
    expect(find.textContaining('Tu cantidad sigue aquí.'), findsOneWidget);
    expect(find.textContaining('0 de 1 guardados'), findsOneWidget);
    fail = false;
    await tester.tap(find.text('Reintentar guardado'));
    await tester.pumpAndSettle();
    expect(find.text('Guardado'), findsOneWidget);
  });

  testWidgets(
    'Search preserves unconfirmed input and observations stay inline',
    (tester) async {
      final api = InventoryApi(
        client: MockClient((request) async => saved(request)),
      );
      addTearDown(api.close);
      await tester.pumpWidget(
        MaterialApp(
          home: CountPage(api: api, initial: draft()),
        ),
      );
      await tester.enterText(quantity, '2,5');
      await tester.tap(find.byTooltip('Añadir observación'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('notes-line')),
        'Una botella abierta',
      );
      await tester.enterText(
        find.byKey(const ValueKey('count-search')),
        'sin resultados',
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey('count-search')), '');
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(quantity).controller!.text, '2,5');
      expect(
        tester
            .widget<TextField>(find.byKey(const ValueKey('notes-line')))
            .controller!
            .text,
        'Una botella abierta',
      );
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets(
    'Send saves the current input before asking for final confirmation',
    (tester) async {
      var saves = 0;
      final api = InventoryApi(
        client: MockClient((request) async {
          saves++;
          return saved(request);
        }),
      );
      addTearDown(api.close);
      await tester.pumpWidget(
        MaterialApp(
          home: CountPage(api: api, initial: draft()),
        ),
      );
      await tester.enterText(quantity, '4');
      await tester.pump();
      await tester.tap(find.text('Guardar y enviar (1/1)'));
      await tester.pumpAndSettle();
      expect(saves, 1);
      expect(find.text('¿Enviar conteo?'), findsOneWidget);
      await tester.tap(find.text('Volver'));
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(quantity).controller!.text, '4');
    },
  );
}
