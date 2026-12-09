import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/network/api_error.dart';
import '../providers/auth_controller.dart';
import 'change_pin_dialog.dart';

enum _AccountAction { changePin, logout }

class AccountMenu extends ConsumerStatefulWidget {
  const AccountMenu({super.key});

  @override
  ConsumerState<AccountMenu> createState() => _AccountMenuState();
}

class _AccountMenuState extends ConsumerState<AccountMenu> {
  bool _busy = false;

  Future<void> _select(_AccountAction action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      if (action == _AccountAction.logout) {
        await ref.read(authControllerProvider.notifier).logout();
        if (mounted) context.go('/login');
        return;
      }
      final session = ref.read(authControllerProvider).session;
      if (session == null || session.isExpired) {
        throw StateError('Inicia sesión para cambiar tu PIN.');
      }
      final changed = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (_) => ChangePinDialog(session: session),
      );
      if (mounted && changed == true) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'PIN actualizado. Usa el nuevo PIN en tu próximo ingreso.',
            ),
          ),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              readableApiError(
                error,
                fallback: 'No se pudo completar la acción de cuenta.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopupMenuButton<_AccountAction>(
    tooltip: 'Mi cuenta',
    enabled: !_busy,
    icon: const Icon(Icons.person_outline_rounded),
    onSelected: _select,
    itemBuilder: (_) => const [
      PopupMenuItem(
        value: _AccountAction.changePin,
        child: ListTile(
          leading: Icon(Icons.password_rounded),
          title: Text('Cambiar PIN'),
        ),
      ),
      PopupMenuItem(
        value: _AccountAction.logout,
        child: ListTile(
          leading: Icon(Icons.logout_rounded),
          title: Text('Cerrar sesión'),
        ),
      ),
    ],
  );
}
