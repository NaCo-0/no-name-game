/** POST /game/items/use { id, count?, expeditionId?, provinceId?, x?, y? } */
import { Op } from 'sequelize';
import { GameSave, Castle, NpcCamp, Expedition, sequelize } from './models.js';
import { Rally, RallyJoin, ProvinceState } from './social/models.js';
import { membershipOf } from './social/alliance.js';
import { httpError } from './httpError.js';
import { prepare, view } from './economy.js';
import { ITEMS, takeItem, shielded } from './items.js';
import * as live from './live.js';

const fail = (code, msg, status = 409) => { throw httpError(status, msg, { code }); };

async function destination(world, spawner, player, item, body) {
  const placed = [...(await Castle.findAll({ where: { playerId: { [Op.ne]: player.id } } })), ...(await Castle.findAll({ where: { isNpc: true } })), ...(await NpcCamp.findAll())];
  if (item.value === 'province') {
    const m = await membershipOf(player.id);
    const st = await ProvinceState.findOne({ where: { provinceId: Number(body.provinceId) } });
    if (!m || !st || (st.holderId !== m.allianceId && st.ownerId !== m.allianceId)) fail('not_yours', 'your alliance does not hold this province');
    const p = spawner.provinces().provinces.find((x) => x.id === st.provinceId);
    return spawner.spotNear(p.capital.tileX, p.capital.tileY, placed, 40) || fail('no_room', 'there is no free place in that province');
  }
  if (Number.isFinite(body.x) && Number.isFinite(body.y)) return spawner.spotNear(body.x, body.y, placed, 15) || fail('bad_spot', 'you cannot build there: try another point');
  return spawner.pickAnySpot(placed) || fail('no_room', 'no free place found');
}

export function useItem(world, spawner, player, body = {}) {
  return world.serial(async () => {
    const item = ITEMS.get(String(body.id));
    if (!item) fail('no_item', 'unknown item', 404);
    const row = await GameSave.findOne({ where: { playerId: player.id } });
    if (!row?.culture) fail('no_culture', 'choose a civilization first');
    const c = row.culture, now = Date.now(), d = prepare(row.data, c, now);
    const n = item.kind === 'resource' ? Math.max(1, Math.min(1000, Math.trunc(Number(body.count) || 1))) : 1;
    if (!takeItem(d, item.id, n)) fail('no_item', 'you do not have this item');
    let march = null, castle = null, spot = null;

    if (item.kind === 'resource') {
      const res = item.id.split('_')[0];
      d.resources[c][res] = Math.min(1e12, (d.resources[c][res] || 0) + item.value * n);
    } else if (item.kind === 'shield') {
      if (await Expedition.count({ where: { playerId: player.id, campType: 'castle', status: 'marching' } })) fail('attacking', 'your army is attacking a castle');
      d.shieldUntil = Math.max(now, d.shieldUntil || 0) + item.value;
    } else if (item.kind === 'boots') {
      march = await Expedition.findOne({ where: { id: Number(body.expeditionId) || 0, playerId: player.id, claimed: false } });
      const end = march && (march.status === 'marching' ? march.arriveAt : march.returnAt);
      if (!march || end <= now) fail('no_march', 'choose an army that is on the road');
    } else {
      castle = await Castle.findOne({ where: { playerId: player.id } });
      if (!castle) fail('no_castle', 'you have no castle');
      if (await Expedition.count({ where: { playerId: player.id, claimed: false } })) fail('armies_out', 'bring all your armies home first');
      const open = await Rally.findAll({ where: { status: { [Op.in]: ['gathering', 'marching'] } } });
      if (open.some((r) => r.targetKey === castle.key)) fail('under_attack', 'a rally is coming for your castle');
      if (open.length && (await RallyJoin.findAll({ where: { playerId: player.id, rallyId: open.map((r) => r.id) } })).some((j) => !j.result)) fail('armies_out', 'leave your rallies first');
      spot = await destination(world, spawner, player, item, body);
    }

    const version = await sequelize.transaction(async (t) => {
      const [ok] = await GameSave.update({ data: d, revision: row.revision + 1 }, { where: { id: row.id, revision: row.revision }, transaction: t });
      if (!ok) fail('stale', 'stale save: try again');
      if (march) {
        const marching = march.status === 'marching';
        const cut = Math.round(((marching ? march.arriveAt : march.returnAt) - now) * item.value);
        await march.update(marching ? { arriveAt: march.arriveAt - cut, returnAt: march.returnAt - cut } : { returnAt: march.returnAt - cut }, { transaction: t });
      }
      if (spot) await castle.update({ tileX: spot.tileX, tileY: spot.tileY }, { transaction: t });
      return row.revision + 1;
    });
    if (spot) live.broadcast({ type: 'castle', castle: world.castleJson(castle) });
    return { version, ...view(d, c, now), teleported: !!spot };
  });
}

/** Provinces the player's alliance holds (targets of the province teleport). */
export async function myProvinces(spawner, player) {
  const m = await membershipOf(player.id);
  if (!m) return [];
  const rows = await ProvinceState.findAll({ where: { [Op.or]: [{ holderId: m.allianceId }, { ownerId: m.allianceId }] } });
  const names = new Map(spawner.provinces().provinces.map((p) => [p.id, p.name]));
  return rows.map((r) => ({ id: r.provinceId, name: names.get(r.provinceId) || `#${r.provinceId}` }));
}
