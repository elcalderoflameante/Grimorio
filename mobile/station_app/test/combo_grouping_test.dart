import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:station_app/models/completed_order.dart';
import 'package:station_app/models/station_item.dart';
import 'package:station_app/models/station_item_group.dart';
import 'package:station_app/providers/station_provider.dart';
import 'package:station_app/screens/kds_screen.dart';
import 'package:station_app/widgets/combo_group_header.dart';
import 'package:station_app/widgets/completed_sidebar.dart';
import 'package:station_app/widgets/display_size_scope.dart';
import 'package:station_app/widgets/order_card.dart';
import 'recipe_dialog_test.dart' show RecipeApi;
import 'station_provider_test.dart'
    show FakeAuth, FakeHub, FakeTts, FakeDisplayPreferences;

StationItem dish(
  String id, {
  String? parent = 'combo-a',
  String name = 'Alitas',
  String status = 'Pending',
  String orderId = 'order',
}) => StationItem.fromJson({
  'orderItemId': id,
  'orderId': orderId,
  'orderNumber': 7,
  'orderType': 'DineIn',
  'tableCode': '1',
  'itemName': parent == null
      ? name
      : '$name (Combo: Lunes del mago hambriento)',
  'comboOrderItemId': parent,
  'comboName': parent == null ? null : 'Lunes del mago hambriento',
  'comboQuantity': parent == null ? null : 2,
  'componentName': parent == null ? null : name,
  'promotionName': parent == null ? null : 'Lunes del mago hambriento',
  'quantity': 2,
  'notes': 'Sin picante',
  'isTakeout': true,
  'status': status,
  'confirmedAt': '2026-12-28T10:00:00Z',
  'modifierSelections': [
    {'optionName': 'BBQ', 'quantity': 1},
  ],
});

class GroupingApi extends RecipeApi {
  final updatedIds = <String>[];
  @override
  Future<void> updateItemStatus(String id, String status) async {
    updatedIds.add(id);
    await super.updateItemStatus(id, status);
  }
}

