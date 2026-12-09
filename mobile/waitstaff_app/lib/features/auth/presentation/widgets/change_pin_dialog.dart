import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_error.dart';
import '../../../../core/widgets/app_update_gate.dart';
import '../../data/models/auth_models.dart';
import '../../data/services/auth_api_service.dart';

class ChangePinDialog extends ConsumerStatefulWidget {
  const ChangePinDialog({super.key, required this.session});
  final AuthSession session;

  @override
  ConsumerState<ChangePinDialog> createState() => _ChangePinDialogState();
}

class _ChangePinDialogState extends ConsumerState<ChangePinDialog> {
  final _form = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _new = TextEditingController();
  final _confirmation = TextEditingController();
  bool _saving = false, _completed = false;
  String? _error;
  VoidCallback? _releaseUpdateDeferral;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _releaseUpdateDeferral ??= AppUpdateGate.defer(context);
  }

  @override
  void dispose() {
    _releaseUpdateDeferral?.call();
    _current.dispose();
    _new.dispose();
    _confirmation.dispose();
    super.dispose();
  }

  String? _validatePin(String? value) =>
      value != null && RegExp(r'^[0-9]{4}$').hasMatch(value)
      ? null
      : 'Ingresa un PIN de 4 dígitos.';

  Future<void> _save() async {
    if (_saving || _completed || !_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref
          .read(authApiServiceProvider)
          .changeOwnPin(
            currentPin: _current.text,
            newPin: _new.text,
            confirmPin: _confirmation.text,
            accessToken: widget.session.accessToken,
          );
      if (!mounted) return;
      _completed = true;
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      final uncertain =
          error is FormatException ||
          (error is DioException &&
              (error.response == null ||
                  (error.response?.statusCode ?? 0) >= 500));
      setState(
        () => _error = uncertain
            ? 'No se pudo confirmar el cambio. Es posible que ya se haya aplicado. Comprueba el nuevo PIN antes de reintentar; tu sesión actual sigue abierta.'
            : error is DioException && error.response?.statusCode == 429
            ? 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.'
            : readableApiError(error, fallback: 'No se pudo cambiar el PIN.'),
      );
    } finally {
      if (mounted && !_completed) setState(() => _saving = false);
    }
  }

  Widget _field({
    required String label,
    required TextEditingController controller,
    required String fieldKey,
    String? Function(String?)? validator,
    bool last = false,
  }) => Padding(
    padding: const EdgeInsets.only(top: 14),
    child: TextFormField(
      key: ValueKey(fieldKey),
      controller: controller,
      enabled: !_saving,
      decoration: InputDecoration(labelText: label, counterText: ''),
      obscureText: true,
      autocorrect: false,
      enableSuggestions: false,
      enableIMEPersonalizedLearning: false,
      keyboardType: TextInputType.number,
      maxLength: 4,
      textInputAction: last ? TextInputAction.done : TextInputAction.next,
      inputFormatters: [
        FilteringTextInputFormatter.digitsOnly,
        LengthLimitingTextInputFormatter(4),
      ],
      validator: validator ?? _validatePin,
      onFieldSubmitted: last ? (_) => _save() : null,
    ),
  );

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_saving,
    child: AlertDialog(
      title: const Text('Cambiar PIN'),
      content: SizedBox(
        width: 380,
        child: SingleChildScrollView(
          child: Form(
            key: _form,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'El cambio aplica al PIN de este usuario en Meseros, Inventario y Estaciones.',
                ),
                _field(
                  label: 'PIN actual',
                  controller: _current,
                  fieldKey: 'current-pin',
                ),
                _field(
                  label: 'Nuevo PIN',
                  controller: _new,
                  fieldKey: 'new-pin',
                  validator: (value) =>
                      _validatePin(value) ??
                      (value == _current.text
                          ? 'El nuevo PIN debe ser diferente del actual.'
                          : null),
                ),
                _field(
                  label: 'Confirmar nuevo PIN',
                  controller: _confirmation,
                  fieldKey: 'confirm-pin',
                  last: true,
                  validator: (value) =>
                      _validatePin(value) ??
                      (value != _new.text
                          ? 'La confirmación no coincide.'
                          : null),
                ),
                const Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: Text(
                    'Si olvidaste tu PIN, solicita al administrador que lo restablezca.',
                  ),
                ),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Semantics(
                      liveRegion: true,
                      child: Text(
                        _error!,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _saving
              ? null
              : () {
                  if (_completed) return;
                  _completed = true;
                  Navigator.of(context).pop(false);
                },
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: _saving ? null : _save,
          child: _saving
              ? const SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('Guardar PIN'),
        ),
      ],
    ),
  );
}
