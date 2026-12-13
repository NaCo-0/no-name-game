/** Donating troops to an alliance member: they march to the friend's embassy. */
import { Castle, GameSave, sequelize } from '../models.js';
import { membershipOf } from './alliance.js';
import { writeRow } from './saves.js';
import { httpError } from '../httpError.js';
import { prepare, view } from '../economy.js';
import { embassyCap, embassyUsed, embassyOf } from '../embassy.js';
import { TROOPS } from '../troops.js';
import * as live from '../live.js';

const fail = (code, msg, status = 409) => { throw httpError(status, msg, { code }); };
let chain = Promise.resolve();
const serial = (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };

async function friend(player, id) {
  const [a, b] = [await membershipOf(player.id), await membershipOf(id)];
  if (id === player.id || !a || !b || a.allianceId !== b.allianceId) fail('not_ally', 'choose a member of your alliance');
}
async function load(playerId, t) {
  const row = await GameSave.findOne({ where: { playerId }, transaction: t });
  if (!row?.culture) fail('no_culture', 'this player has no kingdom yet');
  row.data = prepare(row.data, row.culture, Date.now());
  return row;
}

export async function room(player, id) {
  await friend(player, id);
  const r = await load(id);
  return { cap: embassyCap(r.data, r.culture), used: embassyUsed(r.data, r.culture) };
}

export const donate = (world, player, body = {}) => serial(async () => {
  const toId = Number(body.playerId);
  await friend(player, toId);
  const troops = {};
  for (const [id, n] of Object.entries(body.troops || {})) {
    if (!TROOPS.has(id) || !Number.isInteger(n) || n < 0) fail('bad_troops', 'invalid troops', 400);
    if (n) troops[id] = n;
  }
  const total = Object.values(troops).reduce((a, n) => a + n, 0);
  if (!total) fail('bad_troops', 'choose at least one soldier', 400);
  const from = await Castle.findOne({ where: { playerId: player.id } });
  const to = await Castle.findOne({ where: { playerId: toId } });
  if (!from || !to) fail('no_castle', 'both players need a castle');
  if (world.route && world.route(from, to) === null) throw world.noRoad();

  return sequelize.transaction(async (t) => {
    const me = await load(player.id, t), other = await load(toId, t);
    const have = me.data.army.troops[me.culture];
    for (const [id, n] of Object.entries(troops)) {
      if ((have[id] || 0) < n) fail('not_enough_troops', `you do not have ${n} x ${id}`);
      have[id] -= n;
      if (!have[id]) delete have[id];
    }
    const free = embassyCap(other.data, other.culture) - embassyUsed(other.data, other.culture);
    if (total > free) fail('embassy_full', `their embassy only has room for ${Math.max(0, free)} soldiers`);
    const now = Date.now();
    const e = { ...embassyOf(other.data, other.culture) };
    e.incoming = [...e.incoming, { from: player.username, fromId: player.id, troops, arriveAt: now + world.marchMs(from, to) }];
    other.data.embassy = { ...(other.data.embassy || {}), [other.culture]: e };
    await writeRow(other, other.data, t);
    const version = await writeRow(me, me.data, t);
    live.send(toId, { type: 'alliance', why: 'donation' });
    return { version, ...view(me.data, me.culture, now) };
  });
});
