/** PvP: defense layout (Meta) + instant castle attack. */
import { Castle, GameSave, Meta, Expedition, Player, sequelize } from './models.js';
import { httpError } from './httpError.js';
import { normalizeLayout, bestAutoLayout, layoutArmy, simulate, fitLayout } from './battle.js';
import * as mail from './mail.js';
import { addKills, sumTroops } from './social/stats.js';
import * as C from './battleConfig.js';
import * as live from './live.js';
import { prepare, wallBonusOf, marchCapacity } from './economy.js';
import { bonuses, asDefender } from './research.js';
import { buffsOf } from './buffs.js';
import { shielded } from './items.js';
import { lootable } from './loot.js';
import { embassyOf, merge, splitLosses, withEmbassy } from './embassy.js';

let chain = Promise.resolve();
const serial = (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };

const RES = ['food', 'wood', 'stone', 'iron', 'coin'];
const defKey = (playerId) => `defense:${playerId}`;
const troopsOf = (row) => ({ ...((((row.data || {}).army || {}).troops || {})[row.culture] || {}) });
const resOf = (row) => ({ food: 0, wood: 0, stone: 0, iron: 0, coin: 0, ...(((row.data || {}).resources || {})[row.culture] || {}) });

function withState(row, troops, resources) {
  const data = row.data || {};
  const army = { ...(data.army || { troops: {}, queue: {} }) };
  army.troops = { ...(army.troops || {}), [row.culture]: troops };
  const out = { ...data, army };
  if (resources) out.resources = { ...(data.resources || {}), [row.culture]: resources };
  return out;
}

async function write(row, data, transaction) {
  const [n] = await GameSave.update({ data, revision: row.revision + 1 }, { where: { id: row.id, revision: row.revision }, transaction });
  if (!n) throw httpError(409, 'stale save: try again', { code: 'stale', version: row.revision });
  return row.revision + 1;
}

async function loadRow(playerId) {
  const row = await GameSave.findOne({ where: { playerId } });
  if (!row?.culture) throw httpError(409, 'choose a civilization first (POST /api/game/join)', { code: 'no_culture' });
  row.data = prepare(row.data, row.culture, Date.now()); // economy up to date (finished training counts as troops); written back with the battle result
  return row;
}

async function savedLayout(playerId) {
  const m = await Meta.findByPk(defKey(playerId));
  try { return m?.value ? JSON.parse(m.value) : null; } catch { return null; }
}

/** Saved layout if it still fits the army, else an auto layout. */
function usable(saved, army) {
  if (saved) { try { return normalizeLayout(saved, army); } catch { /* troops changed */ } }
  return bestAutoLayout(army, saved?.formation);
}

/** Lost troops: the wounded share comes back. */
function apply(have, losses) {
  const left = { ...have }, dead = {}, wounded = {};
  for (const [id, n] of Object.entries(losses || {})) {
    const w = Math.floor(n * C.WOUNDED_SHARE), d = n - w;
    if (w) wounded[id] = w;
    if (d) dead[id] = d;
    left[id] = (left[id] || 0) - d;
    if (left[id] <= 0) delete left[id];
  }
  return { left, dead, wounded };
}

export async function getDefense(player) {
  const row = await loadRow(player.id);
  const army = troopsOf(row), saved = await savedLayout(player.id);
  return { layout: usable(saved, army), saved: !!saved, army, version: row.revision };
}

export async function setDefense(player, body = {}) {
  const row = await loadRow(player.id);
  const layout = normalizeLayout(body.layout, troopsOf(row));
  await Meta.upsert({ key: defKey(player.id), value: JSON.stringify(layout) });
  return { layout };
}

let W = null;
/** app.js hands over the world: castle attacks are marches now (the army walks, fights when it arrives, and walks home like a camp expedition). */
export function bind(world) { W = world; world.hooks.castle = resolveCastleArrival; }

/** body: { castleId, layout | troops, baseVersion } : the army leaves NOW, the fight happens when it gets there. */
export const attackCastle = (player, body = {}) => serial(async () => {
  const att = await loadRow(player.id);
  if (Number.isInteger(body.baseVersion) && body.baseVersion !== att.revision) {
    throw httpError(409, 'stale save: save first, then attack', { code: 'stale', version: att.revision });
  }
  const castle = await Castle.findOne({ where: { key: String(body.castleId || '') } });
  if (!castle) throw httpError(404, 'this castle does not exist', { code: 'no_castle' });
  if (castle.isNpc) throw httpError(400, 'npc castles cannot be attacked yet', { code: 'npc_castle' });
  if (castle.playerId === player.id) throw httpError(400, 'you cannot attack your own castle', { code: 'own_castle' });
  const def = await loadRow(castle.playerId);
  const attHave = troopsOf(att), defHave = troopsOf(def);
  const attLayout = normalizeLayout(body.layout ?? bestAutoLayout(body.troops || {}), attHave);
  if (def.revision < C.PROTECT_REVISION || C.armyPower(defHave, {}) < C.PROTECT_POWER) {
    throw httpError(409, 'this player is under beginner protection', { code: 'protected' });
  }
  if (shielded(def.data)) throw httpError(409, 'this player has a shield', { code: 'shielded' });
  att.data = { ...att.data, shieldUntil: 0 }; // attacking drops your own shield
  const mine = await Castle.findOne({ where: { playerId: player.id } });
  if (!mine) throw httpError(409, 'you have no castle yet', { code: 'no_castle' });
  const active = await Expedition.count({ where: { playerId: player.id, claimed: false } });
  if (active >= W.rules.maxActive) throw httpError(409, `at most ${W.rules.maxActive} armies can be out at the same time`, { code: 'too_many' });

  if (W.route && W.route(mine, castle) === null) throw W.noRoad(); // the mountains block every way (checked before the troops are spent)
  const sent = layoutArmy(attLayout), left = { ...attHave };
  const cap = marchCapacity(att.data, att.culture), sentTotal = Object.values(sent).reduce((a, n) => a + n, 0);
  if (sentTotal > cap) throw httpError(409, `one army can have at most ${cap} troops (upgrade the Command building or study Field Command)`, { code: 'march_cap', cap });
  for (const [id, n] of Object.entries(sent)) { left[id] -= n; if (left[id] <= 0) delete left[id]; }
  const version = await write(att, withState(att, left, resOf(att)));
  const now = Date.now(), oneWay = W.marchMs(mine, castle, C.armySpeed(sent, bonuses(att.data, att.culture)));
  const e = await Expedition.create({
    playerId: player.id, campKey: `castle:${castle.key}`, campType: 'castle', campLevel: 0, troops: sent,
    fromX: mine.tileX, fromY: mine.tileY, toX: castle.tileX, toY: castle.tileY,
    arriveAt: now + oneWay, returnAt: now + 2 * oneWay, status: 'marching', report: { plan: { layout: attLayout, castleName: castle.name } },
  });
  live.send(castle.playerId, { type: 'incoming', by: player.username, arriveAt: e.arriveAt });
  return { now, expedition: W.expJson(e, now), save: { version, troops: left } };
});

