import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';
import 'avatar.dart';
import 'cart.dart';
import 'conversation.dart';
import 'voice.dart';
import 'enchanted_background.dart';

const gold = Color(0xffe1bd73);
const surface = Color(0xff213932);

class SessionPage extends StatefulWidget {
  const SessionPage({
    super.key,
    required this.api,
    required this.table,
    required this.onExit,
  });
  final BrasaApi api;
  final Json table;
  final VoidCallback onExit;
  @override
  State<SessionPage> createState() => _SessionPageState();
}

class _SessionPageState extends State<SessionPage> with WidgetsBindingObserver {
  late Conversation conversation = Conversation(widget.api, tableId);
  final cart = BrasaCart();
  final voice = BrasaVoice();
  final input = TextEditingController();
  final scroll = ScrollController();
  Json? data;
  String? error, notice;
  String category = 'Todos';
  String search = '';
  bool loading = true, requestBusy = false, foreground = true;
  int tab = 0;
  Timer? refresh;
  String get tableId => widget.table['id'] as String;
  List<Json> get items =>
      ((data?['menu'] as Json?)?['items'] as List? ?? []).cast<Json>();
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    voice.addListener(redraw);
    voice.onUtterance = (text) {
      if (mounted && foreground) send(text);
    };
    load();
    refresh = Timer.periodic(const Duration(seconds: 30), (_) {
      if (foreground && !conversation.busy && !cart.busy && !requestBusy) {
        load(silent: true);
      }
    });
  }

  void redraw() {
    if (mounted) setState(() {});
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    foreground = state == AppLifecycleState.resumed;
    if (!foreground) voice.pause();
    if (foreground) load(silent: true);
    redraw();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    refresh?.cancel();
    voice.removeListener(redraw);
    voice.dispose();
    input.dispose();
    scroll.dispose();
    super.dispose();
  }

  Future<void> load({bool silent = false}) async {
    try {
      final value = await widget.api.context(tableId);
      if (mounted) {
        setState(() {
          data = value;
          loading = false;
          if (!silent) error = null;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          error = e.toString();
          loading = false;
        });
      }
    }
  }

  Future<void> send([String? utterance]) async {
    if (conversation.busy || data?['conversationEnabled'] != true) {
      voice.pause();
      return;
    }
    final text = utterance ?? input.text;
    if (text.trim().length > 400) {
      voice.pause();
      setState(
        () =>
            error = 'Vamos por partes. Dime tu pedido en una frase más corta.',
      );
      return;
    }
    if (!conversation.hasPending && text.trim().isEmpty) return;
    voice.busy = true;
    final future = conversation.send(text);
    input.clear();
    setState(() {
      error = null;
      notice = null;
      tab = 0;
    });
    try {
      await future;
      if (!mounted) return;
      final reply = conversation.lastReply;
      if (reply?['kind'] == 'menu') setState(() => tab = 1);
      if (reply?['kind'] == 'order') setState(() => tab = 2);
      await voice.say(conversation.messages.last.text);
    } catch (e) {
      voice.pause();
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) {
        setState(() {});
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (scroll.hasClients) {
            scroll.animateTo(
              scroll.position.maxScrollExtent,
              duration: const Duration(milliseconds: 220),
              curve: Curves.easeOut,
            );
          }
        });
      }
    }
  }

  Future<void> toggleVoice() async {
    if (voice.enabled) {
      voice.pause();
      return;
    }
    final consent = await confirm(
      'Conversar con Brasa',
      'Se usará el micrófono para escuchar tus frases. Android puede procesar el reconocimiento con sus servicios de voz. Puedes pausarlo cuando quieras.',
      'Activar micrófono',
    );
    if (consent && mounted) await voice.start();
  }

  Future<bool> confirm(String title, String text, String action) async {
    voice.pause();
    return await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: Text(title),
            content: Text(text),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Volver'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: Text(action),
              ),
            ],
          ),
        ) ??
        false;
  }

  Future<void> reset() async {
    if (conversation.busy || cart.locked) return;
    if (await confirm(
          '¿Iniciar otra conversación?',
          'La conversación y la propuesta se borrarán. Tu pedido por confirmar se conserva.',
          'Continuar',
        ) &&
        mounted) {
      setState(() {
        conversation = Conversation(widget.api, tableId);
        input.clear();
        error = null;
      });
    }
  }

  Future<void> exit() async {
    if (cart.busy || requestBusy || conversation.busy) return;
    if (await confirm(
      'Cerrar sesión',
      cart.locked
          ? 'Hay un envío sin confirmar. Revisa el pedido en el ERP antes de intentar enviarlo nuevamente desde otra sesión.'
          : 'Se cerrará el acceso de esta mesa y se descartará el pedido que no hayas enviado.',
      'Cerrar sesión',
    )) {
      widget.onExit();
    }
  }

  Future<void> settings() async {
    voice.pause();
    await showDialog<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: const Text('Voz de Brasa'),
          content: SizedBox(
            width: 380,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Permitir voces en línea'),
                    value: voice.onlineVoices,
                    onChanged: (v) => update(() {
                      voice.onlineVoices = v;
                      if (!v && voice.selectedVoice?['network'] == 'true') {
                        voice.selectedVoice = voice.voices
                            .where((v) => v['network'] != 'true')
                            .firstOrNull;
                      }
                    }),
                  ),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: voice.selectedVoice?['name'],
                    decoration: const InputDecoration(
                      labelText: 'Voz en español',
                    ),
                    items: [
                      for (final v in voice.voices.where(
                        (v) => voice.onlineVoices || v['network'] != 'true',
                      ))
                        DropdownMenuItem(
                          value: v['name'],
                          child: Text(
                            '${v['locale']} · ${v['name']}',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (name) => update(
                      () => voice.selectedVoice = voice.voices
                          .where((v) => v['name'] == name)
                          .firstOrNull,
                    ),
                  ),
                  const SizedBox(height: 16),
                  const Text('Velocidad'),
                  Slider(
                    value: voice.rate,
                    min: .3,
                    max: .6,
                    divisions: 6,
                    onChanged: (v) => update(() => voice.rate = v),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Listo'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> addProposal() async {
    if (cart.locked) return;
    final raw = (conversation.proposal?['lines'] as List? ?? []).cast<Json>();
    final resolved = <CartLine>[];
    for (final line in raw) {
      final item = items
          .where((i) => i['id'] == line['menuItemId'])
          .firstOrNull;
      if (item == null) {
        setState(
          () => error = 'Un plato ya no está disponible. Actualiza el menú.',
        );
        return;
      }
      final selection = CartLine(
        item,
        quantity: line['quantity'] as int? ?? 1,
        selected: (line['modifierOptionIds'] as List? ?? [])
            .cast<String>()
            .toSet(),
        notes: line['notes'] as String? ?? '',
      );
      if (selection.validation != null) {
        setState(() => error = selection.validation);
        return;
      }
      resolved.add(selection);
    }
    if (resolved.isEmpty) return;
    if (cart.lines.length + resolved.length > 40) {
      setState(() => error = 'Máximo 40 líneas por pedido.');
      return;
    }
    setState(() {
      for (final line in resolved) {
        cart.add(line);
      }
      // A new AI session prevents its full accumulated proposal being added twice.
      conversation = Conversation(widget.api, tableId);
      tab = 2;
      notice = 'Propuesta agregada. Revisa y confirma tu pedido.';
    });
  }

  Future<void> editItem(Json item, {CartLine? existing}) async {
    if (cart.locked || data?['proposalEnabled'] != true) return;
    voice.pause();
    final line = CartLine(
      item,
      quantity: existing?.quantity ?? 1,
      selected: {...?existing?.selected},
      notes: existing?.notes ?? '',
    );
    final notes = TextEditingController(text: line.notes);
    String? validation;
    final accepted = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: Text(item['name'] as String),
          content: SizedBox(
            width: 460,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Expanded(child: Text('Cantidad')),
                      IconButton(
                        tooltip: 'Quitar una unidad',
                        onPressed: line.quantity > 1
                            ? () => update(() => line.quantity--)
                            : null,
                        icon: const Icon(Icons.remove),
                      ),
                      SizedBox(
                        width: 32,
                        child: Text(
                          '${line.quantity}',
                          textAlign: TextAlign.center,
                        ),
                      ),
                      IconButton(
                        tooltip: 'Agregar una unidad',
                        onPressed: line.quantity < 20
                            ? () => update(() => line.quantity++)
                            : null,
                        icon: const Icon(Icons.add),
                      ),
                    ],
                  ),
                  for (final group in groups(item)) ...[
                    const SizedBox(height: 12),
                    Text(
                      '${group['name']}${group['isRequired'] == true ? ' *' : ''}',
                      style: const TextStyle(
                        color: gold,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    for (final option in options(group))
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          '${option['name']}${(option['priceDelta'] as num? ?? 0) != 0 ? ' (+\$${(option['priceDelta'] as num).toStringAsFixed(2)})' : ''}',
                        ),
                        value: line.selected.contains(option['id']),
                        onChanged: option['isAvailable'] != true
                            ? null
                            : (checked) => update(() {
                                if (checked == true) {
                                  if (group['maxSelections'] == 1) {
                                    line.selected.removeAll(
                                      options(
                                        group,
                                      ).map((o) => o['id'] as String),
                                    );
                                  }
                                  line.selected.add(option['id'] as String);
                                } else {
                                  line.selected.remove(option['id']);
                                }
                              }),
                      ),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: notes,
                    maxLength: 240,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      labelText: 'Indicaciones',
                    ),
                  ),
                  if (validation != null)
                    Text(
                      validation!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  Text(
                    '\$${(line.unitPrice * line.quantity).toStringAsFixed(2)}',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Volver'),
            ),
            FilledButton(
              onPressed: () {
                if (line.validation != null) {
                  update(() => validation = line.validation);
                  return;
                }
                Navigator.pop(context, true);
              },
              child: Text(existing == null ? 'Agregar' : 'Guardar'),
            ),
          ],
        ),
      ),
    );
    line.notes = notes.text;
    // The closing route may still reference its text controller during animation.
    await Future<void>.delayed(const Duration(milliseconds: 250));
    notes.dispose();
    if (accepted == true && mounted) {
      setState(() {
        if (existing != null) {
          cart.lines[cart.lines.indexOf(existing)] = line;
        } else {
          cart.add(line);
        }
        notice = 'Agregado a tu pedido.';
      });
    }
  }

  Future<void> submit() async {
    if (cart.busy) return;
    if (!await confirm(
      cart.locked ? 'Verificar envío pendiente' : '¿Confirmar pedido?',
      cart.locked
          ? 'Se consultará el mismo envío sin crear otro pedido.'
          : '${cart.lines.length} líneas · Total estimado \$${cart.total.toStringAsFixed(2)}. El personal confirmará tu pedido.',
      cart.locked ? 'Reintentar mismo envío' : 'Confirmar pedido',
    )) {
      return;
    }
    if (!mounted) return;
    final future = cart.submit(widget.api, tableId);
    setState(() {
      error = null;
    });
    try {
      final result = await future;
      if (!mounted || result == null) return;
      setState(() {
        notice = 'Pedido enviado. El personal lo confirmará en tu mesa.';
        conversation = Conversation(widget.api, tableId);
      });
      await load(silent: true);
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() {});
    }
  }

  static const services = <int, String>{
    1: 'Servilletas',
    2: 'Sal',
    3: 'Salsa de tomate',
    4: 'Mayonesa',
    5: 'Ají',
    6: 'Contenedor',
    7: 'La cuenta',
    8: 'Llamar al mesero',
  };
  Future<void> request(int type) async {
    if (requestBusy) return;
    final label = services[type];
    if (label == null ||
        !await confirm(
          'Solicitar $label',
          'El personal recibirá la solicitud para esta mesa.',
          'Confirmar solicitud',
        )) {
      return;
    }
    setState(() {
      requestBusy = true;
      error = null;
    });
    try {
      await widget.api.service(tableId, type);
      if (mounted) {
        setState(() {
          notice = 'Solicitud enviada: $label.';
          conversation.lastReply = null;
        });
      }
      await load(silent: true);
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => requestBusy = false);
    }
  }

  Widget host() => SizedBox(
    height: 190,
    child: Row(
      children: [
        SizedBox(
          width: 170,
          child: BrasaAvatar(
            speaking: voice.speaking,
            listening: voice.listening,
            thinking: conversation.busy,
            beat: voice.beat,
            active: foreground,
          ),
        ),
        Expanded(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Brasa',
                style: TextStyle(
                  fontFamily: 'Cinzel',
                  fontSize: 30,
                  color: gold,
                ),
              ),
              const Text('Tu anfitriona del Caldero'),
              const SizedBox(height: 10),
              Text(
                voice.listening
                    ? 'Te escucho…'
                    : voice.speaking
                    ? 'Hablando…'
                    : conversation.busy
                    ? 'Un momento…'
                    : '¿Qué te apetece hoy?',
                style: const TextStyle(color: Color(0xffb7d7ca)),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  IconButton.filledTonal(
                    tooltip: voice.enabled
                        ? 'Pausar conversación por voz'
                        : 'Conversar por voz',
                    onPressed:
                        conversation.busy ||
                            data?['conversationEnabled'] != true
                        ? null
                        : toggleVoice,
                    icon: Icon(voice.enabled ? Icons.mic : Icons.mic_none),
                  ),
                  IconButton(
                    tooltip: 'Voz de Brasa',
                    onPressed: settings,
                    icon: const Icon(Icons.tune),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    ),
  );
  Widget proposal() {
    final lines = (conversation.proposal?['lines'] as List? ?? []).cast<Json>();
    if (lines.isEmpty) return const SizedBox.shrink();
    final incomplete = conversation.proposal?['kind'] == 'clarification';
    return ExpansionTile(
      initiallyExpanded: true,
      title: Text(incomplete ? 'Propuesta por completar' : 'Tu propuesta'),
      leading: const Icon(Icons.restaurant_menu, color: gold),
      children: [
        for (final line in lines)
          Builder(
            builder: (context) {
              final item = items
                  .where((i) => i['id'] == line['menuItemId'])
                  .firstOrNull;
              final selected = line['modifierOptionIds'] as List? ?? [];
              return ListTile(
                title: Text(
                  '${line['quantity']} × ${item?['name'] ?? 'No disponible'}',
                ),
                subtitle: Text(
                  [
                    if (item != null)
                      ...groups(item)
                          .expand(options)
                          .where((o) => selected.contains(o['id']))
                          .map((o) => o['name'] as String),
                    if ((line['notes'] as String? ?? '').isNotEmpty)
                      line['notes'] as String,
                  ].join(' · '),
                ),
                trailing: IconButton(
                  tooltip: 'Quitar de la propuesta',
                  onPressed: () => setState(() {
                    lines.remove(line);
                    conversation.proposal = {
                      ...conversation.proposal!,
                      'lines': lines,
                    };
                  }),
                  icon: const Icon(Icons.close),
                ),
              );
            },
          ),
        if (!incomplete)
          Padding(
            padding: const EdgeInsets.all(12),
            child: FilledButton.icon(
              onPressed: cart.locked || data?['proposalEnabled'] != true
                  ? null
                  : addProposal,
              icon: const Icon(Icons.playlist_add),
              label: const Text('Revisar pedido propuesto'),
            ),
          ),
      ],
    );
  }

  Widget chat() => Column(
    children: [
      host(),
      const Divider(height: 1),
      Expanded(
        child: ListView(
          controller: scroll,
          padding: const EdgeInsets.all(16),
          children: [
            if (conversation.messages.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  'Bienvenido al Caldero. Soy Brasa, ¿qué te gustaría pedir?',
                ),
              ),
            for (final message in conversation.messages)
              Align(
                alignment: message.user
                    ? Alignment.centerRight
                    : Alignment.centerLeft,
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 520),
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: message.user ? const Color(0xff443541) : surface,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        message.user ? 'Tú' : 'Brasa',
                        style: const TextStyle(
                          color: gold,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(message.text),
                    ],
                  ),
                ),
              ),
            if (conversation.busy) const LinearProgressIndicator(),
            proposal(),
            if (conversation.lastReply?['kind'] == 'request')
              FilledButton.icon(
                onPressed: requestBusy
                    ? null
                    : () => request(
                        conversation.lastReply!['requestType'] as int? ?? 8,
                      ),
                icon: const Icon(Icons.room_service),
                label: Text(
                  'Revisar solicitud: ${services[conversation.lastReply!['requestType']] ?? 'Mesero'}',
                ),
              ),
            if (data?['conversationEnabled'] != true)
              const ListTile(
                leading: Icon(Icons.cloud_off),
                title: Text('Conversación no disponible. Puedes usar el menú.'),
              ),
          ],
        ),
      ),
      Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: input,
                enabled:
                    !conversation.busy &&
                    !conversation.hasPending &&
                    data?['conversationEnabled'] == true,
                maxLength: 400,
                minLines: 1,
                maxLines: 2,
                decoration: const InputDecoration(
                  labelText: 'Tu mensaje',
                  counterText: '',
                ),
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => send(),
              ),
            ),
            const SizedBox(width: 8),
            IconButton.filled(
              tooltip: conversation.hasPending
                  ? 'Reintentar mensaje'
                  : 'Enviar',
              onPressed:
                  conversation.busy || data?['conversationEnabled'] != true
                  ? null
                  : send,
              icon: Icon(conversation.hasPending ? Icons.refresh : Icons.send),
            ),
          ],
        ),
      ),
    ],
  );
  Widget menu() {
    final categories = [
      'Todos',
      ...items.map((i) => i['categoryName'] as String? ?? 'Menú').toSet(),
    ];
    final filtered = items
        .where(
          (i) =>
              (category == 'Todos' || i['categoryName'] == category) &&
              (i['name'] as String).toLowerCase().contains(
                search.toLowerCase(),
              ),
        )
        .toList();
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: TextField(
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              labelText: 'Buscar un plato',
            ),
            onChanged: (value) => setState(() => search = value),
          ),
        ),
        SizedBox(
          height: 48,
          child: ListView(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            scrollDirection: Axis.horizontal,
            children: [
              for (final value in categories)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(value),
                    selected: value == category,
                    onSelected: (_) => setState(() => category = value),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: filtered.isEmpty
              ? const Center(child: Text('No encontramos platos.'))
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: filtered.length,
                  separatorBuilder: (_, _) => const Divider(),
                  itemBuilder: (context, index) {
                    final item = filtered[index];
                    final image = widget.api.imageUrl(
                      item['thumbnailUrl'] as String? ??
                          item['imageUrl'] as String?,
                    );
                    return ListTile(
                      contentPadding: const EdgeInsets.symmetric(vertical: 8),
                      leading: image == null
                          ? const Icon(Icons.restaurant, color: gold, size: 36)
                          : ClipRRect(
                              borderRadius: BorderRadius.circular(6),
                              child: Image.network(
                                image.toString(),
                                width: 64,
                                height: 64,
                                fit: BoxFit.cover,
                                errorBuilder: (_, _, _) => const SizedBox(
                                  width: 64,
                                  child: Icon(Icons.restaurant, color: gold),
                                ),
                              ),
                            ),
                      title: Text(item['name'] as String),
                      subtitle: Text(
                        item['isAvailable'] != true
                            ? 'No disponible'
                            : item['description'] as String? ?? '',
                      ),
                      trailing: SizedBox(
                        width: 80,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '\$${(item['price'] as num).toStringAsFixed(2)}',
                            ),
                            SizedBox(
                              height: 36,
                              child: IconButton(
                                tooltip: 'Agregar ${item['name']}',
                                padding: EdgeInsets.zero,
                                onPressed:
                                    item['isAvailable'] != true ||
                                        cart.locked ||
                                        data?['proposalEnabled'] != true
                                    ? null
                                    : () => editItem(item),
                                icon: const Icon(
                                  Icons.add_circle_outline,
                                  color: gold,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget order() => ListView(
    padding: const EdgeInsets.all(20),
    children: [
      Text('Tu pedido', style: Theme.of(context).textTheme.headlineSmall),
      const SizedBox(height: 12),
      if (cart.lines.isEmpty && data?['activeOrder'] == null)
        const Text('Tu próxima elección comienza en el menú o con Brasa.'),
      for (final line in cart.lines)
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text('${line.quantity} × ${line.item['name']}'),
          subtitle: Text(
            [
              ...groups(line.item)
                  .expand(options)
                  .where((o) => line.selected.contains(o['id']))
                  .map((o) => o['name']),
              if (line.notes.isNotEmpty) line.notes,
            ].join(' · '),
          ),
          trailing: Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text('\$${(line.unitPrice * line.quantity).toStringAsFixed(2)}'),
              IconButton(
                tooltip: 'Editar plato',
                onPressed: cart.locked
                    ? null
                    : () => editItem(line.item, existing: line),
                icon: const Icon(Icons.edit_outlined),
              ),
              IconButton(
                tooltip: 'Quitar plato',
                onPressed: cart.locked
                    ? null
                    : () => setState(() => cart.lines.remove(line)),
                icon: const Icon(Icons.delete_outline),
              ),
            ],
          ),
        ),
      if (cart.lines.isNotEmpty) ...[
        const Divider(),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Total estimado'),
            Text(
              '\$${cart.total.toStringAsFixed(2)}',
              style: const TextStyle(fontSize: 24, color: gold),
            ),
          ],
        ),
        const SizedBox(height: 20),
        FilledButton.icon(
          onPressed:
              cart.busy || (!cart.locked && data?['proposalEnabled'] != true)
              ? null
              : submit,
          icon: Icon(cart.locked ? Icons.refresh : Icons.check),
          label: Text(
            cart.busy
                ? 'Enviando…'
                : cart.locked
                ? 'Verificar envío pendiente'
                : 'Revisar y confirmar',
          ),
        ),
      ],
      if (data?['activeOrder'] case final Json active) ...[
        const Divider(height: 40),
        Text(
          'Pedido #${active['number'] ?? ''}',
          style: Theme.of(context).textTheme.titleLarge,
        ),
        const Text('Registrado en tu mesa'),
        for (final line in (active['items'] as List? ?? []).cast<Json>())
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('${line['quantity']} × ${line['itemName'] ?? 'Plato'}'),
            subtitle: Text(line['notes'] as String? ?? ''),
            trailing: Text(
              '\$${(line['totalPrice'] as num? ?? 0).toStringAsFixed(2)}',
            ),
          ),
        Text(
          'Total: \$${(active['total'] as num? ?? 0).toStringAsFixed(2)}',
          style: const TextStyle(color: gold, fontSize: 22),
        ),
      ],
      if (data?['hasActiveOrder'] == true)
        const Padding(
          padding: EdgeInsets.only(top: 16),
          child: Text(
            'Para agregar algo más al pedido en curso, llama al mesero.',
          ),
        ),
    ],
  );
  Widget serviceView() => ListView(
    padding: const EdgeInsets.all(20),
    children: [
      Text('A tu servicio', style: Theme.of(context).textTheme.headlineSmall),
      const SizedBox(height: 16),
      if (data?['activeRequest'] case final Json active)
        ListTile(
          leading: const Icon(Icons.hourglass_top, color: gold),
          title: Text(services[active['type']] ?? 'Solicitud en curso'),
          subtitle: const Text('El personal está notificado.'),
        ),
      for (final entry in services.entries)
        ListTile(
          leading: Icon(
            entry.key == 7
                ? Icons.receipt_long
                : entry.key == 8
                ? Icons.notifications_active_outlined
                : Icons.room_service_outlined,
            color: gold,
          ),
          title: Text(entry.value),
          trailing: const Icon(Icons.chevron_right),
          onTap: requestBusy ? null : () => request(entry.key),
        ),
    ],
  );
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      titleSpacing: 12,
      title: Row(
        children: [
          Image.asset('assets/ecf_logo.png', width: 46, height: 46),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    'El Caldero Flameante',
                    maxLines: 1,
                    style: TextStyle(
                      fontFamily: 'Cinzel',
                      fontSize: 20,
                      color: gold,
                    ),
                  ),
                ),
                Text(
                  'Mesa ${widget.table['code']}',
                  style: const TextStyle(fontSize: 13),
                ),
              ],
            ),
          ),
        ],
      ),
      actions: [
        IconButton(
          tooltip: 'Actualizar mesa',
          onPressed: () => load(),
          icon: const Icon(Icons.refresh),
        ),
        PopupMenuButton<String>(
          tooltip: 'Opciones de mesa',
          onSelected: (value) => value == 'reset' ? reset() : exit(),
          itemBuilder: (_) => [
            PopupMenuItem(
              value: 'reset',
              enabled: !conversation.busy && !cart.locked,
              child: const Text('Nueva conversación'),
            ),
            const PopupMenuItem(value: 'exit', child: Text('Cerrar sesión')),
          ],
        ),
      ],
    ),
    body: EnchantedBackground(
      subtle: true,
      child: SafeArea(
        child: Column(
          children: [
            if (error != null || voice.issue != null || notice != null)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 10,
                ),
                color: error != null || voice.issue != null
                    ? const Color(0xff57363c)
                    : surface,
                child: Row(
                  children: [
                    Expanded(child: Text(error ?? voice.issue ?? notice!)),
                    IconButton(
                      tooltip: 'Cerrar aviso',
                      onPressed: () => setState(() {
                        error = notice = voice.issue = null;
                      }),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
              ),
            Expanded(
              child: loading
                  ? const Center(child: CircularProgressIndicator())
                  : data == null
                  ? Center(
                      child: FilledButton.icon(
                        onPressed: load,
                        icon: const Icon(Icons.refresh),
                        label: const Text('Reintentar'),
                      ),
                    )
                  : Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 1100),
                        child: switch (tab) {
                          0 => chat(),
                          1 => menu(),
                          2 => order(),
                          _ => serviceView(),
                        },
                      ),
                    ),
            ),
          ],
        ),
      ),
    ),
    bottomNavigationBar: NavigationBar(
      selectedIndex: tab,
      onDestinationSelected: (value) {
        if (value != 0) voice.pause();
        setState(() => tab = value);
      },
      destinations: [
        const NavigationDestination(
          icon: Icon(Icons.auto_awesome_outlined),
          selectedIcon: Icon(Icons.auto_awesome),
          label: 'Brasa',
        ),
        const NavigationDestination(
          icon: Icon(Icons.restaurant_menu),
          label: 'Menú',
        ),
        NavigationDestination(
          icon: Badge(
            isLabelVisible: cart.lines.isNotEmpty,
            label: Text('${cart.lines.length}'),
            child: const Icon(Icons.receipt_long),
          ),
          label: 'Pedido',
        ),
        const NavigationDestination(
          icon: Icon(Icons.room_service_outlined),
          label: 'Solicitudes',
        ),
      ],
    ),
  );
}
