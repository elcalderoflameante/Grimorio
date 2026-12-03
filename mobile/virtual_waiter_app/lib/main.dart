import 'package:flutter/material.dart';
import 'api.dart';
import 'session.dart';
import 'enchanted_background.dart';

void main() => runApp(const BrasaApp());

class BrasaApp extends StatefulWidget {
  const BrasaApp({super.key, this.api});
  final BrasaApi? api;
  @override
  State<BrasaApp> createState() => _BrasaAppState();
}

class _BrasaAppState extends State<BrasaApp> {
  late final BrasaApi api = widget.api ?? BrasaApi();
  Json? table;

  @override
  void initState() {
    super.initState();
    api.onExpired = leave;
  }

  void leave() {
    api.logout();
    if (mounted) setState(() => table = null);
  }

  @override
  void dispose() {
    api.onExpired = null;
    if (widget.api == null) api.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    title: 'Grimorio Brasa',
    theme: ThemeData(
      fontFamily: 'Lato',
      brightness: Brightness.dark,
      colorScheme: ColorScheme.fromSeed(
        brightness: Brightness.dark,
        seedColor: const Color(0xff39785f),
        primary: const Color(0xffe1bd73),
        secondary: const Color(0xffa9d9c4),
      ),
      scaffoldBackgroundColor: const Color(0xff152521),
      appBarTheme: const AppBarTheme(
        backgroundColor: Color(0xff152521),
        foregroundColor: Color(0xfff4eee1),
      ),
      navigationBarTheme: const NavigationBarThemeData(
        backgroundColor: Color(0xff1b3029),
        indicatorColor: Color(0xff4a3a41),
      ),
      dialogTheme: const DialogThemeData(backgroundColor: Color(0xff213932)),
      textTheme: const TextTheme(
        headlineSmall: TextStyle(
          fontFamily: 'Cinzel',
          color: Color(0xffe1bd73),
        ),
      ),
      dividerTheme: const DividerThemeData(color: Color(0xff405348)),
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
      ),
      useMaterial3: true,
    ),
    home: !api.authenticated
        ? LoginPage(api: api, onLogin: () => setState(() {}))
        : table == null
        ? TablePage(
            api: api,
            onSelect: (value) => setState(() => table = value),
            onExit: leave,
          )
        : SessionPage(
            key: ValueKey(table!['id']),
            api: api,
            table: table!,
            onExit: leave,
          ),
  );
}

class Brand extends StatelessWidget {
  const Brand({super.key, this.table});
  final String? table;
  @override
  Widget build(BuildContext context) => Row(
    children: [
      Image.asset('assets/ecf_logo.png', width: 48, height: 48),
      const SizedBox(width: 12),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Brasa', style: Theme.of(context).textTheme.titleLarge),
            Text(
              table == null ? 'El Caldero Flameante' : 'Mesa $table',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    ],
  );
}

class LoginPage extends StatefulWidget {
  const LoginPage({super.key, required this.api, required this.onLogin});
  final BrasaApi api;
  final VoidCallback onLogin;
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final email = TextEditingController();
  final password = TextEditingController();
  final form = GlobalKey<FormState>();
  bool busy = false;
  String? error;

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> login() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.api.login(email.text, password.text);
      password.clear();
      if (mounted) widget.onLogin();
    } catch (e) {
      password.clear();
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: EnchantedBackground(
      child: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: form,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Brand(),
                    const SizedBox(height: 32),
                    Text(
                      'Acceso de configuración',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 20),
                    TextFormField(
                      controller: email,
                      enabled: !busy,
                      keyboardType: TextInputType.emailAddress,
                      autofillHints: const [AutofillHints.username],
                      decoration: const InputDecoration(labelText: 'Correo'),
                      validator: (value) =>
                          value == null || value.trim().isEmpty
                          ? 'Ingresa tu correo'
                          : null,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: password,
                      enabled: !busy,
                      obscureText: true,
                      enableSuggestions: false,
                      autocorrect: false,
                      decoration: const InputDecoration(
                        labelText: 'Contraseña',
                      ),
                      validator: (value) => value == null || value.isEmpty
                          ? 'Ingresa tu contraseña'
                          : null,
                      onFieldSubmitted: (_) => login(),
                    ),
                    if (error != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: Text(
                          error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    const SizedBox(height: 20),
                    FilledButton.icon(
                      onPressed: busy ? null : login,
                      icon: const Icon(Icons.login),
                      label: Text(busy ? 'Ingresando...' : 'Ingresar'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class TablePage extends StatefulWidget {
  const TablePage({
    super.key,
    required this.api,
    required this.onSelect,
    required this.onExit,
  });
  final BrasaApi api;
  final ValueChanged<Json> onSelect;
  final VoidCallback onExit;
  @override
  State<TablePage> createState() => _TablePageState();
}

class _TablePageState extends State<TablePage> {
  late Future<List<Json>> tables = widget.api.tables();
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Brand(),
      actions: [
        IconButton(
          tooltip: 'Cerrar sesión',
          onPressed: widget.onExit,
          icon: const Icon(Icons.logout),
        ),
      ],
    ),
    body: FutureBuilder<List<Json>>(
      future: tables,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Failure(
            error: snapshot.error!,
            onRetry: () => setState(() => tables = widget.api.tables()),
          );
        }
        if (!snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        final values = snapshot.data!;
        if (values.isEmpty) {
          return const Center(child: Text('No hay mesas activas disponibles.'));
        }
        return Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: ListView(
              padding: const EdgeInsets.all(24),
              children: [
                Text(
                  'Seleccionar mesa',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 16),
                for (final table in values)
                  ListTile(
                    leading: const Icon(Icons.table_restaurant),
                    title: Text('Mesa ${table['code']}'),
                    subtitle: table['area'] == null
                        ? null
                        : Text(table['area'] as String),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => widget.onSelect(table),
                  ),
              ],
            ),
          ),
        );
      },
    ),
  );
}

class Failure extends StatelessWidget {
  const Failure({super.key, required this.error, required this.onRetry});
  final Object error;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.cloud_off, size: 40),
          const SizedBox(height: 16),
          Text(error.toString(), textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: onRetry,
            icon: const Icon(Icons.refresh),
            label: const Text('Reintentar'),
          ),
        ],
      ),
    ),
  );
}
