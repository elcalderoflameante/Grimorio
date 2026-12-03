import 'dart:async';
import 'package:flutter/material.dart';

class StationClock extends StatefulWidget {
  final DateTime Function()? now;

  const StationClock({super.key, this.now});

  @override
  State<StationClock> createState() => _StationClockState();
}

class _StationClockState extends State<StationClock>
    with WidgetsBindingObserver {
  late DateTime _time;
  late final Timer _timer;

  DateTime _readTime() => (widget.now ?? DateTime.now)().toLocal();

  @override
  void initState() {
    super.initState();
    _time = _readTime();
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => _refresh());
  }

  void _refresh() {
    final next = _readTime();
    if (next.hour != _time.hour || next.minute != _time.minute) {
      setState(() => _time = next);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  @override
  void dispose() {
    _timer.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final formatted =
        '${_time.hour.toString().padLeft(2, '0')}:'
        '${_time.minute.toString().padLeft(2, '0')}';
    return Center(
      child: Tooltip(
        message: 'Hora local del dispositivo',
        child: Text(
          formatted,
          maxLines: 1,
          semanticsLabel: 'Hora local, $formatted',
          style: const TextStyle(
            color: Colors.white,
            fontSize: 11,
            fontWeight: FontWeight.w700,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
        ),
      ),
    );
  }
}
