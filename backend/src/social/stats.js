/** Kill counter: every enemy soldier a player kills in a battle is added to their lifetime kills (shown in the rankings). */
import { PlayerStat } from './models.js';

export async function addKills(playerId, n) {
  n = Math.floor(Number(n) || 0);
  if (!playerId || n <= 0) return;
  try {
    const [row] = await PlayerStat.findOrCreate({ where: { playerId }, defaults: { playerId, kills: 0 } });
    await row.increment('kills', { by: n });
  } catch (e) { console.error('[stats] kills not saved:', e.message); }
}

export const killsMap = async () => new Map((await PlayerStat.findAll()).map((r) => [r.playerId, r.kills]));
export const sumTroops = (o) => Object.values(o || {}).reduce((a, b) => a + (Number(b) || 0), 0);
