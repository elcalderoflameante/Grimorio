import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:station_app/widgets/station_clock.dart';

void main() {
  testWidgets('shows device-local 24-hour time and updates across midnight', (
    tester,
  ) async {
    var now = DateTime(2026, 12, 3, 23, 59, 59);
    await tester.pumpWidget(MaterialApp(home: StationClock(now: () => now)));
    expect(find.text('23:59'), findsOneWidget);
    now = DateTime(2026, 12, 4, 0, 0);
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('00:00'), findsOneWidget);
    expect(find.byTooltip('Hora local del dispositivo'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 2));
    expect(tester.takeException(), isNull);
  });

  testWidgets('refreshes after resume and tolerates device clock corrections', (
    tester,
  ) async {
    var now = DateTime(2026, 12, 3, 14, 30);
    await tester.pumpWidget(MaterialApp(home: StationClock(now: () => now)));
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    now = DateTime(2026, 12, 3, 16, 5);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(find.text('16:05'), findsOneWidget);
    now = DateTime(2026, 12, 3, 16, 4);
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('16:04'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
