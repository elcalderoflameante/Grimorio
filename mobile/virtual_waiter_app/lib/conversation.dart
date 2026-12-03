import 'package:uuid/uuid.dart';
import 'api.dart';

class Conversation {
  Conversation(this.api, this.tableId);
  final BrasaApi api;
  final String tableId;
  final String sessionId = const Uuid().v4();
  final List<({bool user, String text})> messages = [];
  Json? proposal;
  Json? lastReply;
  Json? _pending;
  bool busy = false;
  bool get hasPending => _pending != null;

  Future<void> send(String text) async {
    if (busy) return;
    if (_pending == null) {
      final value = text.trim();
      if (value.isEmpty || value.length > 400) return;
      _pending = {
        'sessionId': sessionId,
        'turnId': const Uuid().v4(),
        'message': value,
      };
      messages.add((user: true, text: value));
    }
    busy = true;
    try {
      final reply = await api.converse(tableId, _pending!);
      if (reply['text'] is! String ||
          (reply['text'] as String).isEmpty ||
          ![
            'message',
            'selection',
            'clarification',
            'request',
            'items',
            'menu',
            'order',
          ].contains(reply['kind'])) {
        throw const BrasaError('Brasa no pudo preparar una respuesta válida.');
      }
      messages.add((user: false, text: reply['text'] as String));
      lastReply = reply;
      if (messages.length > 20) messages.removeRange(0, messages.length - 20);
      if (reply['kind'] == 'selection' || reply['kind'] == 'clarification') {
        proposal = reply;
      }
      _pending = null;
    } finally {
      busy = false;
    }
  }
}
