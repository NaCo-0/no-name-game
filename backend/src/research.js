/**
 * Research Center: two tabs (Economy, Military), five layers each. Pure (no database). Levels live in save.data.research (server-owned).
 *
 * A research is available when
 *   - the Research Center is at least the layer's level (LAYER_CENTER),
 *   - its prerequisite research(es) have reached the stated level (only needed for the first study).
 * Every level adds `per` to each of its effects. Effects:
 *   global:  build, research, train, move (march speed), carry, atk, def, hp, fort (wall + defenders), marchCap,
 *            food, wood, stone, iron, prod (all four), storage, safe (safe part of the warehouse),
 *            fee (market fee / tax: lower), tradeCap (market and alliance-trade capacity), gather (map gathering: not in the game yet)
 *   by class (bonuses().cls[class]): atk, hp, def, speed
 */
import { httpError } from './httpError.js';

export const BRANCHES = ['economy', 'military'];
/** Research Center level needed to study a layer (1..5) of each branch. */
export const LAYER_CENTER = { economy: [1, 4, 7, 11, 15], military: [1, 5, 8, 12, 15] };

/** [id, branch, layer, name, description, max, [effects], [tier (row), col (0..1)], requires {id: level}] */
const T = (id, branch, layer, name, desc, max, effects, pos, requires = {}) => ({ id, branch, layer, name, desc, max, effects, tier: pos[0], col: pos[1], requires });
// effect: [key, per level] or [key, per level, class]
const E = (key, per, cls) => ({ key, per, ...(cls ? { cls } : {}) });

