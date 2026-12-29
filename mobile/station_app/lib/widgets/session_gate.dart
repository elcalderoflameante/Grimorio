import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/station_provider.dart';

class SessionGate extends StatefulWidget {
  final GlobalKey<NavigatorState> navigatorKey;
  final Widget child;
  const SessionGate({
    super.key,
    required this.navigatorKey,
    required this.child,
  });

  @override
  State<SessionGate> createState() => _SessionGateState();
}

class _SessionGateState extends State<SessionGate> with WidgetsBindingObserver {
  bool _wasAuthenticated = false;
  late final Timer _countdown;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _countdown = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && context.read<StationProvider>().sessionWarningVisible) {
        setState(() {});
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      context.read<StationProvider>().checkSession();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _countdown.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final station = context.watch<StationProvider>();
    final remaining = station.sessionSecondsRemaining;
    final authenticated = station.appState != AppState.unauthenticated;
    if (_wasAuthenticated && !authenticated) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted &&
            context.read<StationProvider>().appState ==
                AppState.unauthenticated) {
          widget.navigatorKey.currentState?.popUntil((route) => route.isFirst);
        }
      });
    }
    _wasAuthenticated = authenticated;
    return Column(
      children: [
        if (station.sessionWarningVisible)
          Material(
            color: const Color(0xFF4A3200),
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 12,
                      runSpacing: 4,
                      children: [
                        Text(
                          'Tu sesion termina en ${(remaining ~/ 60).toString().padLeft(2, '0')}:${(remaining % 60).toString().padLeft(2, '0')}. Deseas continuar?',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            fontFeatures: [FontFeature.tabularFigures()],
                          ),
                        ),
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          children: [
                            FilledButton.icon(
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(175, 36),
                                textStyle: Theme.of(
                                  context,
                                ).textTheme.labelLarge?.copyWith(fontSize: 12),
                              ),
                              onPressed: station.isRenewingSession
                                  ? null
                                  : station.renewSession,
                              icon: station.isRenewingSession
                                  ? const SizedBox(
                                      width: 14,
                                      height: 14,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                      ),
                                    )
                                  : const Icon(Icons.refresh_rounded, size: 16),
                              label: Text(
                                station.isRenewingSession
                                    ? 'Renovando...'
                                    : 'Continuar sesion',
                              ),
                            ),
                            TextButton.icon(
                              style: TextButton.styleFrom(
                                foregroundColor: Colors.white,
                                textStyle: Theme.of(
                                  context,
                                ).textTheme.labelLarge?.copyWith(fontSize: 12),
                              ),
                              onPressed: station.logout,
                              icon: const Icon(Icons.logout_rounded, size: 16),
                              label: const Text('Cerrar sesion'),
                            ),
                          ],
                        ),
                      ],
                    ),
                    if (station.sessionRenewalError != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(
                          station.sessionRenewalError!,
                          style: const TextStyle(
                            color: Color(0xFFFFE89A),
                            fontSize: 12,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        Expanded(child: widget.child),
      ],
    );
  }
}
