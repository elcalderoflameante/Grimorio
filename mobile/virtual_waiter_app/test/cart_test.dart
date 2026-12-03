import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:virtual_waiter_app/api.dart';
import 'package:virtual_waiter_app/cart.dart';

Json product() => {
  'id': '20000000-0000-4000-8000-000000000002',
  'name': 'Ribeye',
  'isAvailable': true,
  'price': 11.5,
  'modifierGroups': [
    {
      'id': 'term',
      'name': 'Término',
      'isRequired': true,
      'minSelections': 1,
      'maxSelections': 1,
      'options': [
        {
          'id': 'three-quarter',
          'name': '3/4',
          'isAvailable': true,
          'priceDelta': 0,
        },
        {'id': 'medium', 'name': 'Medio', 'isAvailable': true, 'priceDelta': 1},
      ],
    },
  ],
};

void main() {
  test('required modifiers, selection bounds, availability and money', () {
    final line = CartLine(product(), quantity: 2);
    expect(line.validation, 'Revisa Término.');
    line.selected.add('medium');
    expect(line.validation, isNull);
    final cart = BrasaCart()..add(line);
    expect(cart.total, 25);
    expect(line.toJson()['expectedUnitPrice'], 12.5);
    line.selected.add('three-quarter');
    expect(line.validation, isNotNull);
    line.selected
      ..clear()
      ..add('obsolete');
    expect(line.validation, isNotNull);
  });
  test(
    'uncertain submissions freeze payload and reuse the same idempotency key',
    () async {
      final writes = <Json>[];
      final api = BrasaApi(
        baseUrl: 'http://localhost/api',
        client: MockClient((request) async {
          writes.add(jsonDecode(request.body) as Json);
          if (writes.length == 1) {
            return http.Response('{"message":"Lost response"}', 503);
          }
          return http.Response('{"order":{"number":1}}', 200);
        }),
      );
      addTearDown(api.close);
      final cart = BrasaCart()
        ..add(CartLine(product(), quantity: 2, selected: {'medium'}));
      await expectLater(
        cart.submit(api, '10000000-0000-4000-8000-000000000001'),
        throwsA(isA<BrasaError>()),
      );
      expect(cart.locked, true);
      expect(() => cart.add(CartLine(product())), throwsA(isA<BrasaError>()));
      await cart.submit(api, '10000000-0000-4000-8000-000000000001');
      expect(writes[0], writes[1]);
      expect(cart.lines, isEmpty);
      expect(cart.locked, false);
    },
  );
  test('explicit rejection allows reviewing and editing the cart', () async {
    final api = BrasaApi(
      baseUrl: 'http://localhost/api',
      client: MockClient(
        (_) async => http.Response('{"message":"Price changed"}', 409),
      ),
    );
    addTearDown(api.close);
    final cart = BrasaCart()..add(CartLine(product(), selected: {'medium'}));
    await expectLater(
      cart.submit(api, '10000000-0000-4000-8000-000000000001'),
      throwsA(isA<BrasaError>()),
    );
    expect(cart.locked, false);
    expect(cart.lines.length, 1);
  });
}