export const TECHS = [
  // ---- Economy ----
  T('management', 'economy', 1, 'Basic Management', 'Construction speed', 5, [E('build', 0.03)], [0, 0.5]),
  T('farming', 'economy', 1, 'Basic Farming', 'Food production', 5, [E('food', 0.04)], [1, 0.25], { management: 1 }),
  T('forestry', 'economy', 1, 'Basic Forestry', 'Wood production', 5, [E('wood', 0.04)], [1, 0.75], { management: 1 }),
  T('mining', 'economy', 2, 'Basic Mining', 'Stone production', 5, [E('stone', 0.04)], [2, 0.2], { farming: 3 }),
  T('warehousing', 'economy', 2, 'Warehousing', 'Warehouse capacity', 5, [E('storage', 0.05)], [2, 0.5], { farming: 3, forestry: 3 }),
  T('smelting', 'economy', 2, 'Smelting', 'Iron production', 5, [E('iron', 0.04)], [2, 0.8], { forestry: 3 }),
  T('bargaining', 'economy', 3, 'Market Bargaining', 'Lower market fee and tax', 5, [E('fee', 0.02)], [3, 0.2], { mining: 3 }),
  T('adv_engineering', 'economy', 3, 'Advanced Engineering', 'Research speed', 5, [E('research', 0.03)], [3, 0.5], { warehousing: 5 }),
  T('secret_vault', 'economy', 3, 'Secret Vault', 'Safe part of the warehouse (anti-raid)', 5, [E('safe', 0.05)], [3, 0.8], { smelting: 3 }),
  T('fast_gathering', 'economy', 4, 'Fast Gathering', 'Gathering speed on the map', 5, [E('gather', 0.05)], [4, 0.2], { bargaining: 3 }),
  T('modern_architecture', 'economy', 4, 'Modern Architecture', 'Construction speed', 10, [E('build', 0.02)], [4, 0.5], { adv_engineering: 4 }),
  T('great_caravans', 'economy', 4, 'Great Caravans', 'Market trade capacity', 5, [E('tradeCap', 0.05)], [4, 0.8], { secret_vault: 3 }),
  T('mass_production', 'economy', 5, 'Mass Production', 'Production of all resources', 10, [E('prod', 0.03)], [5, 0.2], { fast_gathering: 5 }),
  T('fortified_warehouses', 'economy', 5, 'Fortified Warehouses', 'Warehouse capacity and safe capacity', 10, [E('storage', 0.04), E('safe', 0.04)], [5, 0.8], { great_caravans: 5 }),
  T('empire_economy', 'economy', 5, 'Imperial Economy', 'Construction and research speed', 5, [E('build', 0.04), E('research', 0.04)], [6, 0.5], { mass_production: 5, fortified_warehouses: 5 }),
  // ---- Military ----
  T('discipline', 'military', 1, 'Military Discipline', 'Attack of all troops', 5, [E('atk', 0.02)], [0, 0.5]),
  T('shield_making', 'military', 1, 'Shield Making', 'Defense of all troops', 5, [E('def', 0.02)], [1, 0.25], { discipline: 1 }),
  T('forced_march', 'military', 1, 'Forced March', 'Army march speed', 5, [E('move', 0.03)], [1, 0.75], { discipline: 1 }),
  T('swordsmanship', 'military', 2, 'Swordsmanship', 'Attack and health of swordsmen', 5, [E('atk', 0.03, 'sword'), E('hp', 0.03, 'sword')], [2, 0.2], { shield_making: 3 }),
  T('logistics', 'military', 2, 'Logistics and Plunder', 'Loot carried by troops', 5, [E('carry', 0.05)], [2, 0.5], { shield_making: 3, forced_march: 3 }),
  T('spearmanship', 'military', 2, 'Spearmanship', 'Defense and health of spearmen', 5, [E('def', 0.03, 'spear'), E('hp', 0.03, 'spear')], [2, 0.8], { forced_march: 3 }),
  T('precision_archery', 'military', 3, 'Precision Archery', 'Attack of archers', 5, [E('atk', 0.03, 'archer')], [3, 0.2], { swordsmanship: 3 }),
  T('general_mobilization', 'military', 3, 'General Mobilization', 'Training speed in all barracks', 5, [E('train', 0.03)], [3, 0.5], { logistics: 5 }),
  T('battle_riding', 'military', 3, 'Battle Riding', 'Attack and speed of cavalry', 5, [E('atk', 0.03, 'cav'), E('speed', 0.03, 'cav')], [3, 0.8], { spearmanship: 3 }),
  T('steel_smithing', 'military', 4, 'Steel Smithing', 'Attack of all troops', 10, [E('atk', 0.02)], [4, 0.2], { precision_archery: 4 }),
  T('field_command', 'military', 4, 'Field Command', 'March capacity (troops in one army)', 5, [E('marchCap', 0.05)], [4, 0.5], { general_mobilization: 5 }),
  T('heavy_armor', 'military', 4, 'Heavy Armor', 'Defense of all troops', 10, [E('def', 0.02)], [4, 0.8], { battle_riding: 4 }),
  T('field_medicine', 'military', 5, 'Battlefield Medicine', 'Health of all troops', 10, [E('hp', 0.02)], [5, 0.2], { steel_smithing: 5 }),
  T('city_fortifications', 'military', 5, 'City Fortifications', 'Power of the wall and defending troops', 10, [E('fort', 0.03)], [5, 0.8], { heavy_armor: 5 }),
  T('grand_strategy', 'military', 5, 'Grand Strategy', 'Attack, defense and health of all troops', 5, [E('atk', 0.03), E('def', 0.03), E('hp', 0.03)], [6, 0.5], { field_medicine: 5, city_fortifications: 5 }),
];
const DEF = new Map(TECHS.map((x) => [x.id, x]));
export const centerNeeded = (id) => LAYER_CENTER[DEF.get(id).branch][DEF.get(id).layer - 1];

const WEIGHTS = {
  military: { food: 0.8, wood: 0.6, stone: 0.4, iron: 1 },
  economy: { food: 0.6, wood: 1, stone: 1, iron: 0.4 },
};
/** Cost / time grow with the layer and with the level inside a research. */
const LAYER_COST = [1, 3, 8, 20, 50];
const LAYER_TIME = [1, 4, 12, 36, 100];

export const techLevel = (d, c, id) => d?.research?.[c]?.levels?.[id] || 0;

