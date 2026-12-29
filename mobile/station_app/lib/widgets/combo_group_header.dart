import 'package:flutter/material.dart';
import '../models/station_item_group.dart';

class ComboGroupHeader extends StatelessWidget {
  final StationItemGroup group;
  final bool compact;

  const ComboGroupHeader({
    super.key,
    required this.group,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(3, 5, 3, 4),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              Icons.inventory_2_outlined,
              size: compact ? 10 : 12,
              color: const Color(0xFFB9F3FF),
            ),
            const SizedBox(width: 4),
            Expanded(
              child: Text(
                '${group.first.comboQuantity ?? 1} x ${group.first.comboName}',
                style: TextStyle(
                  color: const Color(0xFFB9F3FF),
                  fontWeight: FontWeight.bold,
                  fontSize: compact ? 8 : 10,
                ),
                softWrap: true,
              ),
            ),
          ],
        ),
        const SizedBox(height: 3),
        Wrap(
          spacing: 6,
          runSpacing: 3,
          children: [
            if (group.first.promotionName?.trim().isNotEmpty == true)
              Tooltip(
                message: group.first.promotionName!,
                child: Text(
                  'Promocion',
                  style: TextStyle(
                    color: Colors.amberAccent,
                    fontSize: compact ? 8 : 9,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            if (!compact)
              Tooltip(
                message: 'Componentes en las estaciones seleccionadas',
                child: Text(
                  'Listos: ${group.readyCount}/${group.items.length}',
                  style: const TextStyle(color: Colors.white60, fontSize: 9),
                ),
              ),
          ],
        ),
      ],
    ),
  );
}
