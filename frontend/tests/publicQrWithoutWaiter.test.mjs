import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');
test('QR web and branch configuration no longer integrate the virtual waitress', () => {
  for (const path of ['frontend/src/pages/PublicTableRequest.tsx',
    'frontend/src/components/Branches/BranchConfigurationForm.tsx',
    'frontend/src/types/index.ts', 'frontend/src/services/api.ts',
    'backend/Grimorio.API/Controllers/TableServiceController.cs',
    'backend/Grimorio.Application/DTOs/TableServiceDtos.cs',
    'backend/Grimorio.Application/DTOs/BranchDto.cs']) {
    assert.doesNotMatch(readFileSync(resolve(root, path), 'utf8'), /VirtualWaiter|virtualWaiter|BrasaAvatar/);
  }
  const packages = JSON.parse(readFileSync(resolve(root, 'frontend/package.json'), 'utf8'));
  assert.equal(packages.dependencies.three, undefined);
  assert.equal(packages.devDependencies['@types/three'], undefined);
  const qr = readFileSync(resolve(root, 'frontend/src/pages/PublicTableRequest.tsx'), 'utf8');
  assert.match(qr, /createIdempotencyKey\(\)/);
  assert.match(qr, /createPublicDraftOrder/);
  assert.match(qr, /PublicLoyaltyLink/);
});
