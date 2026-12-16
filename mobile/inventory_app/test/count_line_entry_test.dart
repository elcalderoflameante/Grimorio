import 'dart:async';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:inventory_app/api.dart';
import 'package:inventory_app/features/counting/count_line_entry.dart';

Json line({String id = 'line', num? quantity, String? at}) => {
  'id': id,
  'quantity': quantity,
  'notes': null,
  'countedAt': at,
};
http.Response response(Json value) => http.Response(
  jsonEncode({
    'lines': [value],
  }),
  200,
);

void main() {
  test(
    'A conflict cannot be retried until the remote value is explicitly reloaded',
    () async {
      var calls = 0;
      final api = InventoryApi(
        client: MockClient((request) async {
          calls++;
          if (calls == 1) {
            return http.Response(
              '{"message":"Otra persona actualizo este articulo"}',
              400,
            );
          }
          final body = jsonDecode(request.body) as Json;
          expect(body['previousCountedAt'], '2026-12-15T22:00:03Z');
          return response({
            ...line(quantity: body['quantity']),
            'notes': body['notes'],
          });
        }),
      );
      final entry = CountLineEntry(
        api: api,
        countId: 'count',
        line: line(quantity: 1),
      );
      addTearDown(entry.dispose);
      addTearDown(api.close);
      entry.quantity.text = '2';
      expect(await entry.save(), isFalse);
      entry.quantity.text = '1';
      expect(await entry.save(), isFalse);
      expect(calls, 1);
      entry.replaceFromServer(line(quantity: 8, at: '2026-12-15T22:00:03Z'));
      entry.quantity.text = '6';
      expect(await entry.save(), isTrue);
      expect(calls, 2);
    },
  );

  test(
    'A second edit during a save is serialized with the returned timestamp',
    () async {
      final first = Completer<http.Response>();
      final bodies = <Json>[];
      final api = InventoryApi(
        client: MockClient((request) async {
          final body = jsonDecode(request.body) as Json;
          bodies.add(body);
          if (bodies.length == 1) return first.future;
          return response({
            ...line(quantity: body['quantity'], at: '2026-12-15T22:00:01Z'),
            'notes': body['notes'],
          });
        }),
      );
      final entry = CountLineEntry(api: api, countId: 'count', line: line());
      addTearDown(entry.dispose);
      addTearDown(api.close);
      entry.quantity.text = '1';
      final saving = entry.save();
      await Future<void>.delayed(Duration.zero);
      entry.quantity.text = '2,5';
      entry.notes.text = 'Observación nueva';
      first.complete(response(line(quantity: 1, at: '2026-12-15T22:00:00Z')));
      expect(await saving, isTrue);
      expect(bodies.length, 2);
      expect(bodies.last['previousCountedAt'], '2026-12-15T22:00:00Z');
      expect(entry.line['quantity'], 2.5);
      expect(entry.notes.text, 'Observación nueva');
      expect(entry.dirty, isFalse);
    },
  );

  test('Responses for another row do not overwrite this rows input', () async {
    final api = InventoryApi(
      client: MockClient((request) async {
        final body = jsonDecode(request.body) as Json;
        return http.Response(
          jsonEncode({
            'lines': [
              {
                ...line(id: 'a', quantity: body['quantity']),
                'notes': body['notes'],
              },
              line(id: 'b'),
            ],
          }),
          200,
        );
      }),
    );
    final a = CountLineEntry(
      api: api,
      countId: 'count',
      line: line(id: 'a'),
    );
    final b = CountLineEntry(
      api: api,
      countId: 'count',
      line: line(id: 'b'),
    );
    addTearDown(a.dispose);
    addTearDown(b.dispose);
    addTearDown(api.close);
    a.quantity.text = '0';
    b.quantity.text = '9';
    await a.save();
    expect(b.quantity.text, '9');
    expect(b.dirty, isTrue);
    expect(a.line['quantity'], 0);
  });

  test(
    'An empty quantity clears an observation rather than counting zero',
    () async {
      final api = InventoryApi(
        client: MockClient((request) async {
          expect(jsonDecode(request.body)['quantity'], isNull);
          return response({...line(), 'notes': ''});
        }),
      );
      final entry = CountLineEntry(
        api: api,
        countId: 'count',
        line: line(quantity: 5),
      );
      addTearDown(entry.dispose);
      addTearDown(api.close);
      entry.quantity.clear();
      expect(await entry.save(), isTrue);
      expect(entry.complete, isFalse);
      expect(entry.dirty, isFalse);
    },
  );

  test('Invalid input never reaches the server', () async {
    var calls = 0;
    final api = InventoryApi(
      client: MockClient((_) async {
        calls++;
        return response(line());
      }),
    );
    final entry = CountLineEntry(api: api, countId: 'count', line: line());
    addTearDown(entry.dispose);
    addTearDown(api.close);
    for (final value in ['-1', '1.23456', 'no es una cantidad']) {
      entry.quantity.text = value;
      expect(await entry.save(), isFalse);
      expect(entry.error, isNotNull);
    }
    expect(calls, 0);
  });
}
