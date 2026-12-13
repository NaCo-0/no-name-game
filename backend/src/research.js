/** Research Center: two branches. Pure (no database). Levels live in save.data.research (server-owned). */
import { httpError } from './httpError.js';
import { vipPerks } from './vip.js';

export const MAX_TECH = 10;
const t = (id, branch, name, desc, key, per) => ({ id, branch, name, desc, key, per });
export const TECHS = [
  t('weapons', 'military', 'Forged Weapons', 'Troop attack', 'atk', 0.03),
  t('armor', 'military', 'Heavy Armor', 'Less damage taken', 'def', 0.02),
  t('vitality', 'military', 'Field Medicine', 'Troop health', 'hp', 0.03),
  t('logistics', 'military', 'Logistics', 'Loot carried', 'carry', 0.06),
  t('drill', 'military', 'Drill', 'Faster training', 'train', 0.03),
  t('farming', 'civil', 'Irrigation', 'Food production', 'food', 0.04),
  t('forestry', 'civil', 'Forestry', 'Wood production', 'wood', 0.04),
  t('masonry', 'civil', 'Masonry', 'Stone production', 'stone', 0.04),
  t('metallurgy', 'civil', 'Metallurgy', 'Iron production', 'iron', 0.04),
  t('engineering', 'civil', 'Engineering', 'Faster building', 'build', 0.03),
  t('diplomacy', 'civil', 'Diplomacy', 'Embassy capacity', 'embassy', 0.08),
];
const DEF = new Map(TECHS.map((x) => [x.id, x]));
const WEIGHTS = {
  military: { food: 0.8, wood: 0.6, stone: 0.4, iron: 1 },
  civil: { food: 0.6, wood: 1, stone: 1, iron: 0.4 },
};

export const techLevel = (d, c, id) => d?.research?.[c]?.levels?.[id] || 0;
/** { atk, def, hp, carry, train, build, food, wood, stone, iron, embassy } as fractions. */
export const bonuses = (d, c) => {
  const out = Object.fromEntries(TECHS.map((x) => [x.key, x.per * techLevel(d, c, x.id)]));
  const vip = vipPerks(d); // VIP perks stack on top of the research
  for (const k of ['food', 'wood', 'stone', 'iron']) out[k] += vip.production;
  for (const k of ['build', 'train', 'atk', 'def']) out[k] += vip[k];
  return out;
};

export const techCost = (id, toLevel) => Object.fromEntries(
  Object.entries(WEIGHTS[DEF.get(id).branch]).map(([r, w]) => [r, Math.round(400 * 1.6 ** (toLevel - 1) * w)]));
export const techSeconds = (toLevel) => Math.round(30 * 2.2 ** (toLevel - 1));

export function researchView(d, c, centerLevel, speed) {
  const current = d.research?.[c]?.current || null;
  return {
    current, centerLevel,
    techs: TECHS.map((x) => {
      const level = techLevel(d, c, x.id), to = level + 1;
      return {
        ...x, level, max: MAX_TECH,
        next: level >= MAX_TECH ? null : {
          cost: techCost(x.id, to), seconds: techSeconds(to) / speed,
          blocked: current ? 'busy' : to > centerLevel ? 'center_level' : null,
        },
      };
    }),
  };
}

/** Mutates `d` (a prepared private copy, already collected). */
export function startResearch(d, c, id, centerLevel, now, speed) {
  if (!DEF.has(id)) throw httpError(404, 'unknown research', { code: 'unknown_tech' });
  const s = ((d.research ||= {})[c] ||= { levels: {}, current: null });
  const to = (s.levels[id] || 0) + 1;
  if (s.current) throw httpError(409, 'the scholars are already busy', { code: 'busy' });
  if (to > MAX_TECH) throw httpError(409, 'already at the maximum level', { code: 'max_level' });
  if (to > centerLevel) throw httpError(409, `upgrade the Research Center to level ${to} first`, { code: 'center_level' });
  const cost = techCost(id, to), res = d.resources[c];
  const miss = Object.keys(cost).filter((r) => (res[r] || 0) < cost[r]);
  if (miss.length) throw httpError(409, `not enough ${miss.join(', ')}`, { code: 'not_enough_resources' });
  for (const r of miss.length ? [] : Object.keys(cost)) res[r] -= cost[r];
  s.current = { id, toLevel: to, startedAt: now, endsAt: now + Math.round((techSeconds(to) * 1000) / speed) };
}
