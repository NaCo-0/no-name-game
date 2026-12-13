/** Which player castles cannot be attacked right now (same rules as pvp.js): a shield item or beginner protection. */
import { Op } from 'sequelize';
import { Castle, GameSave } from './models.js';
import { shielded } from './items.js';
import * as C from './battleConfig.js';
import { troopsOf } from './social/saves.js';

export async function protectedCastleIds() {
  const castles = await Castle.findAll({ where: { isNpc: false } });
  const rows = await GameSave.findAll({ where: { playerId: { [Op.in]: castles.map((c) => c.playerId) } } });
  const saves = new Map(rows.map((r) => [r.playerId, r]));
  return castles.filter((c) => {
    const row = saves.get(c.playerId);
    return row && (shielded(row.data) || row.revision < C.PROTECT_REVISION || C.armyPower(troopsOf(row), {}) < C.PROTECT_POWER);
  }).map((c) => c.key).sort();
}
