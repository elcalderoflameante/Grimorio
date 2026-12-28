import 'package:flutter/material.dart';

import '../../../../core/theme/app_theme.dart';
import '../../data/models/order_models.dart';

/// Promotion selection only; eligibility and pricing remain in the order flow.
class PromotionsList extends StatelessWidget {
  const PromotionsList({
    super.key,
    required this.promotions,
    required this.onSelected,
  });

  final List<PromotionDto> promotions;
  final ValueChanged<PromotionDto> onSelected;

  static const _accents = [
    Color(0xFFFFD060),
    Color(0xFF79D8CB),
    Color(0xFFFFA980),
    Color(0xFFBBA3FF),
    Color(0xFF84C5FF),
    Color(0xFFF3A6D3),
  ];

  @override
  Widget build(BuildContext context) {
    final active = promotions.where((p) => p.isActive).toList();
    final available = active.where((p) => p.isCurrentlyActive).toList();
    final unavailable = active.where((p) => !p.isCurrentlyActive).toList();
    final textTheme = Theme.of(context).textTheme;

    Widget heading(String title) => Padding(
      padding: const EdgeInsets.fromLTRB(4, 12, 4, 12),
      child: Text(
        title,
        style: textTheme.titleMedium?.copyWith(
          color: kParchment,
          fontWeight: FontWeight.w700,
        ),
      ),
    );

    return ListView(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
      children: [
        heading('Disponibles ahora (${available.length})'),
        if (available.isEmpty)
          const Padding(
            padding: EdgeInsets.all(12),
            child: Text(
              'No hay promociones disponibles en este momento.',
              style: TextStyle(color: kParchmentDim),
            ),
          ),
        for (final promotion in available)
          _PromotionCard(
            promotion: promotion,
            accent: _accents[active.indexOf(promotion) % _accents.length],
            onTap: () => onSelected(promotion),
          ),
        if (unavailable.isNotEmpty) ...[
          heading('No disponibles ahora (${unavailable.length})'),
          for (final promotion in unavailable)
            _PromotionCard(promotion: promotion, accent: kParchmentDim),
        ],
      ],
    );
  }
}

class _PromotionCard extends StatelessWidget {
  const _PromotionCard({
    required this.promotion,
    required this.accent,
    this.onTap,
  });

  final PromotionDto promotion;
  final Color accent;
  final VoidCallback? onTap;

  (IconData, String) get _type => switch (promotion.type) {
    'Percentage' => (Icons.percent_rounded, 'Descuento porcentual'),
    'SecondUnitPercentage' => (Icons.filter_2_rounded, 'Segunda unidad'),
    'FixedAmount' => (Icons.savings_outlined, 'Descuento fijo'),
    'FixedPrice' => (Icons.sell_outlined, 'Precio promocional'),
    'BuyXPayY' => (Icons.local_offer_outlined, 'Lleva y paga'),
    _ => (Icons.local_offer_outlined, 'Promoción'),
  };

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    final (icon, label) = _type;
    final textTheme = Theme.of(context).textTheme;
    final description = promotion.description?.trim();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: Color.alphaBlend(accent.withAlpha(enabled ? 22 : 8), kBgCard),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: accent.withAlpha(enabled ? 140 : 45)),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(icon, color: accent, size: 26),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        promotion.name,
                        style: textTheme.titleMedium?.copyWith(
                          color: enabled ? kParchment : kParchmentDim,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  promotion.valueLabel,
                  style: textTheme.titleLarge?.copyWith(
                    color: accent,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  label,
                  style: textTheme.bodyMedium?.copyWith(color: kParchmentDim),
                ),
                if (description != null && description.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    description,
                    style: textTheme.bodyMedium?.copyWith(color: kParchment),
                  ),
                ],
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Icon(
                      enabled ? Icons.check_circle_outline : Icons.schedule,
                      size: 18,
                      color: accent,
                    ),
                    Text(
                      enabled ? 'Disponible ahora' : 'No disponible ahora',
                      style: textTheme.bodyMedium?.copyWith(color: accent),
                    ),
                    if (enabled)
                      Text(
                        'Ver platos →',
                        style: textTheme.bodyMedium?.copyWith(
                          color: kParchment,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
