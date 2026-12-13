import { GameSave } from './models.js';
import { bonuses } from './research.js';
import { prepare } from './economy.js';

/** Research bonuses of a player (finished research counts even if the save was not written since). */
export async function buffsOf(playerId) {
  const row = await GameSave.findOne({ where: { playerId } });
  return row?.culture ? bonuses(prepare(row.data, row.culture, Date.now()), row.culture) : {};
}