const KEYS = ['build', 'research', 'train', 'move', 'carry', 'atk', 'def', 'hp', 'fort', 'marchCap', 'food', 'wood', 'stone', 'iron', 'prod', 'storage', 'safe', 'fee', 'tradeCap', 'gather'];
/** Fractions of every effect, plus `cls` = { spear|sword|cav|archer: { atk, def, hp, speed } } (class effects only). */
export function bonuses(d, c) {
  const out = Object.fromEntries(KEYS.map((k) => [k, 0]));
  const cls = {};
  for (const x of TECHS) {
    const level = techLevel(d, c, x.id);
    if (!level) continue;
    for (const f of x.effects) {
      if (f.cls) { ((cls[f.cls] ||= {})[f.key] = (cls[f.cls][f.key] || 0) + f.per * level); }
      else out[f.key] += f.per * level;
    }
  }
  return { ...out, cls };
}
/** A global bonus plus the class bonus of the same kind (what a troop of that class really gets). */
export const classBonus = (b, cls, key) => (b?.[key] || 0) + (b?.cls?.[cls]?.[key] || 0);

export const techCost = (id, toLevel) => {
  const x = DEF.get(id);
  return Object.fromEntries(Object.entries(WEIGHTS[x.branch]).map(([r, w]) => [r, Math.round(300 * LAYER_COST[x.layer - 1] * 1.45 ** (toLevel - 1) * w)]));
};
export const techSeconds = (id, toLevel) => Math.round(60 * LAYER_TIME[DEF.get(id).layer - 1] * 1.5 ** (toLevel - 1));

const requirements = (d, c, id) => Object.entries(DEF.get(id).requires).map(([rid, level]) => ({
  id: rid, name: DEF.get(rid).name, level, met: techLevel(d, c, rid) >= level,
}));
/** `speed` = economy speed (dev) x research speed bonus. */
export function researchView(d, c, centerLevel, speed) {
  const current = d.research?.[c]?.current || null;
  const b = bonuses(d, c), sp = speed * (1 + b.research);
  return {
    current, centerLevel, branches: BRANCHES, layerCenter: LAYER_CENTER, speedBonus: b.research,
    techs: TECHS.map((x) => {
      const level = techLevel(d, c, x.id), to = level + 1, need = centerNeeded(x.id);
      const requires = requirements(d, c, x.id);
      const locked = level === 0 && requires.some((r) => !r.met);
      return {
        id: x.id, branch: x.branch, name: x.name, desc: x.desc, layer: x.layer, centerNeeded: need, level, max: x.max, tier: x.tier, col: x.col,
        key: x.effects[0].key, per: x.effects[0].per, effects: x.effects, requires, locked,
        next: level >= x.max ? null : {
          cost: techCost(x.id, to), seconds: techSeconds(x.id, to) / sp,
          blocked: locked ? 'requires' : current ? 'busy' : centerLevel < need ? 'center_level' : null,
        },
      };
    }),
  };
}

/** Mutates `d` (a prepared private copy, already collected). */
export function startResearch(d, c, id, centerLevel, now, speed) {
  if (!DEF.has(id)) throw httpError(404, 'unknown research', { code: 'unknown_tech' });
  const x = DEF.get(id);
  const s = ((d.research ||= {})[c] ||= { levels: {}, current: null });
  const to = (s.levels[id] || 0) + 1;
  if (s.current) throw httpError(409, 'the scholars are already busy', { code: 'busy' });
  if (to > x.max) throw httpError(409, 'already at the maximum level', { code: 'max_level' });
  const missing = to === 1 ? requirements(d, c, id).filter((r) => !r.met) : [];
  if (missing.length) throw httpError(409, `first study ${missing.map((r) => `${r.name} ${r.level}`).join(' and ')}`, { code: 'requires' });
  const need = centerNeeded(id);
  if (centerLevel < need) throw httpError(409, `upgrade the Research Center to level ${need} first`, { code: 'center_level', need });
  const cost = techCost(id, to), res = d.resources[c];
  const miss = Object.keys(cost).filter((r) => (res[r] || 0) < cost[r]);
  if (miss.length) throw httpError(409, `not enough ${miss.join(', ')}`, { code: 'not_enough_resources' });
  for (const r of Object.keys(cost)) res[r] -= cost[r];
  const sp = speed * (1 + bonuses(d, c).research);
  s.current = { id, toLevel: to, startedAt: now, endsAt: now + Math.round((techSeconds(id, to) * 1000) / sp) };
}

/** The same bonuses for a side that is being attacked at home: City Fortifications adds to the defense of its troops (the wall part is in economy.wallBonusOf). */
export const asDefender = (b) => ({ ...b, def: (b.def || 0) + (b.fort || 0) });