void main() {
  test(
    'groups by order line, not name; ready components stay inside their combo',
    () {
      final groups = StationItemGroup.fromItems([
        dish('a-ready', status: 'Ready'),
        dish('loose', parent: null),
        dish('b', parent: 'combo-b'),
        dish('a-pending'),
        dish('c', parent: 'combo-c', status: 'Ready'),
        dish('other-order', orderId: 'other'),
      ]);
      expect(groups, hasLength(5));
      expect(groups.first.items.map((i) => i.orderItemId), [
        'a-pending',
        'a-ready',
      ]);
      expect(groups.first.readyCount, 1);
      expect(groups.last.first.comboOrderItemId, 'combo-c');
      expect(
        groups.where((g) => g.first.comboOrderItemId == 'combo-a'),
        hasLength(2),
      );
      expect(groups.first.first.comboQuantity, 2);
    },
  );

  test(
    'legacy payloads remain independent without guessing from item names',
    () {
      final legacy = StationItem.fromJson({
        'orderItemId': 'legacy',
        'orderId': 'order',
        'itemName': 'Alitas (Combo: Lunes)',
      });
      expect(legacy.isComboComponent, isFalse);
      expect(legacy.displayName, legacy.itemName);
      expect(
        StationItemGroup.fromItems([legacy, dish('plain', parent: null)]),
        hasLength(2),
      );
    },
  );

  test('a fully ready combo moves below active dishes as a unit', () {
    final groups = StationItemGroup.fromItems([
      dish('a', status: 'Ready'),
      dish('b', status: 'Ready'),
      dish('plain', parent: null),
    ]);
    expect(groups.first.isCombo, isFalse);
    expect(groups.last.items.map((i) => i.orderItemId), ['a', 'b']);
  });

  late GroupingApi api;
  late FakeHub hub;
  late StationProvider provider;
  setUp(() async {
    api = GroupingApi();
    hub = FakeHub();
    provider = StationProvider(
      auth: FakeAuth(),
      hub: hub,
      tts: FakeTts(),
      displayPreferences: FakeDisplayPreferences(),
      apiFactory: (_) => api,
    );
    await provider.init();
  });
  tearDown(() => provider.dispose());

  test(
    'reconnect preserves the parent when ready components come from history',
    () async {
      api.active = [dish('pending')];
      api.completed = [dish('ready', status: 'Ready')];
      await provider.reconnect();
      final groups = StationItemGroup.fromItems(
        provider.orderedGroups.single.value,
      );
      expect(groups, hasLength(1));
      expect(groups.single.items.map((item) => item.orderItemId), [
        'pending',
        'ready',
      ]);
      expect(groups.single.readyCount, 1);
      expect(groups.single.first.comboOrderItemId, 'combo-a');
    },
  );

  for (final size in [const Size(640, 360), const Size(1280, 800)]) {
    testWidgets('combo tree fits the KDS toolbar and order grid at $size', (
      tester,
    ) async {
      PackageInfo.setMockInitialValues(
        appName: 'Grimorio KDS',
        packageName: 'com.grimorio.station_app',
        version: '1.0.22',
        buildNumber: '23',
        buildSignature: '',
      );
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      provider.items = [
        dish('wings'),
        dish('burger', name: 'Hamburguesa con queso y papas', status: 'Ready'),
        dish('plain', parent: null, name: 'Salchipapa'),
      ];
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: provider,
          child: MaterialApp(theme: ThemeData.dark(), home: const KdsScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(ComboGroupHeader), findsOneWidget);
      expect(find.text('Listos: 1/2'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  testWidgets(
    'tree keeps individual actions, options, recipes and additional components',
    (tester) async {
      provider.items = [dish('wings'), dish('fries', name: 'Papas')];
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: provider,
          child: MaterialApp(
            theme: ThemeData.dark(),
            home: Scaffold(
              body: DisplaySizeScope(
                scale: 3,
                child: Consumer<StationProvider>(
                  builder: (_, state, _) => SizedBox(
                    width: 500,
                    child: OrderCard(
                      orderId: 'order',
                      items: state.orderedGroups.single.value,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(ComboGroupHeader), findsOneWidget);
      expect(find.text('2 x Lunes del mago hambriento'), findsOneWidget);
      expect(find.text('Promocion'), findsOneWidget);
      expect(find.text('Listos: 0/2'), findsOneWidget);
      expect(find.text('Alitas'), findsOneWidget);
      expect(find.text('BBQ'), findsNWidgets(2));
      expect(find.text('Sin picante'), findsNWidgets(2));
      expect(find.text('PARA LLEVAR'), findsNWidgets(2));
      await tester.tap(find.text('2 x Lunes del mago hambriento'));
      await tester.pumpAndSettle();
      expect(api.updates, 0);
      await tester.tap(find.text('Alitas'));
      await tester.pumpAndSettle();
      expect(api.updatedIds, ['wings']);
      expect(
        provider.items.singleWhere((i) => i.orderItemId == 'fries').status,
        'Pending',
      );
      await tester.tap(find.byKey(const ValueKey('recipe-wings')));
      await tester.pumpAndSettle();
      expect(api.requestedItem, 'wings');
      expect(api.updates, 1);
      await tester.tap(find.byTooltip('Cerrar receta'));
      await tester.pumpAndSettle();
      hub.onNewItems!([dish('extra', name: 'Hamburguesa')]);
      await tester.pumpAndSettle();
      expect(find.byType(ComboGroupHeader), findsOneWidget);
      expect(find.text('Listos: 0/3'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  for (final width in [140.0, 220.0]) {
    testWidgets(
      'history retains tree and separate same-name combos at width $width',
      (tester) async {
        provider.completedOrders = [
          CompletedOrder(
            orderId: 'order',
            orderNumber: 7,
            orderLabel: 'Mesa 1',
            orderType: 'DineIn',
            completedAt: DateTime.now(),
            items: [
              dish('a', status: 'Ready'),
              dish('b', name: 'Papas', status: 'Ready'),
              dish('c', parent: 'combo-b', status: 'Ready'),
            ],
          ),
        ];
        await tester.pumpWidget(
          ChangeNotifierProvider.value(
            value: provider,
            child: MaterialApp(
              theme: ThemeData.dark(),
              home: Scaffold(body: CompletedSidebar(width: width)),
            ),
          ),
        );
        await tester.tap(find.byTooltip('Ver pedido'));
        await tester.pumpAndSettle();
        expect(find.byType(ComboGroupHeader), findsNWidgets(2));
        expect(find.text('2 x Lunes del mago hambriento'), findsNWidgets(2));
        expect(find.text('Papas'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }
}
