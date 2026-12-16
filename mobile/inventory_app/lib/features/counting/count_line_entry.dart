import 'package:flutter/material.dart';
import '../../api.dart';

/// Keeps input outside the scrolling row so filtering and scrolling never discard it.
class CountLineEntry extends ChangeNotifier {
  CountLineEntry({required this.api, required this.countId, required Json line})
    : _line = line,
      quantity = TextEditingController(
        text: line['quantity']?.toString() ?? '',
      ),
      notes = TextEditingController(text: line['notes'] as String? ?? '') {
    quantity.addListener(_changed);
    notes.addListener(_changed);
    quantityFocus.addListener(_focusChanged);
    notesFocus.addListener(_focusChanged);
  }

  final InventoryApi api;
  final String countId;
  Json _line;
  Json get line => _line;
  String get id => _line['id'] as String;
  final TextEditingController quantity;
  final TextEditingController notes;
  final quantityFocus = FocusNode();
  final notesFocus = FocusNode();
  Future<bool>? _pending;
  bool _disposed = false;
  String? error;
  bool conflict = false;

  String get _text => quantity.text.trim().replaceAll(',', '.');
  num? get value => _text.isEmpty ? null : num.tryParse(_text);
  bool get valid =>
      _text.isEmpty ||
      (RegExp(r'^\d+(\.\d{1,4})?$').hasMatch(_text) &&
          value != null &&
          value!.isFinite &&
          value! >= 0 &&
          value! <= 99999999999999.9999);
  bool get complete => valid && value != null;
  bool get dirty =>
      conflict ||
      !valid ||
      value != _line['quantity'] ||
      notes.text.trim() != (_line['notes'] as String? ?? '').trim();
  bool get saving => _pending != null;

  void _changed() {
    if (!conflict) error = null;
    notifyListeners();
  }

  void _focusChanged() {
    if (!quantityFocus.hasFocus && !notesFocus.hasFocus && dirty) {
      // Explicit save and keyboard Next share this same in-flight operation.
      save();
    }
  }

  Future<bool> save() {
    if (_disposed) return Future.value(false);
    if (_pending != null) return _pending!;
    if (!dirty) return Future.value(true);
    if (conflict) return Future.value(false);
    if (!valid || notes.text.length > 1000) {
      error = 'Ingresa cero o una cantidad positiva con hasta 4 decimales.';
      notifyListeners();
      return Future.value(false);
    }
    final operation = _saveChanges();
    _pending = operation;
    notifyListeners();
    return operation.whenComplete(() {
      _pending = null;
      if (!_disposed) notifyListeners();
    });
  }

  Future<bool> _saveChanges() async {
    error = null;
    try {
      // If the person continues typing during a save, send the new input next.
      // Only this line's response is merged; another row's input is never replaced.
      while (!_disposed && dirty) {
        if (!valid) {
          error = 'Revisa la cantidad: admite hasta 4 decimales.';
          return false;
        }
        final response =
            await api.request('PUT', '/inventory/conteos/$countId/lineas/$id', {
                  'quantity': value,
                  'notes': notes.text.trim(),
                  'previousCountedAt': _line['countedAt'],
                })
                as Json;
        if (_disposed) return false;
        _line = rows(response['lines']).firstWhere((line) => line['id'] == id);
        notifyListeners();
      }
      return !_disposed;
    } catch (e) {
      if (!_disposed) {
        error = errorText(e);
        conflict = error!.toLowerCase().contains('otra persona');
      }
      return false;
    }
  }

  void replaceFromServer(Json line) {
    _line = line;
    conflict = false;
    error = null;
    quantity.text = line['quantity']?.toString() ?? '';
    notes.text = line['notes'] as String? ?? '';
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    quantity.dispose();
    notes.dispose();
    quantityFocus.dispose();
    notesFocus.dispose();
    super.dispose();
  }
}
