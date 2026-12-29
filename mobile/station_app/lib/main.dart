import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import 'package:grimorio_voice/grimorio_voice.dart';
import 'services/auth_service.dart';
import 'providers/station_provider.dart';
import 'screens/login_screen.dart';
import 'screens/station_picker_screen.dart';
import 'screens/kds_screen.dart';
import 'widgets/app_update_gate.dart';
import 'widgets/session_gate.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Forzar orientación landscape en tablets/TV box de cocina
  SystemChrome.setPreferredOrientations([
    DeviceOrientation.landscapeLeft,
    DeviceOrientation.landscapeRight,
  ]);
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
  // Mantener pantalla encendida mientras la app esté activa
  await WakelockPlus.enable();
  runApp(const StationApp());
}

class StationApp extends StatefulWidget {
  const StationApp({super.key});

  @override
  State<StationApp> createState() => _StationAppState();
}

class _StationAppState extends State<StationApp> {
  final _navigatorKey = GlobalKey<NavigatorState>();

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => StationProvider()..init(),
      child: MaterialApp(
        navigatorKey: _navigatorKey,
        title: 'Grimorio KDS',
        debugShowCheckedModeBanner: false,
        theme: ThemeData.dark().copyWith(
          visualDensity: VisualDensity.compact,
          colorScheme: const ColorScheme.dark(
            primary: Color(0xFFE94560),
            surface: Color(0xFF16213E),
          ),
          scaffoldBackgroundColor: const Color(0xFF1A1A2E),
        ),
        home: const AppUpdateGate(child: _RootNavigator()),
        builder: (context, child) {
          final station = context.watch<StationProvider>();
          final content = station.appState != AppState.ready
              ? child!
              : VoiceShell(
                  key: ValueKey(station.voiceSessionIdentity),
                  apiBaseUrl: station.serverUrl,
                  readToken: AuthService().getToken,
                  onChannelBusy: station.setVoiceBusy,
                  canTransmit: false,
                  autoActivate: true,
                  compact: true,
                  showStatusBar: false,
                  child: child!,
                );
          return SessionGate(navigatorKey: _navigatorKey, child: content);
        },
      ),
    );
  }
}

class _RootNavigator extends StatelessWidget {
  const _RootNavigator();

  @override
  Widget build(BuildContext context) {
    final state = context.watch<StationProvider>().appState;

    return switch (state) {
      AppState.unauthenticated => const LoginScreen(),
      AppState.pickingStation => const StationPickerScreen(),
      AppState.ready => const KdsScreen(),
    };
  }
}
