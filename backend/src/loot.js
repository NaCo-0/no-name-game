/** Raid limits: the warehouse keeps part of every resource safe, and an army only brings home what it can carry. */
import * as C from './battleConfig.js';
import { storageCap } from './economy.js';

export const SAFE_SHARE = 0.2; // of the warehouse capacity, per resource

export function safeAmount(data, culture) {
  const level = data?.buildings?.[culture]?.find((b) => b.id === 'warehouse')?.level || 1;
  return Math.floor(storageCap(level) * SAFE_SHARE);
}
export const lootable = (data, culture, have) => Math.max(0, (have || 0) - safeAmount(data, culture));

/** Cuts a loot bundle down to what the surviving soldiers can carry. */
export function capLoot(loot, survivors, carryBonus = 0) {
  let cap = 0;
  for (const [id, n] of Object.entries(survivors || {})) cap += n * (C.CARRY[C.unitStats(id)?.cls] || 0);
  cap = Math.floor(cap * (1 + carryBonus));
  const total = Object.values(loot || {}).reduce((a, n) => a + n, 0);
  const f = total > cap ? cap / total : 1;
  return Object.fromEntries(Object.entries(loot || {}).map(([k, n]) => [k, Math.floor(n * f)]).filter(([, n]) => n > 0));
}
