import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/station_provider.dart';
import '../models/completed_order.dart';
import '../models/station_item.dart';
import '../models/station_item_group.dart';
import 'combo_group_header.dart';

class CompletedSidebar extends StatelessWidget {
  final double width;
  const CompletedSidebar({super.key, required this.width});

  @override
  Widget build(BuildContext context) {
    final completed = context.watch<StationProvider>().completedOrders;

    return Container(
      width: width,
      decoration: const BoxDecoration(
        color: Color(0xFF12122A),
        border: Border(left: BorderSide(color: Color(0xFF2A2A4A), width: 1)),
      ),
      child: Column(
        children: [
          // ── Header ─────────────────────────────────────────────────
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
            decoration: const BoxDecoration(
              color: Color(0xFF0A0A1A),
              border: Border(bottom: BorderSide(color: Color(0xFF2A2A4A))),
            ),
            child: Row(
              children: [
                const Icon(
                  Icons.check_circle_rounded,
                  color: Color(0xFF4EE87A),
                  size: 10,
                ),
                const SizedBox(width: 3),
                const Expanded(
                  child: Text(
                    'Completados',
                    style: TextStyle(
                      color: Colors.white70,
                      fontSize: 9,
                      fontWeight: FontWeight.bold,
                      letterSpacing: 0,
                    ),
                  ),
                ),
                if (completed.isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 3,
                      vertical: 1,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFF4EE87A).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(5),
                    ),
                    child: Text(
                      '${completed.length}',
                      style: const TextStyle(
                        color: Color(0xFF4EE87A),
                        fontWeight: FontWeight.bold,
                        fontSize: 8,
                      ),
                    ),
                  ),
              ],
            ),
          ),

          // ── Lista con scroll (los más recientes arriba) ─────────────
          Expanded(
            child: completed.isEmpty
                ? const Center(
                    child: Text(
                      'Ninguno aún',
                      style: TextStyle(color: Colors.white24, fontSize: 8),
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.symmetric(
                      vertical: 4,
                      horizontal: 4,
                    ),
                    itemCount: completed.length,
                    separatorBuilder: (context, index) =>
                        const SizedBox(height: 3),
                    itemBuilder: (_, i) => _CompletedTile(order: completed[i]),
                  ),
          ),
        ],
      ),
    );
  }
}

// ── Tile expandible ───────────────────────────────────────────────────────────

class _CompletedTile extends StatefulWidget {
  final CompletedOrder order;
  const _CompletedTile({required this.order});

  @override
  State<_CompletedTile> createState() => _CompletedTileState();
}

class _CompletedTileState extends State<_CompletedTile> {
  bool _expanded = false;

  String _elapsed() {
    final mins = DateTime.now().difference(widget.order.completedAt).inMinutes;
    if (mins < 1) return 'ahora';
    if (mins == 1) return 'hace 1 min';
    return 'hace $mins min';
  }

  String _orderTitle() {
    final order = widget.order;
    final parts = ['Pedido #${order.orderNumber}'];
    final typeLabel = switch (order.orderType.trim().toLowerCase()) {
      'delivery' => 'A domicilio',
      'takeout' => 'Para llevar',
      _ => null,
    };
    if (typeLabel != null) parts.add(typeLabel);
    final label = order.orderLabel.trim();
    if (label.isNotEmpty && label != '#${order.orderNumber}') {
      parts.add(label);
    }
    return parts.join(' - ');
  }

