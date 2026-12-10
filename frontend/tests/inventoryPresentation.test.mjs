import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatInventoryQuantity, normalizeInventorySearch } from '../src/utils/inventoryPresentation.ts';

test('shows small positive and negative stock without reducing precision to two decimals', () => {
  assert.match(formatInventoryQuantity(0.0001, 'kg'), /^0[.,]0001 kg$/);
  assert.match(formatInventoryQuantity(-0.004, 'kg'), /^-0[.,]004 kg$/);
  assert.match(formatInventoryQuantity(1.2345), /^1[.,]2345$/);
});
test('does not add decimals to whole units or expose invalid quantities', () => {
  assert.equal(formatInventoryQuantity(12, 'un'), '12 un');
  assert.equal(formatInventoryQuantity(-0), '0');
  for (const value of [null, undefined, NaN, Infinity]) assert.equal(formatInventoryQuantity(value, 'g'), '-');
});
test('search normalization supports accents, case, whitespace and codes', () => {
  assert.equal(normalizeInventorySearch('  CATEGORIA Ácida  '), 'categoria acida');
  assert.equal(normalizeInventorySearch('VER-001'), 'ver-001');
  assert.equal(normalizeInventorySearch(undefined), '');
});
