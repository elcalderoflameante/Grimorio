import 'package:flutter/material.dart';
import '../../api.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_update_gate.dart';
import '../../core/widgets/inventory_notice.dart';
import 'count_line_entry.dart';

class CountPage extends StatefulWidget {
  const CountPage({super.key, required this.api, required this.initial});
  final InventoryApi api;
  final Json initial;
  @override
  State<CountPage> createState() => _CountPageState();
}

class _CountPageState extends State<CountPage> {
  VoidCallback? _releaseUpdate;
  late Json count;
  final entries = <String, CountLineEntry>{};
  final search = TextEditingController();
  final searchFocus = FocusNode();
  bool busy = false, leaving = false, allowPop = false;

  @override
  void initState() {
    super.initState();
    count = widget.initial;
    for (final line in rows(count['lines'])) {
      _add(line);
    }
    search.addListener(_changed);
    searchFocus.addListener(_changed);
  }

  void _add(Json line) {
    final entry = CountLineEntry(
      api: widget.api,
      countId: count['id'] as String,
      line: line,
    );
    entry.addListener(_changed);
    entries[entry.id] = entry;
  }

  void _changed() {
    if (mounted) setState(() {});
  }

  bool get unsaved => entries.values.any((e) => e.dirty || e.saving);
  void _message(String text) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _releaseUpdate ??= AppUpdateGate.defer(context);
  }

  @override
  void dispose() {
    _releaseUpdate?.call();
    search.dispose();
    searchFocus.dispose();
    for (final entry in entries.values) {
      entry.removeListener(_changed);
      entry.dispose();
    }
    super.dispose();
  }

  Future<bool> _saveAll() async {
    var success = true;
    for (final entry in entries.values.toList()) {
      if (!await entry.save()) success = false;
    }
    return success;
  }

  void _pop() {
    if (!mounted) return;
    setState(() => allowPop = true);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) Navigator.of(context).pop();
    });
  }

  Future<void> _leave() async {
    if (busy || leaving) return;
    leaving = true;
    FocusScope.of(context).unfocus();
    final saved = await _saveAll();
    if (!mounted) return;
    if (saved) {
      _pop();
      return;
    }
    final discard = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hay cambios sin guardar'),
        content: const Text(
          'Puedes seguir contando y reintentar el guardado, o salir descartando solo los cambios que no se guardaron.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Seguir contando'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Salir sin guardar'),
          ),
        ],
      ),
    );
    leaving = false;
    if (discard == true) _pop();
  }

  Future<void> refresh() async {
    if (busy) return;
    FocusScope.of(context).unfocus();
    setState(() => busy = true);
    try {
      if (!await _saveAll()) {
        _message(
          'Hay cambios sin guardar. Reintenta o revisa el aviso del artículo.',
        );
        return;
      }
      final response =
          await widget.api.request(
                'GET',
                '/inventory/conteos/mis-conteos/${count['id']}',
              )
              as Json;
      if (!mounted) return;
      if (response['status'] != 'Draft') {
        _pop();
        return;
      }
      final current = rows(response['lines']);
      for (final id
          in entries.keys
              .where((id) => !current.any((l) => l['id'] == id))
              .toList()) {
        entries.remove(id)!.dispose();
      }
      for (final line in current) {
        final entry = entries[line['id']];
        if (entry == null) {
          _add(line);
        } else {
          entry.replaceFromServer(line);
        }
      }
      setState(() => count = response);
    } catch (e) {
      _message(errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _reload(CountLineEntry entry) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final response =
          await widget.api.request(
                'GET',
                '/inventory/conteos/mis-conteos/${count['id']}',
              )
              as Json;
      if (mounted) {
        entry.replaceFromServer(
          rows(response['lines']).firstWhere((l) => l['id'] == entry.id),
        );
      }
    } catch (e) {
      _message(errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> submit() async {
    if (busy) return;
    FocusScope.of(context).unfocus();
    setState(() => busy = true);
    try {
      if (!await _saveAll()) {
        _message(
          'No se pudo guardar todo. Tus cantidades siguen en la lista para reintentar.',
        );
        return;
      }
      if (!mounted || entries.values.any((e) => !e.complete)) return;
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('¿Enviar conteo?'),
          content: const Text(
            'Se enviará para revisión y ya no podrás editarlo. Las existencias no se modificarán.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Volver'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Enviar'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
      await widget.api.request(
        'POST',
        '/inventory/conteos/${count['id']}/enviar',
      );
      if (mounted) {
        _message('Conteo enviado para revisión.');
        _pop();
      }
    } catch (e) {
      _message(errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _next(CountLineEntry entry, List<CountLineEntry> visible) async {
    entry.save();
    final index = visible.indexOf(entry);
    if (index + 1 < visible.length) {
      final next = visible[index + 1];
      final currentContext = entry.quantityFocus.context;
      if (next.quantityFocus.context == null && currentContext != null) {
        await Scrollable.ensureVisible(
          currentContext,
          alignment: 0,
          duration: const Duration(milliseconds: 120),
        );
      }
      if (!mounted) return;
      next.quantityFocus.requestFocus();
      final nextContext = next.quantityFocus.context;
      if (nextContext != null && nextContext.mounted) {
        await Scrollable.ensureVisible(
          nextContext,
          alignment: .3,
          duration: const Duration(milliseconds: 120),
        );
      }
    } else {
      FocusScope.of(context).unfocus();
    }
  }

  @override
  Widget build(BuildContext context) {
    final all = entries.values.toList();
    final visible = all
        .where(
          (e) => '${e.line['articleName']} ${e.line['warehouseName']}'
              .toLowerCase()
              .contains(search.text.toLowerCase()),
        )
        .toList();
    final saved = all
        .where((e) => e.line['quantity'] != null && !e.dirty)
        .length;
    final complete = all.where((e) => e.complete).length;
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    return PopScope(
      canPop: allowPop || (!busy && !unsaved),
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _leave();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: BackButton(onPressed: _leave),
          title: Text(
            count['areaName'] as String,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          actions: [
            IconButton(
              onPressed: busy ? null : refresh,
              icon: const Icon(Icons.refresh),
              tooltip: 'Actualizar conteo',
            ),
          ],
        ),
        body: InventoryContent(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${count['businessDate']} · $saved de ${all.length} guardados',
                    ),
                    const SizedBox(height: 8),
                    LinearProgressIndicator(
                      value: all.isEmpty ? 0 : saved / all.length,
                      minHeight: 5,
                      borderRadius: BorderRadius.circular(6),
                      backgroundColor: kGoldDark.withAlpha(45),
                    ),
                    if (!keyboard || searchFocus.hasFocus) ...[
                      const SizedBox(height: 12),
                      TextField(
                        key: const ValueKey('count-search'),
                        controller: search,
                        focusNode: searchFocus,
                        decoration: const InputDecoration(
                          hintText: 'Buscar artículo o bodega',
                          prefixIcon: Icon(Icons.search),
                          isDense: true,
                        ),
                      ),
                      if (!keyboard)
                        const Padding(
                          padding: EdgeInsets.only(top: 8),
                          child: Text(
                            'Escribe y pasa al siguiente artículo para guardar. 0 = sin existencias.',
                            style: TextStyle(
                              color: kParchmentDim,
                              fontSize: 13,
                            ),
                          ),
                        ),
                    ],
                  ],
                ),
              ),
              Expanded(
                child: visible.isEmpty
                    ? const Center(
                        child: Text('No hay artículos en esta lista.'),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.only(bottom: 8),
                        itemCount: visible.length,
                        itemBuilder: (_, i) => _CountLineRow(
                          key: ValueKey(visible[i].id),
                          entry: visible[i],
                          enabled: !busy,
                          last: i == visible.length - 1,
                          onNext: () => _next(visible[i], visible),
                          onReload: () => _reload(visible[i]),
                        ),
                      ),
              ),
              if (!keyboard)
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed:
                            !busy && complete == all.length && all.isNotEmpty
                            ? submit
                            : null,
                        icon: const Icon(Icons.send),
                        label: Text(
                          busy
                              ? 'Guardando…'
                              : 'Guardar y enviar ($complete/${all.length})',
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CountLineRow extends StatefulWidget {
  const _CountLineRow({
    super.key,
    required this.entry,
    required this.enabled,
    required this.last,
    required this.onNext,
    required this.onReload,
  });
  final CountLineEntry entry;
  final bool enabled, last;
  final VoidCallback onNext, onReload;
  @override
  State<_CountLineRow> createState() => _CountLineRowState();
}

class _CountLineRowState extends State<_CountLineRow> {
  late bool showNotes = widget.entry.notes.text.isNotEmpty;
  @override
  Widget build(BuildContext context) {
    final e = widget.entry;
    return Card(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    e.line['articleName'] as String,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                    ),
                  ),
                ),
                if (!e.dirty && e.line['quantity'] != null)
                  const Padding(
                    padding: EdgeInsets.only(left: 8),
                    child: Icon(Icons.check_circle, color: kGold, size: 20),
                  ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              '${e.line['warehouseName']} · ${e.line['unitSymbol']}',
              style: const TextStyle(color: kParchmentDim, fontSize: 13),
            ),
            const SizedBox(height: 10),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: TextField(
                    key: ValueKey('quantity-${e.id}'),
                    controller: e.quantity,
                    focusNode: e.quantityFocus,
                    enabled: widget.enabled,
                    style: const TextStyle(
                      fontSize: 22,
                      color: kGoldLight,
                      fontWeight: FontWeight.w700,
                    ),
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    textInputAction: widget.last
                        ? TextInputAction.done
                        : TextInputAction.next,
                    onSubmitted: (_) => widget.onNext(),
                    decoration: InputDecoration(
                      labelText: 'Cantidad',
                      suffixText: e.line['unitSymbol'] as String,
                      hintText: 'Sin contar',
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                IconButton(
                  onPressed: widget.enabled && !e.saving && e.dirty
                      ? () => e.save()
                      : null,
                  tooltip: 'Guardar cantidad',
                  icon: e.saving
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.check_rounded),
                ),
              ],
            ),
            if (showNotes || e.notes.text.isNotEmpty) ...[
              const SizedBox(height: 10),
              TextField(
                key: ValueKey('notes-${e.id}'),
                controller: e.notes,
                focusNode: e.notesFocus,
                enabled: widget.enabled,
                maxLength: 1000,
                minLines: 1,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Observación (opcional)',
                  isDense: true,
                ),
              ),
            ],
            Row(
              children: [
                Expanded(
                  child: Text(
                    e.saving
                        ? 'Guardando…'
                        : e.dirty
                        ? 'Sin guardar'
                        : e.line['quantity'] == null
                        ? 'Pendiente'
                        : 'Guardado',
                    style: const TextStyle(color: kParchmentDim, fontSize: 12),
                  ),
                ),
                if (!showNotes && e.notes.text.isEmpty)
                  Tooltip(
                    message: 'Añadir observación',
                    child: TextButton.icon(
                      onPressed: widget.enabled
                          ? () => setState(() => showNotes = true)
                          : null,
                      icon: const Icon(Icons.edit_note, size: 18),
                      label: const Text(
                        'Observación',
                        style: TextStyle(fontSize: 13),
                      ),
                    ),
                  ),
              ],
            ),
            if (e.error != null) ...[
              Text(
                '${e.error} Tu cantidad sigue aquí.',
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                  onPressed: widget.enabled
                      ? (e.conflict ? widget.onReload : () => e.save())
                      : null,
                  child: Text(
                    e.conflict ? 'Descartar y recargar' : 'Reintentar guardado',
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
