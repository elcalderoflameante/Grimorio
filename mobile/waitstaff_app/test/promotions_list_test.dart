import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:waitstaff_app/features/orders/data/models/order_models.dart';
import 'package:waitstaff_app/features/orders/presentation/widgets/promotions_list.dart';

PromotionDto promotion(
  String id, {
  bool available = true,
  bool active = true,
}) => PromotionDto(
  id: id,
  name: 'Promoción $id',
  type: 'BuyXPayY',
  buyQuantity: 2,
  payQuantity: 1,
  isActive: active,
  isCurrentlyActive: available,
  description: 'Aplica a los platos seleccionados.',
);

void main() {
  Future<void> showList(
    WidgetTester tester,
    List<PromotionDto> promotions, {
    ValueChanged<PromotionDto>? onSelected,
    double scale = 1,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: MediaQuery(
          data: MediaQueryData(textScaler: TextScaler.linear(scale)),
          child: Scaffold(
            body: PromotionsList(
              promotions: promotions,
              onSelected: onSelected ?? (_) {},
            ),
          ),
        ),
      ),
    );
  }

  testWidgets('distinguishes even promotions of the same type', (tester) async {
    await showList(tester, [promotion('1'), promotion('2')]);
    final benefits = tester.widgetList<Text>(find.text('2x1')).toList();
    expect(benefits, hasLength(2));
    expect(benefits[0].style?.color, isNot(benefits[1].style?.color));
    expect(find.text('Lleva y paga'), findsNWidgets(2));
    expect(find.text('Disponible ahora'), findsNWidgets(2));
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'available first; inactive hidden; unavailable cannot be selected',
    (tester) async {
      final selected = <String>[];
      await showList(tester, [
        promotion('later', available: false),
        promotion('now'),
        promotion('disabled', active: false),
      ], onSelected: (p) => selected.add(p.id));
      expect(find.text('Disponibles ahora (1)'), findsOneWidget);
      expect(find.text('No disponibles ahora (1)'), findsOneWidget);
      expect(find.text('Promoción disabled'), findsNothing);
      expect(
        tester.getTopLeft(find.text('Promoción now')).dy,
        lessThan(tester.getTopLeft(find.text('Promoción later')).dy),
      );
      await tester.tap(find.text('Promoción later'));
      await tester.tap(find.text('Promoción now'));
      expect(selected, ['now']);
    },
  );

  testWidgets('explains empty availability', (tester) async {
    await showList(tester, []);
    expect(find.text('Disponibles ahora (0)'), findsOneWidget);
    expect(
      find.text('No hay promociones disponibles en este momento.'),
      findsOneWidget,
    );
  });

  testWidgets(
    'long names and descriptions fit a narrow phone with large text',
    (tester) async {
      tester.view.physicalSize = const Size(320, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await showList(tester, [
        const PromotionDto(
          id: 'long',
          name: 'Segunda unidad de costillas y platos especiales de la casa',
          type: 'SecondUnitPercentage',
          discountPercent: 50,
          isActive: true,
          isCurrentlyActive: true,
          description:
              'Promoción disponible para compartir en familia. '
              'Consulta los platos participantes antes de agregar al pedido.',
        ),
      ], scale: 2);
      await tester.drag(find.byType(ListView), const Offset(0, -400));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Ver platos →'), findsOneWidget);
    },
  );
}