/** The army reached the castle (called by world.resolveDue inside world.serial). Returns the expedition's report: survivors + loot come home with it. */
async function resolveCastleArrival(e) {
  const castleKey = String(e.campKey).slice('castle:'.length), plan = (e.report || {}).plan || {};
  const castle = await Castle.findOne({ where: { key: castleKey } });
  const attName = (await Player.findByPk(e.playerId))?.username || 'Someone';
  const gone = (reason) => ({ gone: true, reason, win: false, castleId: castleKey, castleName: plan.castleName || 'castle', survivors: e.troops, losses: {}, loot: {} });
  if (!castle || castle.isNpc || castle.playerId === e.playerId) return gone('gone');
  if (castle.tileX !== e.toX || castle.tileY !== e.toY) return gone('moved');
  const attLayout = fitLayout(plan.layout, e.troops);

  for (let tries = 0; ; tries++) {
    const def = await loadRow(castle.playerId);
    if (shielded(def.data)) return gone('protected');
    const defHave = troopsOf(def);
    if (def.revision < C.PROTECT_REVISION || C.armyPower(defHave, {}) < C.PROTECT_POWER) return gone('protected');
    const guests = embassyOf(def.data, def.culture).troops, all = merge(defHave, guests);
    const saved = await savedLayout(castle.playerId);
    const defLayout = Object.keys(guests).length ? fitLayout(saved, all, saved?.formation) : usable(saved, all);
    const att = await buffsOf(e.playerId);
    const r = simulate(attLayout, defLayout, { wall: wallBonusOf(def.data, def.culture), att, def: asDefender(bonuses(def.data, def.culture)) });
    const A = apply(e.troops, r.attackerLosses), split = splitLosses(defHave, guests, r.defenderLosses);
    const D = apply(defHave, split.mine), G = apply(guests, split.theirs);
    const defRes = resOf(def), loot = {};
    if (r.win) {
      let cap = 0;
      for (const [id, n] of Object.entries(r.attackerSurvivors)) cap += n * (C.CARRY[C.unitStats(id)?.cls] || 0);
      cap = Math.floor(cap * (1 + (att.carry || 0)));
      const want = Object.fromEntries(RES.map((k) => [k, Math.floor(lootable(def.data, def.culture, defRes[k]) * C.LOOT_SHARE)]));
      const sum = RES.reduce((a, k) => a + want[k], 0), f = sum > cap ? cap / sum : 1;
      for (const k of RES) { const n = Math.floor(want[k] * f); if (n > 0) { loot[k] = n; defRes[k] -= n; } }
    }
    try { await write(def, withEmbassy(withState(def, D.left, defRes), def.culture, G.left)); } catch (err) { if (err.code === 'stale' && tries < 4) continue; throw err; }
    D.dead = merge(D.dead, G.dead); D.wounded = merge(D.wounded, G.wounded);
    await addKills(e.playerId, sumTroops(D.dead));      // the attacker killed the defender's fallen
    await addKills(castle.playerId, sumTroops(A.dead)); // the defender killed the attacker's fallen
    const report = {
      castleId: castle.key, castleName: castle.name, gone: false, win: r.win, ticks: r.ticks, log: r.log,
      attackerPower: r.attackerPower, defenderPower: r.defenderPower, wallBonus: r.wallBonus,
      attackerFormation: attLayout.formation, defenderFormation: defLayout.formation,
      sent: layoutArmy(attLayout), survivors: A.left, losses: A.dead, wounded: A.wounded,
      defenderLosses: D.dead, defenderWounded: D.wounded, defenderSent: r.defenderSent, defenderSurvivors: r.defenderSurvivors, loot,
      effects: r.effects, slots: r.slots, events: r.events,
    };
    const dm = await mail.deliver({
      playerId: castle.playerId, kind: 'report', fromName: attName,
      subject: `${r.win ? 'Raided' : 'Held'}: ${attName} attacked ${castle.name}`,
      data: { role: 'defender', source: 'castle', castleId: castle.key, castleName: castle.name, attacker: attName, defender: castle.playerId, at: Date.now(), report },
    }).catch(() => null);
    live.send(castle.playerId, { type: 'attacked', by: attName, win: !r.win, losses: D.dead, wounded: D.wounded, loot, mailId: dm?.id });
    return report;
  }
}