  String? _orderNotes() {
    final notes = widget.order.orderNotes?.trim();
    if (notes == null || notes.isEmpty) return null;
    return notes;
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF003D1A).withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(4),
        border: Border.all(
          color: _expanded
              ? const Color(0xFF4EE87A).withValues(alpha: 0.5)
              : const Color(0xFF4EE87A).withValues(alpha: 0.2),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // ── Fila principal ──────────────────────────────────────────
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 4),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.only(top: 1),
                  child: Icon(
                    Icons.check_rounded,
                    color: Color(0xFF4EE87A),
                    size: 9,
                  ),
                ),
                const SizedBox(width: 3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _orderTitle(),
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 9,
                        ),
                        softWrap: true,
                      ),
                      if (_orderNotes() != null) ...[
                        const SizedBox(height: 2),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Icon(
                              Icons.info_outline_rounded,
                              color: Colors.amberAccent,
                              size: 8,
                            ),
                            const SizedBox(width: 2),
                            Expanded(
                              child: Text(
                                _orderNotes()!,
                                style: const TextStyle(
                                  color: Colors.amberAccent,
                                  fontSize: 8,
                                  fontWeight: FontWeight.w600,
                                ),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                      ],
                      const SizedBox(height: 1),
                      Wrap(
                        spacing: 6,
                        runSpacing: 2,
                        alignment: WrapAlignment.spaceBetween,
                        children: [
                          Text(
                            '${widget.order.itemCount} ítem${widget.order.itemCount == 1 ? '' : 's'}',
                            style: const TextStyle(
                              color: Colors.white38,
                              fontSize: 8,
                            ),
                          ),
                          Text(
                            _elapsed(),
                            style: const TextStyle(
                              color: Colors.white24,
                              fontSize: 8,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 3),
                // Ícono ojo para expandir/colapsar
                IconButton(
                  tooltip: _expanded ? 'Ocultar pedido' : 'Ver pedido',
                  onPressed: () => setState(() => _expanded = !_expanded),
                  padding: const EdgeInsets.all(6),
                  constraints: const BoxConstraints.tightFor(
                    width: 36,
                    height: 36,
                  ),
                  style: IconButton.styleFrom(
                    backgroundColor: _expanded
                        ? const Color(0xFF4EE87A).withValues(alpha: 0.15)
                        : Colors.transparent,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                  icon: Icon(
                    _expanded
                        ? Icons.visibility_off_outlined
                        : Icons.visibility_outlined,
                    color: _expanded ? const Color(0xFF4EE87A) : Colors.white70,
                    size: 22,
                  ),
                ),
              ],
            ),
          ),

          // ── Detalle expandible ──────────────────────────────────────
          if (_expanded) ...[
            Container(
              height: 1,
              color: const Color(0xFF4EE87A).withValues(alpha: 0.15),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(5, 3, 5, 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: StationItemGroup.fromItems(widget.order.items)
                    .map(
                      (group) => group.isCombo
                          ? Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                ComboGroupHeader(group: group, compact: true),
                                Container(
                                  margin: const EdgeInsets.only(
                                    left: 4,
                                    bottom: 3,
                                  ),
                                  padding: const EdgeInsets.only(left: 4),
                                  decoration: const BoxDecoration(
                                    border: Border(
                                      left: BorderSide(
                                        color: Color(0xFF47717A),
                                      ),
                                    ),
                                  ),
                                  child: Column(
                                    children: group.items
                                        .map((item) => _ItemDetail(item: item))
                                        .toList(),
                                  ),
                                ),
                              ],
                            )
                          : _ItemDetail(item: group.first),
                    )
                    .toList(),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

// ── Detalle de un ítem completado ─────────────────────────────────────────────

class _ItemDetail extends StatelessWidget {
  final StationItem item;
  const _ItemDetail({required this.item});

  @override
  Widget build(BuildContext context) {
    final modifierLabels = item.modifierSelections
        .map((c) => c.label)
        .where((label) => label.isNotEmpty)
        .toList();

    return Padding(
      padding: const EdgeInsets.only(bottom: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'x${item.quantity}',
            style: const TextStyle(
              color: Color(0xFF4EE87A),
              fontWeight: FontWeight.bold,
              fontSize: 8,
            ),
          ),
          const SizedBox(width: 3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  item.displayName,
                  style: const TextStyle(color: Colors.white70, fontSize: 8),
                ),
                if (modifierLabels.isNotEmpty)
                  Text(
                    modifierLabels.join(', '),
                    style: const TextStyle(
                      color: Color(0xFFBB86FC),
                      fontSize: 8,
                    ),
                  ),
                if (item.notes != null && item.notes!.isNotEmpty)
                  Text(
                    item.notes!,
                    style: const TextStyle(color: Colors.amber, fontSize: 8),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
