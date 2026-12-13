/** Inventory items. Counts live in save.data.items = { id: n } (server-owned). Pure. */
const items = [];
const add = (id, kind, name, value) => items.push({ id, kind, name, value });
const RES_NAMES = { food: 'Food', wood: 'Wood', stone: 'Stone', iron: 'Iron' };
for (const [res, name] of Object.entries(RES_NAMES)) [1000, 5000, 20000, 100000].forEach((v, i) => add(`${res}_${i + 1}`, 'resource', `${v / 1000}K ${name}`, v));
[100, 500, 2000, 10000].forEach((v, i) => add(`coin_${i + 1}`, 'resource', `${v} Coins`, v));
[2, 8, 24, 72].forEach((h, i) => add(`shield_${i + 1}`, 'shield', `Shield ${h}h`, h * 3600000));
add('boots_1', 'boots', 'Speed 25%', 0.25);
add('boots_2', 'boots', 'Speed 50%', 0.5);
add('tp_province', 'teleport', 'Province Teleport', 'province');
add('tp_world', 'teleport', 'World Teleport', 'world');
export const ITEMS = new Map(items.map((x) => [x.id, x]));

/** Every player gets these once (new accounts and existing ones). */
export const STARTER_ITEMS = {
  food_2: 2, wood_2: 2, stone_2: 2, iron_1: 2, coin_2: 1,
  shield_2: 1, boots_1: 3, boots_2: 1, tp_province: 1, tp_world: 1,
};
export const giveItems = (data, got) => {
  const out = { ...(data.items || {}) };
  for (const [id, n] of Object.entries(got || {})) if (ITEMS.has(id) && n > 0) out[id] = (out[id] || 0) + n;
  return { ...data, items: out };
};
export const takeItem = (d, id, n = 1) => {
  if (!((d.items?.[id] || 0) >= n)) return false;
  d.items = { ...d.items, [id]: d.items[id] - n };
  if (!d.items[id]) delete d.items[id];
  return true;
};
export const shielded = (data, now = Date.now()) => (data?.shieldUntil || 0) > now;

/** Drop of a beaten NPC camp: always one resource pack (bigger for stronger camps), sometimes something special. */
export function campDrop(level, rand = Math.random) {
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const tier = level >= 8 ? 3 : level >= 4 ? 2 : 1;
  const got = { [`${pick(['food', 'wood', 'stone', 'iron', 'coin'])}_${tier}`]: 1 };
  if (rand() < 0.1 + 0.02 * level) got[pick(['shield_1', 'boots_1', 'boots_1', 'shield_2', level >= 6 ? 'tp_province' : 'boots_1'])] = 1;
  return got;
}
export const EVENT_ITEMS = [
  { food_2: 1, boots_1: 2 }, { wood_2: 1, stone_2: 1, shield_2: 1 }, { tp_province: 1, boots_2: 1 }, { tp_world: 1, shield_3: 1, coin_3: 1 },
];
export const elephantItems = (tier) => (tier > 0 ? { boots_1: tier, shield_1: 1, ...(tier >= 3 ? { boots_2: 1, tp_province: 1 } : {}), ...(tier >= 5 ? { shield_4: 1, tp_world: 1 } : {}) } : {});
