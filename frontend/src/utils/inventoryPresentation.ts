const quantityFormatter = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 4 });

export function formatInventoryQuantity(value: number | null | undefined, unit = '') {
  if (value == null || !Number.isFinite(value)) return '-';
  return `${quantityFormatter.format(value === 0 ? 0 : value)}${unit ? ` ${unit}` : ''}`;
}

export function normalizeInventorySearch(value: string | null | undefined) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
