import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:speech_to_text/speech_to_text.dart';

class BrasaVoice extends ChangeNotifier {
  final FlutterTts _tts = FlutterTts();
  final SpeechToText _speech = SpeechToText();
  bool enabled = false, listening = false, speaking = false, busy = false;
  bool onlineVoices = false;
  double rate = .46;
  int beat = 0;
  String? issue;
  List<Map<String, String>> voices = [];
  Map<String, String>? selectedVoice;
  String locale = 'es_EC';
  void Function(String)? onUtterance;
  Timer? _restart;
  Timer? _finish;
  bool _disposed = false, _ready = false;
  int _epoch = 0;
  String _final = '';

  void changed() {
    if (!_disposed) notifyListeners();
  }

  Future<void> start() async {
    if (_disposed) return;
    final startEpoch = ++_epoch;
    issue = null;
    if (!_ready) {
      try {
        final available = await _speech.initialize(
          onError: (error) {
            if (!enabled) return;
            issue =
                'No pude escucharte. Puedes volver a activar el micrófono o escribir.';
            pause();
          },
          onStatus: (status) {
            if (status != 'done' && status != 'notListening') return;
            if (!listening) return;
            // Android can deliver its final transcript after notListening.
            _finish?.cancel();
            _finish = Timer(const Duration(milliseconds: 750), finishUtterance);
          },
        );
        if (!available) throw StateError('speech unavailable');
        final locales = await _speech.locales();
        final spanish = locales
            .where((l) => l.localeId.toLowerCase().startsWith('es'))
            .toList();
        if (spanish.isEmpty) throw StateError('Spanish unavailable');
        locale = spanish
            .firstWhere(
              (l) => l.localeId.replaceAll('-', '_') == 'es_EC',
              orElse: () => spanish.firstWhere(
                (l) => l.localeId.replaceAll('-', '_') == 'es_MX',
                orElse: () => spanish.first,
              ),
            )
            .localeId;
        final raw = await _tts.getVoices;
        voices = (raw as List)
            .whereType<Map>()
            .where((v) => v['locale'].toString().toLowerCase().startsWith('es'))
            .map(
              (v) => {
                'name': v['name'].toString(),
                'locale': v['locale'].toString(),
                'network': v['network_required'].toString(),
              },
            )
            .toList();
        int rank(Map<String, String> v) {
          final l = v['locale']!.replaceAll('_', '-').toLowerCase();
          return l == 'es-ec'
              ? 0
              : l == 'es-mx'
              ? 1
              : l == 'es-us'
              ? 2
              : l == 'es-es'
              ? 9
              : 3;
        }

        voices.sort((a, b) => rank(a).compareTo(rank(b)));
        selectedVoice = voices.where((v) => v['network'] != 'true').firstOrNull;
        _tts.setStartHandler(() {
          speaking = true;
          changed();
        });
        _tts.setProgressHandler((text, start, end, word) {
          beat++;
          changed();
        });
        _tts.setCompletionHandler(() {
          speaking = false;
          changed();
          schedule();
        });
        _tts.setCancelHandler(() {
          speaking = false;
          changed();
        });
        _tts.setErrorHandler((message) {
          speaking = false;
          issue = 'Voz no disponible. Puedes seguir por texto.';
          pause();
        });
        _ready = true;
      } catch (_) {
        issue =
            'El reconocimiento de voz en español no está disponible. Revisa los permisos y el motor de voz de Android.';
        pause();
        return;
      }
    }
    if (_disposed || startEpoch != _epoch) return;
    enabled = true;
    changed();
    await listen();
  }

  Future<void> listen() async {
    if (!enabled || speaking || listening || busy || _disposed) return;
    final epoch = ++_epoch;
    _final = '';
    listening = true;
    changed();
    try {
      await _speech.listen(
        listenOptions: SpeechListenOptions(
          localeId: locale,
          listenFor: const Duration(seconds: 25),
          pauseFor: const Duration(seconds: 3),
          partialResults: true,
          cancelOnError: true,
          listenMode: ListenMode.dictation,
        ),
        onResult: (result) {
          if (epoch != _epoch || !enabled || _disposed) return;
          if (result.finalResult) {
            _final = result.recognizedWords;
            _finish?.cancel();
            _finish = Timer(const Duration(milliseconds: 120), finishUtterance);
          }
        },
      );
    } catch (_) {
      issue = 'No se pudo abrir el micrófono.';
      pause();
    }
  }

  void finishUtterance() {
    if (!enabled || !listening || speaking || busy || _disposed) return;
    listening = false;
    final text = _final.trim();
    _final = '';
    if (text.isEmpty) {
      enabled = false;
    } else {
      busy = true;
      onUtterance?.call(text);
    }
    changed();
  }

  void schedule() {
    _restart?.cancel();
    if (enabled && !busy && !speaking && !listening) {
      _restart = Timer(const Duration(milliseconds: 750), listen);
    }
  }

  Future<void> say(String text) async {
    busy = false;
    if (!enabled || !_ready || _disposed) {
      changed();
      return;
    }
    _restart?.cancel();
    speaking = true;
    _finish?.cancel();
    listening = false;
    _epoch++;
    await _speech.cancel();
    try {
      final voice = selectedVoice;
      if (voice == null || (!onlineVoices && voice['network'] == 'true')) {
        throw StateError('No local voice');
      }
      await _tts.setVoice({'name': voice['name']!, 'locale': voice['locale']!});
      await _tts.setSpeechRate(rate);
      await _tts.speak(text);
    } catch (_) {
      issue = 'Instala una voz en español de Android para escuchar a Brasa.';
      pause();
    }
  }

  void pause() {
    _epoch++;
    enabled = listening = speaking = busy = false;
    _final = '';
    _restart?.cancel();
    _finish?.cancel();
    if (_ready) {
      unawaited(_speech.cancel());
      unawaited(_tts.stop());
    }
    changed();
  }

  @override
  void dispose() {
    pause();
    _disposed = true;
    onUtterance = null;
    super.dispose();
  }
}
