import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'api.dart';
import 'features/counting/count_page.dart';
export 'features/counting/count_page.dart' show CountPage;
import 'core/widgets/app_update_gate.dart';
import 'core/theme/app_theme.dart';
import 'core/widgets/inventory_notice.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    yield LicenseEntryWithLineBreaks([
      'Cinzel',
    ], await rootBundle.loadString('assets/fonts/OFL-Cinzel.txt'));
    yield LicenseEntryWithLineBreaks([
      'Lato',
    ], await rootBundle.loadString('assets/fonts/OFL-Lato.txt'));
  });
  runApp(const InventoryApp());
}

class InventoryApp extends StatefulWidget {
  const InventoryApp({super.key});
  @override
  State<InventoryApp> createState() => _InventoryAppState();
}

class _InventoryAppState extends State<InventoryApp> {
  final api = InventoryApi();
  Json? session;
  final navigatorKey = GlobalKey<NavigatorState>();
  @override
  void initState() {
    super.initState();
    api.onExpired = logout;
  }

  void logout() {
    api.token = null;
    navigatorKey.currentState?.popUntil((route) => route.isFirst);
    if (mounted) setState(() => session = null);
  }

  @override
  void dispose() {
    api.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    navigatorKey: navigatorKey,
    title: 'Grimorio Inventario',
    debugShowCheckedModeBanner: false,
    builder: (context, child) => AppUpdateGate(child: child!),
    theme: AppTheme.magicTheme(),
    themeMode: ThemeMode.dark,
    home: session == null
        ? LoginPage(
            api: api,
            onLogin: (value) {
              api.token = value['accessToken'] as String;
              setState(() => session = value);
            },
          )
        : AreasPage(
            api: api,
            name: '${session!['firstName']} ${session!['lastName']}',
            onLogout: logout,
          ),
  );
}

class LoginPage extends StatefulWidget {
  const LoginPage({super.key, required this.api, required this.onLogin});
  final InventoryApi api;
  final void Function(Json) onLogin;
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  List<Json> branches = [], users = [];
  String? branch, user, error;
  bool busy = true;
  final pin = TextEditingController();
  @override
  void initState() {
    super.initState();
    loadBranches();
  }

  @override
  void dispose() {
    pin.dispose();
    super.dispose();
  }

