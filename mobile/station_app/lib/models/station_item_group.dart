import 'station_item.dart';

class StationItemGroup {
  final String key;
  final List<StationItem> items;

  StationItemGroup(this.key, this.items);

  StationItem get first => items.first;
  bool get isCombo => first.isComboComponent;
  bool get isReady => items.every((item) => item.status == 'Ready');
  int get readyCount => items.where((item) => item.status == 'Ready').length;

  static List<StationItemGroup> fromItems(List<StationItem> items) {
    final groups = <String, List<StationItem>>{};
    for (final item in items) {
      final key = item.isComboComponent
          ? '${item.orderId}:combo:${item.comboOrderItemId}'
          : '${item.orderId}:item:${item.orderItemId}';
      groups.putIfAbsent(key, () => []).add(item);
    }
    final result = groups.entries
        .map(
          (entry) => StationItemGroup(entry.key, [
            ...entry.value.where((item) => item.status != 'Ready'),
            ...entry.value.where((item) => item.status == 'Ready'),
          ]),
        )
        .toList();
    return [
      ...result.where((group) => !group.isReady),
      ...result.where((group) => group.isReady),
    ];
  }
}
