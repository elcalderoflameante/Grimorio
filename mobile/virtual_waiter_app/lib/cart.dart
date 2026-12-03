import 'dart:convert';
import 'package:uuid/uuid.dart';
import 'api.dart';

List<Json> groups(Json item) =>
    (item['modifierGroups'] as List? ?? []).cast<Json>();
List<Json> options(Json group) =>
    (group['options'] as List? ?? []).cast<Json>();

class CartLine {
  CartLine(
    this.item, {
    this.quantity = 1,
    Set<String>? selected,
    this.notes = '',
  }) : selected = selected ?? {};
  final Json item;
  int quantity;
  final Set<String> selected;
  String notes;
  double get unitPrice =>
      (item['price'] as num).toDouble() +
      groups(item)
          .expand(options)
          .where((o) => selected.contains(o['id']))
          .fold<double>(
            0,
            (sum, o) => sum + (o['priceDelta'] as num? ?? 0).toDouble(),
          );
  String? get validation {
    if (item['isAvailable'] != true) return 'Este plato no está disponible.';
    if (quantity < 1 || quantity > 20) return 'Cantidad entre 1 y 20.';
    for (final group in groups(item)) {
      final count = options(
        group,
      ).where((o) => selected.contains(o['id'])).length;
      final min = (group['minSelections'] as int? ?? 0);
      final required = group['isRequired'] == true ? (min < 1 ? 1 : min) : min;
      final max = group['maxSelections'] as int? ?? 1;
      if (count < required || count > max) return 'Revisa ${group['name']}.';
    }
    final valid = groups(item)
        .expand(options)
        .where((o) => o['isAvailable'] == true)
        .map((o) => o['id'])
        .toSet();
    if (!selected.every(valid.contains)) {
      return 'Hay opciones que ya no están disponibles.';
    }
    return null;
  }

  Json toJson() => {
    'menuItemId': item['id'],
    'quantity': quantity,
    'expectedUnitPrice': unitPrice,
    'notes': notes.trim(),
    'modifierSelections': [
      for (final id in selected) {'modifierOptionId': id, 'quantity': 1},
    ],
  };
}

class BrasaCart {
  final List<CartLine> lines = [];
  Json? _pending;
  bool busy = false;
  bool get locked => _pending != null;
  double get total => lines.fold(0, (sum, l) => sum + l.unitPrice * l.quantity);
  void add(CartLine line) {
    if (locked) {
      throw const BrasaError('Resuelve el envío pendiente antes de editar.');
    }
    if (lines.length >= 40) {
      throw const BrasaError('Máximo 40 líneas por pedido.');
    }
    lines.add(line);
  }

  Future<Json?> submit(BrasaApi api, String tableId) async {
    if (busy) return null;
    if (_pending == null) {
      if (lines.isEmpty) throw const BrasaError('Agrega un plato primero.');
      for (final line in lines) {
        if (line.validation != null) throw BrasaError(line.validation!);
      }
      // Freeze both payload and key until a definitive response is obtained.
      _pending =
          jsonDecode(
                jsonEncode({
                  'idempotencyKey': const Uuid().v4(),
                  'items': lines.map((l) => l.toJson()).toList(),
                }),
              )
              as Json;
    }
    busy = true;
    try {
      final result = await api.order(tableId, _pending!);
      _pending = null;
      lines.clear();
      return result;
    } on BrasaError catch (error) {
      // Only explicit business rejections prove that the cart may be edited safely.
      if (error.statusCode == 400 ||
          error.statusCode == 409 ||
          error.statusCode == 422) {
        _pending = null;
      }
      rethrow;
    } finally {
      busy = false;
    }
  }
}
