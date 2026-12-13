/**
 * Power
 * -----
 * One number that says how strong a kingdom is. Pure maths, shared by the server (economy.view) and the game (top bar).
 *
 *   power = every building (its category and LEVEL) + every troop (the same per-unit power the battles use)
 *
 * Buildings: base[category] * level ^ exponent. A fresh kingdom (all 20 buildings at level 1) is ~500; all at level 15 is ~34 000.
 * Troops: unitPower(id) * count, with the unit power from the battle system (battleConfig.js), so the number on the top bar
 * and the "power" in the battle sheets speak the same language. Troops that are out (marching, fighting, walking home)
 * still belong to you: pass them as `away`.
 */
export const BUILDING_POWER = {
  base: { hq: 60, wall: 30, command: 30, warehouse: 20, barracks: 40, research: 35, alliance: 25, market: 20, mine: 18, quarry: 18, lumber: 18, farm: 18 },
  fallbackBase: 15,
  exponent: 1.55,
};

export const buildingPower = (category, level) => Math.round((BUILDING_POWER.base[category] ?? BUILDING_POWER.fallbackBase) * Math.pow(Math.max(1, Number(level) || 1), BUILDING_POWER.exponent));

/**
 * @param {{ buildings?: Array<{category:string, level:number}>, troops?: Object<string,number>, away?: Object<string,number>, unitPower: (id:string)=>number }} p
 * @returns {{ buildings:number, troops:number, away:number, total:number, byCategory:Object<string,number> }}
 */
export function powerOf({ buildings = [], troops = {}, away = {}, unitPower }) {
  const byCategory = {};
  let b = 0;
  for (const x of buildings) { const v = buildingPower(x.category, x.level); b += v; byCategory[x.category] = (byCategory[x.category] || 0) + v; }
  const sum = (m) => Object.entries(m || {}).reduce((s, [id, n]) => s + (Number(n) || 0) * (unitPower(id) || 0), 0);
  const home = Math.round(sum(troops)), out = Math.round(sum(away));
  return { buildings: b, troops: home + out, home, away: out, total: b + home + out, byCategory };
}
