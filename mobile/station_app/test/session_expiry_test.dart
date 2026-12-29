import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:signalr_netcore/errors.dart' show HttpError;
import 'package:station_app/providers/station_provider.dart';
import 'package:station_app/services/api_service.dart';
import 'package:station_app/services/auth_service.dart';
import 'package:station_app/services/kitchen_hub_service.dart';
import 'package:station_app/widgets/session_gate.dart';
import 'package:station_app/screens/login_screen.dart';
import 'station_provider_test.dart'
    show FakeAuth, FakeHub, FakeTts, FakeApi, FakeDisplayPreferences, item;

String testToken(
  DateTime expires, {
  String branch = 'branch',
  String user = 'chef',
}) =>
    '${base64Url.encode(utf8.encode('{"alg":"HS256"}'))}.${base64Url.encode(utf8.encode(jsonEncode({'exp': expires.millisecondsSinceEpoch ~/ 1000, 'BranchId': branch, 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': user})))}.test-signature';

class SessionAuth extends FakeAuth {
  DateTime expiry;
  DateTime nextExpiry;
  String? savedToken = 'token';
  int renewCalls = 0;
  int logouts = 0;
  Object? failure;
  Completer<String>? pending;
  SessionAuth(this.expiry, this.nextExpiry);
  @override
  Future<String?> getToken() async => savedToken;
  @override
  Future<KdsLoginSelection> getSavedLogin() async =>
      const KdsLoginSelection(branchId: 'branch', userId: 'chef');
  @override
  Future<List<KdsBranch>> getKdsBranches() async => [
    KdsBranch(id: 'other', name: 'Otra', code: 'OTHER'),
    KdsBranch(id: 'branch', name: 'Cocina', code: 'MAIN'),
  ];
  @override
  Future<List<KdsUser>> getKdsUsers(String branchId) async => [
    KdsUser(
      id: 'other-chef',
      firstName: 'Otro',
      lastName: 'Usuario',
      hasKdsPin: true,
    ),
    KdsUser(id: 'chef', firstName: 'Chef', lastName: 'Prueba', hasKdsPin: true),
  ];
  @override
  DateTime? getTokenExpiry(String token) =>
      token == 'token' ? expiry : nextExpiry;
  @override
  Future<String> renewSession(String token) async {
    renewCalls++;
    if (failure != null) throw failure!;
    return pending == null ? 'next' : await pending!.future;
  }

  @override
  Future<bool> replaceToken(String old, String next) async {
    if (savedToken != old) return false;
    savedToken = next;
    return true;
  }

  @override
  Future<void> logout() async {
    logouts++;
    savedToken = null;
  }
}

class SessionHub extends FakeHub {
  bool unauthorized = false;
  @override
  Future<void> connect(String url, String token, List<String> ids) async {
    if (unauthorized) throw UnauthorizedException();
    await super.connect(url, token, ids);
  }
}