  Future<void> loadBranches() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = rows(
        await widget.api.request('GET', '/auth/inventory/branches'),
      );
      if (!mounted) return;
      setState(() => branches = result);
      if (result.length == 1) await loadUsers(result.first['id'] as String);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> loadUsers(String id) async {
    setState(() {
      branch = id;
      user = null;
      users = [];
      pin.clear();
      busy = true;
      error = null;
    });
    try {
      final result = rows(
        await widget.api.request('GET', '/auth/inventory/users?branchId=$id'),
      );
      if (mounted) setState(() => users = result);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> login() async {
    if (branch == null || user == null || pin.text.length != 4) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = await widget.api.request('POST', '/auth/inventory/login', {
        'branchId': branch,
        'userId': user,
        'pin': pin.text,
      });
      if (mounted) widget.onLogin(result as Json);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: InventoryContent(
      topSafeArea: true,
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Image.asset(
                  'assets/images/ecf_logo.png',
                  width: 120,
                  height: 120,
                ),
                const SizedBox(height: 16),
                Text(
                  'GRIMORIO INVENTARIO',
                  style: const TextStyle(
                    fontFamily: 'Cinzel',
                    color: kGold,
                    fontSize: 23,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                const Text(
                  'Acceso rápido con PIN',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: kParchmentDim, fontSize: 14),
                ),
                const SizedBox(height: 28),
                DropdownButtonFormField<String>(
                  key: ValueKey(branch),
                  initialValue: branch,
                  dropdownColor: kBgMid,
                  decoration: const InputDecoration(
                    labelText: 'Sucursal',
                    prefixIcon: Icon(Icons.storefront_outlined),
                  ),
                  isExpanded: true,
                  items: branches
                      .map(
                        (b) => DropdownMenuItem(
                          value: b['id'] as String,
                          child: Text(
                            b['name'] as String,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: busy
                      ? null
                      : (id) {
                          if (id != null) loadUsers(id);
                        },
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  key: ValueKey('$branch:$user'),
                  initialValue: user,
                  dropdownColor: kBgMid,
                  decoration: const InputDecoration(
                    labelText: 'Tu nombre',
                    prefixIcon: Icon(Icons.person_outline_rounded),
                  ),
                  isExpanded: true,
                  items: users
                      .map(
                        (u) => DropdownMenuItem(
                          value: u['id'] as String,
                          enabled: u['hasKdsPin'] == true,
                          child: Text(
                            '${u['firstName']} ${u['lastName']}${u['hasKdsPin'] == true ? '' : ' · Sin PIN'}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: busy
                      ? null
                      : (id) => setState(() {
                          user = id;
                          pin.clear();
                        }),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: pin,
                  enabled: !busy,
                  obscureText: true,
                  maxLength: 4,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontFamily: 'Cinzel',
                    color: kParchment,
                    fontSize: 26,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 10,
                  ),
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(
                    labelText: 'PIN de 4 dígitos',
                    counterText: '',
                    prefixIcon: Icon(Icons.pin_outlined),
                  ),
                  onChanged: (_) => setState(() {}),
                  onSubmitted: (_) => login(),
                ),
                if (error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(
                      error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ),
                if (branch != null && users.isEmpty && !busy)
                  const Padding(
                    padding: EdgeInsets.only(bottom: 12),
                    child: Text(
                      'No hay usuarios autorizados. Solicita al administrador el permiso de conteos y la asignación de tu área.',
                    ),
                  ),
                FilledButton.icon(
                  onPressed: !busy && user != null && pin.text.length == 4
                      ? login
                      : null,
                  icon: busy
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.login_rounded),
                  label: Text(busy ? 'Cargando…' : 'Ingresar'),
                ),
                TextButton(
                  onPressed: busy ? null : loadBranches,
                  child: const Text('Actualizar sucursales y usuarios'),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class AreasPage extends StatefulWidget {
  const AreasPage({
    super.key,
    required this.api,
    required this.name,
    required this.onLogout,
  });
  final InventoryApi api;
  final String name;
  final VoidCallback onLogout;
  @override
  State<AreasPage> createState() => _AreasPageState();
}

class _AreasPageState extends State<AreasPage> {
  List<Json> areas = [];
  bool busy = true;
  String? error;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = rows(
        await widget.api.request('GET', '/inventory/conteos/mis-pendientes'),
      );
      if (mounted) setState(() => areas = result);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> start(Json area) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final count =
          await widget.api.request(
                'POST',
                '/inventory/conteos/areas/${area['areaId']}/iniciar',
              )
              as Json;
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => CountPage(api: widget.api, initial: count),
        ),
      );
      if (mounted) await load();
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Mis áreas'),
      actions: [
        IconButton(
          onPressed: widget.onLogout,
          icon: const Icon(Icons.logout),
          tooltip: 'Cerrar sesión',
        ),
      ],
    ),
    body: InventoryContent(
      child: RefreshIndicator(
        onRefresh: load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(
              children: [
                Image.asset(
                  'assets/images/ecf_logo.png',
                  width: 52,
                  height: 52,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'CONTEO DE CIERRE',
                        style: TextStyle(
                          fontFamily: 'Cinzel',
                          fontSize: 12,
                          color: kGold,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 1.5,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        widget.name,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            const InventoryNotice(
              icon: Icons.verified_user_outlined,
              text:
                  'Tus conteos se guardan para revisión. No modifican el inventario.',
            ),
            const SizedBox(height: 16),
            if (busy) const LinearProgressIndicator(),
            if (error != null)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      Text(error!),
                      TextButton(
                        onPressed: busy ? null : load,
                        child: const Text('Reintentar'),
                      ),
                    ],
                  ),
                ),
              ),
            if (!busy && areas.isEmpty && error == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 32),
                child: Column(
                  children: [
                    Icon(
                      Icons.inventory_2_outlined,
                      size: 48,
                      color: kGoldDark,
                    ),
                    SizedBox(height: 12),
                    Text(
                      'No tienes áreas asignadas. Solicita la asignación al administrador.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            ...areas.map((area) {
              final pending = area['pendingArticles'] as int;
              final draft = area['draftId'] != null;
              final recount = area['recount'] == true;
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: kGold.withAlpha(20),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(
                              Icons.inventory_2_outlined,
                              color: kGold,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              area['areaName'] as String,
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                          ),
                          if (!draft && !recount && pending == 0)
                            const Icon(
                              Icons.check_circle_outline_rounded,
                              color: kGold,
                            ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      Text(
                        recount
                            ? 'Nuevo conteo solicitado por administración'
                            : '$pending artículos pendientes',
                        style: TextStyle(
                          color: recount ? kGoldLight : kParchmentDim,
                          fontSize: 14,
                        ),
                      ),
                      if (draft)
                        Text(
                          'Conteo iniciado por ${area['counterName']}. Puedes continuarlo.',
                          style: const TextStyle(
                            color: kParchmentDim,
                            height: 1.5,
                          ),
                        ),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: busy || (!draft && !recount && pending == 0)
                            ? null
                            : () => start(area),
                        child: Text(
                          draft
                              ? 'Continuar conteo'
                              : recount
                              ? 'Realizar reconteo'
                              : pending == 0
                              ? 'Al día'
                              : 'Comenzar conteo',
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: busy ? null : load,
              icon: const Icon(Icons.refresh),
              label: const Text('Actualizar pendientes'),
            ),
          ],
        ),
      ),
    ),
  );
}
