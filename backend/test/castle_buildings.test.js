import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as eco from '../src/economy.js';
import { simulate } from '../src/battle.js';

const C = 'japanese', H = 3600000;

test('warehouse: collect fills only up to the cap, never removes what is above it', () => {
  const d = eco.settle(eco.prepare(null, C, 0), C, 12 * H);
  eco.collect(d, C);
  for (const r of eco.MAIN_RESOURCES) assert.equal(d.resources[C][r], eco.storageCap(1));
  assert.ok(d.buildings[C].find((b) => b.id === 'farm_1').stored > 0);
  d.resources[C].food = 99999;
  eco.collect(d, C);
  assert.equal(d.resources[C].food, 99999);
});

test('warehouse: the next Main Hall upgrade always fits when the warehouse is as high as the hall', () => {
  for (let n = 1; n < eco.MAX_LEVEL; n++) {
    for (const cost of Object.values(eco.upgradeCost('main_hall', n))) assert.ok(cost <= eco.storageCap(n), `level ${n}`);
  }
});

test('wall: defenders lose fewer troops', () => {
  const side = { formation: 'wedge', slots: { S1: { guard: 100 }, S2: {}, S3: {}, S4: {} } };
  const lost = (wall) => Object.values(simulate(side, side, { wall }).defenderLosses).reduce((a, n) => a + n, 0);
  assert.equal(eco.wallBonus(1), 0);
  assert.ok(lost(eco.wallBonus(15)) < lost(0));
});