void main() {
  test(
    'hub recognizes authorization errors without treating network errors as logout',
    () {
      expect(
        KitchenHubService.isUnauthorizedError(HttpError('expired', 401)),
        isTrue,
      );
      expect(
        KitchenHubService.isUnauthorizedError(HttpError('forbidden', 403)),
        isTrue,
      );
      expect(
        KitchenHubService.isUnauthorizedError(HttpError('offline', 503)),
        isFalse,
      );
      expect(
        KitchenHubService.isUnauthorizedError(TimeoutException('offline')),
        isFalse,
      );
    },
  );
  test(
    'expiry parsing and saved choices survive logout without storing PIN',
    () async {
      final expires = DateTime.now().toUtc().add(const Duration(hours: 8));
      final token = testToken(expires);
      SharedPreferences.setMockInitialValues({
        'auth_token': token,
        'station_ids': ['fritos'],
        'station_names': ['Fritos'],
      });
      final auth = AuthService();
      expect(
        auth.getTokenExpiry(token)!.millisecondsSinceEpoch ~/ 1000,
        expires.millisecondsSinceEpoch ~/ 1000,
      );
      expect(auth.getTokenExpiry('bad-token'), isNull);
      await auth.logout();
      expect(await auth.getToken(), isNull);
      expect(await auth.getSavedStationIds(), ['fritos']);
      final selection = await auth.getSavedLogin();
      expect(selection.branchId, 'branch');
      expect(selection.userId, 'chef');
      expect(
        (await SharedPreferences.getInstance()).getKeys().any(
          (key) => key.contains('pin'),
        ),
        isFalse,
      );
    },
  );

  test(
    'renewal is authenticated, has no PIN and never saves a late response',
    () async {
      final old = testToken(DateTime.now().add(const Duration(minutes: 4)));
      final next = testToken(DateTime.now().add(const Duration(hours: 8)));
      SharedPreferences.setMockInitialValues({'auth_token': old});
      final pending = Completer<http.Response>();
      final client = MockClient((request) {
        expect(request.url.path, '/api/auth/kds/renew');
        expect(request.headers['Authorization'], 'Bearer $old');
        expect(request.body, isEmpty);
        return pending.future;
      });
      addTearDown(client.close);
      final auth = AuthService(client: client);
      final renewal = auth.renewSession(old);
      await auth.logout();
      pending.complete(http.Response(jsonEncode({'accessToken': next}), 200));
      expect(await renewal, next);
      expect(await auth.replaceToken(old, next), isFalse);
      expect(await auth.getToken(), isNull);
    },
  );

  test(
    'login keeps same-branch stations, clears foreign stations and remembers selection',
    () async {
      SharedPreferences.setMockInitialValues({
        'login_branch_id': 'old-branch',
        'station_ids': ['foreign'],
      });
      final client = MockClient((request) async {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['pin'], '1234');
        return http.Response(
          jsonEncode({
            'accessToken': testToken(
              DateTime.now().add(const Duration(hours: 8)),
              branch: body['branchId'],
            ),
          }),
          200,
        );
      });
      addTearDown(client.close);
      final auth = AuthService(client: client);
      await auth.login('branch', 'chef', '1234');
      expect(await auth.getSavedStationIds(), isEmpty);
      await auth.saveStations(['kitchen'], ['Cocina']);
      await auth.logout();
      await auth.login('branch', 'chef', '1234');
      expect(await auth.getSavedStationIds(), ['kitchen']);
      expect((await auth.getSavedLogin()).userId, 'chef');
    },
  );

  late DateTime now;
  late SessionAuth auth;
  late SessionHub hub;
  late FakeApi api;
  late StationProvider provider;
  setUp(() {
    now = DateTime.utc(2026, 12, 29, 12);
    auth = SessionAuth(
      now.add(const Duration(hours: 8)),
      now.add(const Duration(hours: 16)),
    );
    hub = SessionHub();
    api = FakeApi();
    provider = StationProvider(
      auth: auth,
      hub: hub,
      tts: FakeTts(),
      displayPreferences: FakeDisplayPreferences(),
      apiFactory: (_) => api,
      now: () => now,
    );
  });
  tearDown(() => provider.dispose());

  testWidgets('saved branch and user are selected but PIN stays empty', (
    tester,
  ) async {
    auth.savedToken = null;
    await provider.init();
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: provider,
        child: const MaterialApp(home: LoginScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Cocina (MAIN)'), findsOneWidget);
    expect(find.text('Chef Prueba'), findsOneWidget);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      isEmpty,
    );
    await tester.pumpWidget(const SizedBox.shrink());
  });

  test(
    'renewal does not lose a pending dish update during hub reconnect',
    () async {
      api.active = [item('pending')];
      await provider.init();
      api.updating = Completer<void>();
      final update = provider.advanceItemStatusTo(
        provider.items.single,
        'InPreparation',
      );
      expect(await provider.renewSession(), isTrue);
      api.updating!.complete();
      expect(await update, isTrue);
      expect(provider.items.single.status, 'InPreparation');
    },
  );

  test('confirmation cannot launch two simultaneous renewals', () async {
    await provider.init();
    auth.pending = Completer<String>();
    final first = provider.renewSession();
    expect(await provider.renewSession(), isFalse);
    expect(auth.renewCalls, 1);
    auth.pending!.complete('next');
    expect(await first, isTrue);
  });

  testWidgets(
    'warns exactly five minutes before expiry and returns to login at expiry',
    (tester) async {
      await provider.init();
      expect(provider.sessionWarningVisible, isFalse);
      now = now.add(const Duration(hours: 7, minutes: 55));
      await tester.pump(const Duration(seconds: 1));
      expect(provider.sessionWarningVisible, isTrue);
      expect(provider.sessionSecondsRemaining, 300);
      expect(auth.renewCalls, 0);
      now = now.add(const Duration(minutes: 5));
      await tester.pump(const Duration(seconds: 1));
      expect(provider.appState, AppState.unauthenticated);
      expect(auth.logouts, 1);
      expect(auth.renewCalls, 0);
    },
  );

  test(
    'an expired saved token goes to PIN without any connection retry',
    () async {
      auth.expiry = now.subtract(const Duration(seconds: 1));
      await provider.init();
      expect(provider.appState, AppState.unauthenticated);
      expect(hub.connectCount, 0);
      expect(auth.logouts, 1);
    },
  );

  test(
    'successful renewal reconnects with the new token and preserves stations',
    () async {
      auth.expiry = now.add(const Duration(minutes: 4));
      auth.nextExpiry = now.add(const Duration(hours: 8));
      await provider.init();
      expect(await provider.renewSession(), isTrue);
      expect(provider.sessionExpiresAt, auth.nextExpiry);
      expect(provider.sessionWarningVisible, isFalse);
      expect(provider.stationName, 'Cocina');
      expect(await hub.readAccessToken!(), 'next');
      expect(hub.connectCount, 2);
    },
  );

  test(
    'network failure keeps the existing deadline and never reports success',
    () async {
      auth.expiry = now.add(const Duration(minutes: 4));
      auth.failure = TimeoutException('offline');
      await provider.init();
      expect(await provider.renewSession(), isFalse);
      expect(provider.sessionExpiresAt, auth.expiry);
      expect(provider.sessionRenewalError, isNotNull);
      expect(provider.appState, AppState.ready);
    },
  );

  test(
    'revoked session returns to login on renewal or hub authorization failure',
    () async {
      await provider.init();
      auth.failure = UnauthorizedException();
      expect(await provider.renewSession(), isFalse);
      expect(provider.appState, AppState.unauthenticated);
      expect(auth.logouts, 1);
    },
  );

  test('401 while connecting is not retried as a network outage', () async {
    hub.unauthorized = true;
    await provider.init();
    expect(provider.appState, AppState.unauthenticated);
    expect(auth.logouts, 1);
  });

  test(
    'logout during renewal prevents the response from restoring a session',
    () async {
      await provider.init();
      auth.pending = Completer<String>();
      final result = provider.renewSession();
      await provider.logout();
      auth.pending!.complete('next');
      expect(await result, isFalse);
      expect(auth.savedToken, isNull);
      expect(provider.appState, AppState.unauthenticated);
    },
  );

  testWidgets('expiry wins over an in-flight renewal', (tester) async {
    auth.expiry = now.add(const Duration(seconds: 2));
    await provider.init();
    auth.pending = Completer<String>();
    final result = provider.renewSession();
    now = now.add(const Duration(seconds: 2));
    await tester.pump(const Duration(seconds: 2));
    auth.pending!.complete('next');
    expect(await result, isFalse);
    expect(auth.savedToken, isNull);
  });

  for (final size in [const Size(640, 360), const Size(1280, 800)]) {
    testWidgets(
      'warning stays visible above a recipe and closes overlays on expiry at $size',
      (tester) async {
        auth.expiry = now.add(const Duration(minutes: 4));
        await provider.init();
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final navigator = GlobalKey<NavigatorState>();
        await tester.pumpWidget(
          ChangeNotifierProvider.value(
            value: provider,
            child: MaterialApp(
              navigatorKey: navigator,
              builder: (_, child) =>
                  SessionGate(navigatorKey: navigator, child: child!),
              home: Scaffold(
                body: Builder(
                  builder: (context) => TextButton(
                    onPressed: () => showDialog<void>(
                      context: context,
                      builder: (_) =>
                          const AlertDialog(content: Text('Receta abierta')),
                    ),
                    child: const Text('Receta'),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Receta'));
        await tester.pumpAndSettle();
        expect(find.text('Receta abierta'), findsOneWidget);
        expect(find.text('Continuar sesion'), findsOneWidget);
        expect(tester.takeException(), isNull);
        if (size.width > 1000) {
          await tester.tap(find.text('Continuar sesion'));
          await tester.pumpAndSettle();
          expect(provider.sessionWarningVisible, isFalse);
          expect(find.text('Receta abierta'), findsOneWidget);
          now = auth.nextExpiry;
        } else {
          now = auth.expiry;
        }
        provider.checkSession();
        await tester.pumpAndSettle();
        expect(find.text('Receta abierta'), findsNothing);
        expect(provider.appState, AppState.unauthenticated);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }
}
