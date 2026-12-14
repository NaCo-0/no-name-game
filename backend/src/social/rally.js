/**
 * Rallies: a member calls the alliance to attack ONE target (an NPC camp or another player's castle).
 *   1. host creates the rally and puts in their first troops; it launches by itself after `minutes` (or the host / an officer launches it early)
 *   2. other members "donate" troops while it is gathering (troops leave their save right away, so nobody can use them twice)
 *   3. at launch the army MARCHES from the host's castle to the target (travel time like NPC expeditions); when it arrives ALL troops fight
 *      as ONE army, arranged by the host's battle plan (any formation / slot mix, see setPlan) or automatically; winners split the loot by power
 *   4. the survivors walk home; once they are back every donor claims survivors + loot share (POST /rally/claim). Troops that capture a
 *      province tower do not come home: they STAY in the tower as its garrison (see conquest.js)
 * Everything runs inside world.serial so it never races with camp attacks.
 */
import { Op } from 'sequelize';
import { Rally, RallyJoin, AllianceMember, Alliance, TroopReturn } from './models.js';
import { Castle, NpcCamp, GameSave, Meta } from '../models.js';
import { httpError } from '../httpError.js';
import { troopFor } from '../troops.js';
import { fight, simulate, autoLayout, bestAutoLayout, normalizeLayout, fitLayout, layoutArmy, armyPower } from '../battle.js';
import * as C from '../battleConfig.js';
import * as NPC from '../npcConfig.js';
import * as live from '../live.js';
import * as mail from '../mail.js';
import { wallBonusOf, prepare } from '../economy.js';
import { bonuses, asDefender } from '../research.js';
import { buffsOf } from '../buffs.js';
import { shielded } from '../items.js';
import { lootable, capLoot } from '../loot.js';
import { embassyOf, merge, splitLosses, withEmbassy } from '../embassy.js';
import * as events from './events.js';
import * as elephant from './elephant.js';
import { hooks as allianceHooks, membershipOf, notify } from './alliance.js';
import { addKills } from './stats.js';
import { loadRow, troopsOf, resOf, withState, writeRow, staleCheck, retryStale, addTroops, addRes, RES } from './saves.js';

export const MAX_ACTIVE_PER_ALLIANCE = 3;
export const MAX_PROVINCE_RALLIES = 6;  // rallies on province towers (Province Conquest), counted apart as well
export const MAX_ELEPHANT_RALLIES = 6; // rallies on the War Elephant run side by side (they do not count in the 3 above)
export const DEFAULT_MINUTES = 10, MIN_MINUTES = 1, MAX_MINUTES = 60;
const FINISHED_KEEP_MS = 24 * 3600 * 1000;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const err = (status, code, msg, extra = {}) => httpError(status, msg, { code, ...extra });
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const defKey = (id) => `defense:${id}`;

/** Splits integer `total` by `weights` (largest remainder): the parts add up to exactly `total`. */
export function allocate(total, weights) {
  const w = weights.map((x) => Math.max(0, x)), s = w.reduce((a, b) => a + b, 0);
  if (!(total > 0) || !s) return weights.map(() => 0);
  const raw = w.map((x) => (total * x) / s), out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k][1]]++;
  return out;
}

/** Lost troops: the wounded share comes back (same rule as castle attacks in pvp.js). */
function applyLosses(have, losses) {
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

async function defenseLayout(playerId, army) {
  const m = await Meta.findByPk(defKey(playerId));
  let saved = null;
  try { saved = m?.value ? JSON.parse(m.value) : null; } catch { /* ignore */ }
  if (saved) { try { return normalizeLayout(saved, army); } catch { /* troops changed */ } }
  return autoLayout(army, saved?.formation);
}

const isProtected = (row) => shielded(row.data) || row.revision < C.PROTECT_REVISION || armyPower(troopsOf(row), {}) < C.PROTECT_POWER;

export function createRally(world, { conquest } = {}) {
  const serial = world.serial;

  // ---- json ---------------------------------------------------------------------------
  async function targetInfo(r) {
    if (r.targetType === 'elephant') return { exists: true };
    if (r.targetType === 'province') { try { const i = await conquest.checkTarget(Number(String(r.targetKey).split(':')[1]), r.allianceId); return { exists: true, power: i.power }; } catch { return { exists: false }; } }
    if (r.targetType === 'camp') {
      const c = await NpcCamp.findOne({ where: { key: r.targetKey } });
      return c ? { exists: true, level: c.level, power: Math.round(armyPower(c.army, {})), tileX: c.tileX, tileY: c.tileY } : { exists: false };
    }
    const c = await Castle.findOne({ where: { key: r.targetKey } });
    return c ? { exists: true, tileX: c.tileX, tileY: c.tileY } : { exists: false };
  }

  async function rallyJson(r, meId, now = Date.now()) {
    const all = await RallyJoin.findAll({ where: { rallyId: r.id }, order: [['id', 'ASC']] });
    const mineJoin = all.find((j) => j.playerId === meId);
    const joins = r.status === 'gathering' ? all.filter((j) => !j.result) : all; // a member who left keeps a refund row, but is not part of the army
    const total = {};
    for (const j of joins) for (const [id, n] of Object.entries(j.troops)) total[id] = (total[id] || 0) + n;
    const march = r.report && r.report.march ? r.report.march : null, plan = r.report && r.report.plan ? r.report.plan : null;
    const finished = r.status === 'done' || r.status === 'cancelled';
    return {
      id: r.id, allianceId: r.allianceId, hostId: r.hostId, hostName: r.hostName,
      target: { type: r.targetType, id: r.targetKey, name: r.targetName, ...(r.status === 'gathering' ? await targetInfo(r) : {}) },
      status: r.status, launchAt: r.launchAt, msLeft: Math.max(0, r.launchAt - now),
      troops: sum(total), power: Math.round(armyPower(total, {})), donors: joins.length,
      members: joins.map((j) => ({ id: j.playerId, username: j.username, troops: sum(j.troops), power: Math.round(armyPower(j.troops, {})) })),
      mine: mineJoin && !(r.status === 'gathering' && mineJoin.result) ? { troops: mineJoin.troops, count: sum(mineJoin.troops), result: mineJoin.result || null } : null,
      march: march ? { ...march, msLeft: Math.max(0, march.arriveAt - now), msHome: Math.max(0, march.returnAt - now) } : null,
      plan: plan ? { formation: plan.layout.formation, by: plan.by, layout: plan.layout } : null,
      army: total,
      report: finished ? (r.report || null) : null,
    };
  }

  /** Where is the target? (the army walks there) */
  async function tileOfTarget(r) {
    if (r.targetType === 'camp') { const c = await NpcCamp.findOne({ where: { key: r.targetKey } }); return c ? { tileX: c.tileX, tileY: c.tileY } : null; }
    if (r.targetType === 'castle') { const c = await Castle.findOne({ where: { key: r.targetKey } }); return c ? { tileX: c.tileX, tileY: c.tileY } : null; }
    if (r.targetType === 'province') return conquest?.tileOf ? conquest.tileOf(Number(String(r.targetKey).split(':')[1])) : null;
    return null;
  }

  // ---- troop bookkeeping --------------------------------------------------------------
  function parseTroops(raw, row) {
    if (!isObj(raw)) throw err(400, 'bad_troops', 'troops: choose the troops to send');
    const have = troopsOf(row), sent = {};
    let total = 0;
    for (const [id, n] of Object.entries(raw)) {
      if (!Number.isInteger(n) || n < 0 || n > 1e6) throw err(400, 'bad_troops', 'troops: counts must be whole numbers');
      if (n === 0) continue;
      if (!troopFor(id, row.culture)) throw err(400, 'bad_troops', `troops: unknown troop "${String(id).slice(0, 40)}"`);
      if ((have[id] || 0) < n) throw err(400, 'not_enough', `you do not have ${n} x ${id}`);
      sent[id] = n; total += n;
    }
    if (!total) throw err(400, 'no_troops', 'troops: send at least one soldier');
    return { sent, have };
  }

  async function takeFromSave(row, sent, have) {
    const left = { ...have };
    for (const [id, n] of Object.entries(sent)) { left[id] -= n; if (left[id] <= 0) delete left[id]; }
    const version = await writeRow(row, withState(row, left));
    return { version, troops: left };
  }

  async function giveToSave(row, troops, loot) {
    const t = addTroops(troopsOf(row), troops);
    const r = addRes(resOf(row), loot);
    const version = await writeRow(row, withState(row, t, r));
    return { version, troops: t, resources: r };
  }

  async function mustBeMember(player) {
    const m = await membershipOf(player.id);
    if (!m) throw err(409, 'no_alliance', 'you are not in an alliance');
    return m;
  }
  async function gatheringRally(m, rallyId, now) {
    const r = await Rally.findByPk(Number(rallyId));
    if (!r || r.allianceId !== m.allianceId) throw err(404, 'no_rally', 'this rally does not exist');
    if (r.status !== 'gathering') throw err(409, 'rally_over', 'this rally is over');
    if (now >= r.launchAt) throw err(409, 'rally_closing', 'this rally is about to launch');
    return r;
  }
  const ping = (allianceId, extra) => notify(allianceId, { type: 'rally', ...extra });

  // ---- create / join / leave / cancel -------------------------------------------------
  /** body: { targetType: 'camp'|'castle', targetId, troops, minutes?, baseVersion } */
  const create = (player, body = {}) => serial(async () => {
    const m = await mustBeMember(player);
    const row = await loadRow(player.id);
    staleCheck(row, body.baseVersion, 'start the rally');
    const now = Date.now();
    const type = body.targetType === 'castle' ? 'castle' : body.targetType === 'camp' ? 'camp' : body.targetType === 'elephant' ? 'elephant' : body.targetType === 'province' ? 'province' : null;
    if (!type) throw err(400, 'bad_target', 'targetType must be camp, castle, province or elephant');
    let key = String(body.targetId || '');

    const open = await Rally.findAll({ where: { allianceId: m.allianceId, status: 'gathering' } });
    const openMain = open.filter((r) => r.targetType !== 'elephant' && r.targetType !== 'province'), openEle = open.filter((r) => r.targetType === 'elephant'), openProv = open.filter((r) => r.targetType === 'province');
    if (type === 'elephant' ? openEle.length >= MAX_ELEPHANT_RALLIES : type === 'province' ? openProv.length >= MAX_PROVINCE_RALLIES : openMain.length >= MAX_ACTIVE_PER_ALLIANCE) throw err(409, 'too_many', `your alliance can have at most ${type === 'elephant' ? MAX_ELEPHANT_RALLIES : type === 'province' ? MAX_PROVINCE_RALLIES : MAX_ACTIVE_PER_ALLIANCE} rallies like this at the same time`);
    if (open.some((r) => r.hostId === player.id)) throw err(409, 'already_hosting', 'you already have a rally: launch or cancel it first');
    if (type === 'province') key = `province:${Math.floor(Number(body.targetId))}`;
    if (type !== 'elephant' && open.some((r) => r.targetKey === key)) throw err(409, 'same_target', 'your alliance is already gathering for this target');

    let targetName, lastLaunch = Infinity;
    if (type === 'elephant') {
      const hunt = await elephant.activeHunt(m.allianceId, now);
      if (!hunt) throw err(409, 'no_hunt', 'the War Elephant is not here: your leader or an officer has to start the hunt first');
      key = `elephant:${hunt.id}`; targetName = 'War Elephant'; lastLaunch = hunt.endsAt - 1500; // it must launch before the hunt ends
    } else if (type === 'province') {
      if (!conquest) throw err(400, 'bad_target', 'provinces are not available');
      const info = await conquest.checkTarget(Math.floor(Number(body.targetId)), m.allianceId);
      targetName = `${info.name} tower`; lastLaunch = now + info.closesInMs - 1500; // it must launch before the province closes
    } else if (type === 'camp') {
      const camp = await NpcCamp.findOne({ where: { key } });
      if (!camp) throw err(404, 'no_camp', 'this camp does not exist (any more)');
      targetName = `${NPC.CAMP_TYPES[camp.type]?.name || 'Camp'} (Lv ${camp.level})`;
    } else {
      const castle = await Castle.findOne({ where: { key } });
      if (!castle) throw err(404, 'no_castle', 'this castle does not exist');
      if (castle.isNpc) throw err(400, 'npc_castle', 'npc castles cannot be attacked yet');
      if (castle.playerId === player.id) throw err(400, 'own_castle', 'you cannot attack your own castle');
      if (await AllianceMember.findOne({ where: { allianceId: m.allianceId, playerId: castle.playerId } })) throw err(400, 'ally_castle', 'this castle belongs to your alliance');
      const def = await GameSave.findOne({ where: { playerId: castle.playerId } });
      if (!def || isProtected(def)) throw err(409, 'protected', 'this player is under beginner protection');
      targetName = castle.name;
    }

    if (type !== 'elephant' && world.route) { // no road (walled in by mountains)? say so before anything is spent
      const hostCastle = await Castle.findOne({ where: { playerId: player.id } }), to = await tileOfTarget({ targetType: type, targetKey: key });
      if (hostCastle && to && world.route(hostCastle, to) === null) throw err(409, 'no_road', 'No road leads there: the mountains block the way');
    }
    const { sent, have } = parseTroops(body.troops, row);
    const minutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.floor(Number(body.minutes)) || DEFAULT_MINUTES));
    const save = await takeFromSave(row, sent, have);
    const r = await Rally.create({ allianceId: m.allianceId, hostId: player.id, hostName: player.username, targetType: type, targetKey: key, targetName, status: 'gathering', launchAt: Math.min(now + minutes * 60000, lastLaunch) });
    await RallyJoin.create({ rallyId: r.id, playerId: player.id, username: player.username, troops: sent });
    ping(m.allianceId, { phase: 'new', rallyId: r.id, by: player.username, target: targetName }, player.id);
    return { rally: await rallyJson(r, player.id, now), save: { version: save.version, troops: save.troops } };
  });

  /** body: { rallyId, troops, baseVersion } : adds to what you already put in. */
  const join = (player, body = {}) => serial(async () => {
    const m = await mustBeMember(player);
    const now = Date.now();
    const r = await gatheringRally(m, body.rallyId, now);
    const row = await loadRow(player.id);
    staleCheck(row, body.baseVersion, 'join the rally');
    const { sent, have } = parseTroops(body.troops, row);
    const mineJoin = await RallyJoin.findOne({ where: { rallyId: r.id, playerId: player.id } });
    if (mineJoin?.result && !mineJoin.claimed) throw err(409, 'claim_first', 'claim the troops you got back from your last alliance first');
    const save = await takeFromSave(row, sent, have);
    if (mineJoin?.result) {
      if (!mineJoin.claimed) throw err(409, 'claim_first', 'claim the troops you got back from your last alliance first');
      await mineJoin.update({ troops: sent, result: null, claimed: false });
    } else if (mineJoin) await mineJoin.update({ troops: addTroops(mineJoin.troops, sent) });
    else await RallyJoin.create({ rallyId: r.id, playerId: player.id, username: player.username, troops: sent });
    ping(m.allianceId, { phase: 'update', rallyId: r.id }, player.id);
    return { rally: await rallyJson(r, player.id, now), save: { version: save.version, troops: save.troops } };
  });

  /** A donor takes their troops back before launch (the host cannot: cancel instead). body: { rallyId, baseVersion } */
  const leave = (player, body = {}) => serial(async () => {
    const m = await mustBeMember(player);
    const now = Date.now();
    const r = await gatheringRally(m, body.rallyId, now);
    if (r.hostId === player.id) throw err(409, 'host_cannot_leave', 'you started this rally: cancel it instead');
    const j = await RallyJoin.findOne({ where: { rallyId: r.id, playerId: player.id } });
    if (!j || j.result) throw err(404, 'not_in_rally', 'you did not put troops into this rally');
    const row = await loadRow(player.id);
    staleCheck(row, body.baseVersion, 'leave the rally');
    const save = await giveToSave(row, j.troops, {});
    await j.destroy();
    ping(m.allianceId, { phase: 'update', rallyId: r.id }, player.id);
    return { rally: await rallyJson(r, player.id, now), save: { version: save.version, troops: save.troops } };
  });

  async function refundAll(r, reason) {
    const joins = (await RallyJoin.findAll({ where: { rallyId: r.id } })).filter((j) => !j.result);
    const returnAt = r.status === 'marching' && r.report && r.report.march ? r.report.march.returnAt : undefined; // an army that was already walking turns around and comes home
    for (const j of joins) await j.update({ result: { win: false, refund: true, reason, targetName: r.targetName, targetType: r.targetType, sent: j.troops, dead: {}, returned: j.troops, loot: {}, rallyId: r.id, ...(returnAt ? { returnAt } : {}) } });
    await r.update({ status: 'cancelled', report: { cancelled: true, reason } });
    for (const j of joins) live.send(j.playerId, { type: 'rally', phase: 'done', rallyId: r.id, win: false, cancelled: true });
  }

  /** Host or an officer cancels: everybody gets their troops back (claim them). body: { rallyId } */
  const cancel = (player, body = {}) => serial(async () => {
    const m = await mustBeMember(player);
    const r = await Rally.findByPk(Number(body.rallyId));
    if (!r || r.allianceId !== m.allianceId) throw err(404, 'no_rally', 'this rally does not exist');
    if (r.status !== 'gathering') throw err(409, 'rally_over', 'this rally is over');
    if (r.hostId !== player.id && m.role === 'member') throw err(403, 'not_allowed', 'only the host, an officer or the leader can cancel');
    await refundAll(r, 'cancelled');
    return { rally: await rallyJson(r, player.id) };
  });

  // ---- the battle -----------------------------------------------------------------------
  async function runBattle(r, joins, plan) {
    const combined = {};
    for (const j of joins) for (const [id, n] of Object.entries(j.troops)) combined[id] = (combined[id] || 0) + n;

    let win = false, loot = {}, dead = {}, report = {}, defenderId = null, defenderNote = null;
    const att = await buffsOf(r.hostId); // the host leads the army: the host's research counts
    if (r.targetType === 'elephant') {
      const hit = await elephant.applyRally(Number(String(r.targetKey).split(':')[1]), joins);
      if (!hit) return { refund: 'over' }; // the hunt ended before the rally launched: troops come home
      return { win: true, loot: {}, dead: {}, report: { elephant: hit.summary }, combined, defenderId: null, defenderNote: null, elephantDamage: hit.dmg };
    }
    if (r.targetType === 'province') {
      const provinceId = Number(String(r.targetKey).split(':')[1]);
      const out = await conquest.battle(provinceId, r.allianceId, combined, Date.now(), { attLayout: plan ? fitLayout(plan.layout, combined) : null, hostName: r.hostName, att });
      if (!out) return { refund: 'over' }; // closed (or your alliance already holds it): troops come home
      return { win: out.win, loot: {}, dead: out.dead, report: out.report, combined, defenderId: null, defenderNote: null, station: out.win ? provinceId : null };
    }
    if (r.targetType === 'camp') {
      const camp = await NpcCamp.findOne({ where: { key: r.targetKey } });
      if (!camp) return { refund: 'gone' };
      const campForm = NPC.CAMP_TYPES[camp.type]?.formation;
      const res = plan ? simulate(fitLayout(plan.layout, combined), bestAutoLayout(camp.army, campForm || 'wedge'), { att }) : fight(combined, camp.army, { defenderFormation: campForm, att });
      win = res.win; dead = res.attackerLosses; loot = win ? capLoot(camp.loot, res.attackerSurvivors, att.carry || 0) : {};
      report = {
        ticks: res.ticks, log: res.log, events: res.events, attackerPower: res.attackerPower, defenderPower: res.defenderPower,
        attackerFormation: res.attackerFormation, defenderFormation: res.defenderFormation, effects: res.effects, slots: res.slots,
        defenderLosses: res.defenderLosses, defenderSent: res.defenderSent, campType: camp.type, campLevel: camp.level, camp: { level: camp.level, type: camp.type },
      };
      if (win) await world.removeCamp(camp);
      if (win) for (const j of joins) await events.record(j.playerId, 'camp_win', { level: camp.level });
    } else {
      const castle = await Castle.findOne({ where: { key: r.targetKey } });
      if (!castle || castle.isNpc) return { refund: 'gone' };
      if (await AllianceMember.findOne({ where: { allianceId: r.allianceId, playerId: castle.playerId } })) return { refund: 'ally' };
      defenderId = castle.playerId;
      const attLayout = plan ? fitLayout(plan.layout, combined) : autoLayout(combined);
      const out = await retryStale(async () => {
        const def = await loadRow(defenderId);
        if (isProtected(def)) return { refund: 'protected' };
        def.data = prepare(def.data, def.culture, Date.now());
        const defHave = troopsOf(def), defRes = resOf(def);
        const guests = embassyOf(def.data, def.culture).troops, all = merge(defHave, guests);
        const defLayout = await defenseLayout(defenderId, all);
        const res = simulate(attLayout, defLayout, { wall: wallBonusOf(def.data, def.culture), att, def: asDefender(bonuses(def.data, def.culture)) });
        const A = applyLosses(combined, res.attackerLosses), split = splitLosses(defHave, guests, res.defenderLosses);
        const D = applyLosses(defHave, split.mine), G = applyLosses(guests, split.theirs);
        const got = {};
        if (res.win) {
          let cap = 0;
          for (const [id, n] of Object.entries(res.attackerSurvivors)) cap += n * (C.CARRY[C.unitStats(id)?.cls] || 0);
          cap = Math.floor(cap * (1 + (att.carry || 0)));
          const want = Object.fromEntries(RES.map((k) => [k, Math.floor(lootable(def.data, def.culture, defRes[k]) * C.LOOT_SHARE)]));
          const total = RES.reduce((a, k) => a + want[k], 0);
          const f = total > cap ? cap / total : 1;
          for (const k of RES) { const n = Math.floor(want[k] * f); if (n > 0) { got[k] = n; defRes[k] -= n; } }
        }
        await writeRow(def, withEmbassy(withState(def, D.left, defRes), def.culture, G.left));
        D.dead = merge(D.dead, G.dead); D.wounded = merge(D.wounded, G.wounded);
        return { res, A, D, got, defLayout };
      });
      if (out.refund) return out;
      win = out.res.win; loot = out.got; dead = out.A.dead;
      report = {
        ticks: out.res.ticks, log: out.res.log, attackerPower: out.res.attackerPower, defenderPower: out.res.defenderPower, wallBonus: out.res.wallBonus,
        attackerFormation: attLayout.formation, defenderFormation: out.defLayout.formation, wounded: out.A.wounded,
        defenderLosses: out.D.dead, defenderWounded: out.D.wounded, sent: layoutArmy(attLayout),
        events: out.res.events, effects: out.res.effects, slots: out.res.slots, defenderSent: out.res.defenderSent, defenderSurvivors: out.res.defenderSurvivors,
      };
      defenderNote = { type: 'attacked', by: `${r.hostName} (rally)`, win: !out.res.win, losses: out.D.dead, wounded: out.D.wounded, loot };
    }
    return { win, loot, dead, report, combined, defenderId, defenderNote };
  }

  /** The army has arrived: the fight. */
  async function resolve(r) {
    if (r.status !== 'gathering' && r.status !== 'marching') return;
    const joins = (await RallyJoin.findAll({ where: { rallyId: r.id }, order: [['id', 'ASC']] })).filter((j) => !j.result);
    if (!joins.length) return refundAll(r, 'empty');
    const march = r.report && r.report.march ? r.report.march : null, plan = r.report && r.report.plan ? r.report.plan : null;
    let out;
    try { out = await runBattle(r, joins, plan); } catch (e) { console.error('[rally] battle failed, refunding:', e.message); return refundAll(r, 'error'); }
    if (out.refund) return refundAll(r, out.refund);

    const power = joins.map((j) => armyPower(j.troops, {}));
    const lootBy = {}; for (const k of RES) lootBy[k] = allocate(out.loot[k] || 0, power);
    const deadBy = joins.map(() => ({}));
    for (const [id, n] of Object.entries(out.dead)) {
      const parts = allocate(n, joins.map((j) => j.troops[id] || 0));
      parts.forEach((p, i) => { if (p > 0) deadBy[i][id] = p; });
    }
    const totalPower = power.reduce((a, b) => a + b, 0) || 1;
    for (let i = 0; i < joins.length; i++) {
      const j = joins[i];
      let returned = { ...j.troops };
      for (const [id, n] of Object.entries(deadBy[i])) { returned[id] = (returned[id] || 0) - n; if (returned[id] <= 0) delete returned[id]; }
      let stationed = null;
      if (out.station != null && sum(returned) > 0) { // the winners of a tower stay in it: they are its garrison now
        stationed = returned; returned = {};
        await conquest.station(out.station, r.allianceId, j.playerId, j.username, stationed);
      }
      const myLoot = {}; for (const k of RES) if (lootBy[k][i] > 0) myLoot[k] = lootBy[k][i];
      await j.update({ result: { rallyId: r.id, win: out.win, targetName: r.targetName, targetType: r.targetType, sent: j.troops, dead: deadBy[i], returned, ...(stationed ? { stationed } : {}), ...(march && !stationed ? { returnAt: march.returnAt } : {}), loot: myLoot, share: Math.round((power[i] / totalPower) * 100), ...(out.elephantDamage ? { damage: out.elephantDamage[i], elephant: out.report.elephant } : {}), ...(out.report && out.report.province ? { province: out.report.province } : {}) } });
    }
    // kills: what the enemy lost is shared out between the donors by the power they brought; a castle's owner killed the rally's dead
    const killed = sum(out.report && out.report.defenderLosses);
    if (killed > 0) { const parts = allocate(killed, power); for (let i = 0; i < joins.length; i++) await addKills(joins[i].playerId, parts[i]); }
    if (out.defenderId) await addKills(out.defenderId, sum(out.dead));
    await r.update({ status: 'done', report: { win: out.win, participants: joins.length, loot: out.loot, dead: out.dead, ...out.report, ...(march ? { march } : {}) } });
    for (const j of joins) live.send(j.playerId, { type: 'rally', phase: 'done', rallyId: r.id, win: out.win });
    await mailReports(r, joins, out, { deadBy, lootBy, power, totalPower });
    if (out.defenderId && out.defenderNote) live.send(out.defenderId, out.defenderNote);
  }

  /** Every donor gets the fight in their battle reports (letters); the defender of a castle gets it too. Never blocks the rally. */
  async function mailReports(r, joins, out, { deadBy, lootBy, power, totalPower }) {
    const at = Date.now();
    const tag = r.targetType === 'camp' ? 'camp' : r.targetType === 'elephant' ? 'elephant' : r.targetType === 'province' ? 'province' : 'castle';
    try {
      if (tag === 'elephant') {
        for (let i = 0; i < joins.length; i++) {
          const j = joins[i], res = j.result || {};
          const mine = { win: true, loot: {}, losses: {}, sent: j.troops, survivors: res.returned || {}, elephant: { ...out.report.elephant, damage: res.damage, share: res.share }, rally: { host: r.hostName, participants: joins.length, share: res.share } };
          await mail.deliver({ playerId: j.playerId, kind: 'report', read: true, subject: `War Elephant: ${Math.round(res.damage || 0).toLocaleString('en-US')} damage`, data: { role: 'attacker', source: 'rally', target: 'elephant', castleName: 'War Elephant', host: r.hostName, at, report: mine } }).catch(() => {});
        }
        return;
      }
      for (let i = 0; i < joins.length; i++) {
        const j = joins[i], res = j.result || {};
        const mine = { ...out.report, wounded: undefined, win: out.win, loot: res.loot || {}, sent: j.troops, losses: deadBy[i], survivors: res.returned || {}, rally: { host: r.hostName, participants: joins.length, share: res.share } };
        await mail.deliver({
          playerId: j.playerId, kind: 'report', read: true,
          subject: `Rally ${out.win ? 'victory' : 'defeat'}: ${r.targetName}`,
          data: { role: 'attacker', source: 'rally', target: tag, castleName: r.targetName, host: r.hostName, at, report: mine },
        }).catch(() => {});
      }
      if (out.defenderId) {
        await mail.deliver({
          playerId: out.defenderId, kind: 'report', fromName: r.hostName,
          subject: `${out.win ? 'Raided' : 'Held'}: ${r.hostName}'s alliance rally attacked ${r.targetName}`,
          data: { role: 'defender', source: 'rally', target: 'castle', castleName: r.targetName, attacker: r.hostName, at, report: { ...out.report, win: out.win, loot: out.loot, losses: out.dead, rally: { host: r.hostName, participants: joins.length } } },
        }).catch(() => {});
      }
    } catch (e) { console.error('[rally] report mail failed', e.message); }
  }

  /** Host / officer / leader launches before the timer ends. body: { rallyId } */
  const launch = (player, body = {}) => serial(async () => {
    const m = await mustBeMember(player);
    const r = await Rally.findByPk(Number(body.rallyId));
    if (!r || r.allianceId !== m.allianceId) throw err(404, 'no_rally', 'this rally does not exist');
    if (r.status !== 'gathering') throw err(409, 'rally_over', 'this rally is over');
    if (r.hostId !== player.id && m.role === 'member') throw err(403, 'not_allowed', 'only the host, an officer or the leader can launch it');
    await startMarch(r);
    await r.reload();
    return { rally: await rallyJson(r, player.id) };
  });

  /** Launch: the army leaves the host's castle and walks to the target (the elephant hunt happens on the spot, no walking). */
  async function startMarch(r, now = Date.now()) {
    if (r.status !== 'gathering') return;
    if (r.targetType === 'elephant') return resolve(r);
    const host = await Castle.findOne({ where: { playerId: r.hostId } }), to = await tileOfTarget(r);
    if (!host || !to) return refundAll(r, 'gone'); // the target vanished while the rally was gathering
    if (world.route && world.route(host, to) === null) return refundAll(r, 'no_road'); // walled in by mountains: everybody gets their troops back
    // the whole army walks at the speed of everybody's troops together (weighted average, each donor with their own research)
    const donors = await RallyJoin.findAll({ where: { rallyId: r.id } });
    const speed = C.armySpeed(await Promise.all(donors.filter((j) => !j.result).map(async (j) => [j.troops, await buffsOf(j.playerId)])));
    const oneWay = world.marchMs(host, to, speed);
    const march = { from: { tileX: host.tileX, tileY: host.tileY }, to, startAt: now, arriveAt: now + oneWay, returnAt: now + 2 * oneWay };
    await r.update({ status: 'marching', report: { ...(r.report || {}), march } });
    const joins = await RallyJoin.findAll({ where: { rallyId: r.id } });
    for (const j of joins) live.send(j.playerId, { type: 'rally', phase: 'march', rallyId: r.id, arriveAt: march.arriveAt });
    ping(r.allianceId, { phase: 'update', rallyId: r.id });
  }

  const homeSeen = new Set();
  let lastHome = 0;
  /** Ticker (every second, from world.startTicker): launches rallies whose time is up, fights the ones whose army arrived, tells donors when troops are home. */
  const tick = (now = Date.now()) => serial(async () => {
    const due = await Rally.findAll({ where: { status: 'gathering', launchAt: { [Op.lte]: now } }, order: [['launchAt', 'ASC']] });
    for (const r of due) { try { await startMarch(r, now); } catch (e) { console.error('[rally] launch failed', e.message); } }
    const walking = (await Rally.findAll({ where: { status: 'marching' }, order: [['id', 'ASC']] })).filter((r) => r.report && r.report.march && r.report.march.arriveAt <= now);
    for (const r of walking) { try { await resolve(r); } catch (e) { console.error('[rally] resolve failed', e.message); } }
    if (now - lastHome >= 5000) {
      lastHome = now;
      for (const j of await RallyJoin.findAll({ where: { claimed: false, result: { [Op.ne]: null } } })) {
        const at = j.result && j.result.returnAt;
        if (at && at <= now && !homeSeen.has('r' + j.id)) { homeSeen.add('r' + j.id); live.send(j.playerId, { type: 'rally', phase: 'home', rallyId: j.rallyId }); }
      }
      for (const t of await TroopReturn.findAll({ where: { claimed: false, returnAt: { [Op.lte]: now } } })) {
        if (!homeSeen.has('t' + t.id)) { homeSeen.add('t' + t.id); live.send(t.playerId, { type: 'rally', phase: 'home', tower: true }); }
      }
    }
  });

  /** The host's battle plan: any formation and slot mix, built from the troops that are in the rally right now (it is fitted to whoever is there at launch).
   *  body: { rallyId, layout }  (layout: null removes the plan) */
  const setPlan = (player, body = {}) => serial(async () => {
    const m = await mustBeMember(player);
    const now = Date.now();
    const r = await gatheringRally(m, body.rallyId, now);
    if (r.hostId !== player.id && m.role === 'member') throw err(403, 'not_allowed', 'only the host, an officer or the leader can set the battle plan');
    if (r.targetType === 'elephant') throw err(400, 'no_plan', 'the War Elephant is hit by every donor on their own: there is no battle plan');
    const rest = { ...(r.report || {}) };
    if (body.layout == null) delete rest.plan;
    else {
      const layout = normalizeLayout(body.layout); // shape, two types per slot, formation caps
      rest.plan = { layout, by: player.username, at: now };
    }
    await r.update({ report: Object.keys(rest).length ? rest : null });
    ping(m.allianceId, { phase: 'update', rallyId: r.id }, player.id);
    return { rally: await rallyJson(r, player.id, now) };
  });

  // ---- results ----------------------------------------------------------------------------
  /** POST /rally/claim { baseVersion } : survivors + loot of every finished rally you were in. */
  const claim = (player, body = {}) => serial(async () => {
    const now = Date.now();
    const joins = await RallyJoin.findAll({ where: { playerId: player.id, claimed: false } });
    const done = joins.filter((j) => j.result && (!j.result.returnAt || j.result.returnAt <= now)); // armies still walking home are not here yet
    const walkers = (await TroopReturn.findAll({ where: { playerId: player.id, claimed: false } })).filter((t) => t.returnAt <= now);
    const row = await loadRow(player.id);
    if (!done.length && !walkers.length) return { reports: [], returns: 0, save: { version: row.revision, troops: troopsOf(row), resources: resOf(row) } };
    staleCheck(row, body.baseVersion, 'claim');
    let troops = {}, loot = {};
    for (const j of done) { troops = addTroops(troops, j.result.returned); loot = addRes(loot, j.result.loot); }
    for (const t of walkers) troops = addTroops(troops, t.troops);
    const save = await giveToSave(row, troops, loot);
    for (const j of done) await j.update({ claimed: true });
    for (const t of walkers) await t.update({ claimed: true });
    const reports = done.map((j) => ({ id: j.rallyId, ...j.result }));
    return { reports, returns: walkers.length, save: { version: save.version, troops: save.troops, resources: save.resources } };
  });

  /** GET /alliance/rallies */
  async function list(player) {
    const m = await mustBeMember(player);
    const now = Date.now();
    const rows = await Rally.findAll({ where: { allianceId: m.allianceId, [Op.or]: [{ status: 'gathering' }, { status: 'marching' }, { updatedAt: { [Op.gte]: new Date(now - FINISHED_KEEP_MS) } }] }, order: [['id', 'DESC']], limit: 12 });
    const open = await RallyJoin.findAll({ where: { playerId: player.id, claimed: false, result: { [Op.ne]: null } } });
    const pending = open.filter((j) => !j.result.returnAt || j.result.returnAt <= now).length;
    const all = await Promise.all(rows.map((r) => rallyJson(r, player.id, now)));
    return { now, rallies: all.filter((r) => r.status === 'gathering'), marching: all.filter((r) => r.status === 'marching'), recent: all.filter((r) => r.status !== 'gathering' && r.status !== 'marching').slice(0, 5), pending, maxActive: MAX_ACTIVE_PER_ALLIANCE };
  }

  /** GET /alliance/targets : camps + castles of OTHER alliances, nearest first. */
  async function targets(player) {
    const m = await mustBeMember(player);
    const mine = await Castle.findOne({ where: { playerId: player.id } });
    const from = mine || { tileX: 0, tileY: 0 };
    const dist = (c) => Math.round(Math.hypot(c.tileX - from.tileX, c.tileY - from.tileY));
    const camps = (await NpcCamp.findAll()).map((c) => ({ id: c.key, name: NPC.CAMP_TYPES[c.type]?.name || 'Camp', level: c.level, power: Math.round(armyPower(c.army, {})), loot: c.loot, distance: dist(c) }));
    const allies = new Set((await AllianceMember.findAll({ where: { allianceId: m.allianceId }, attributes: ['playerId'] })).map((x) => x.playerId));
    const castles = (await Castle.findAll({ where: { isNpc: false } })).filter((c) => !allies.has(c.playerId));
    const saves = new Map((await GameSave.findAll({ where: { playerId: castles.map((c) => c.playerId) } })).map((s) => [s.playerId, s]));
    const alliances = new Map();
    for (const am of await AllianceMember.findAll({ where: { playerId: castles.map((c) => c.playerId) } })) alliances.set(am.playerId, am.allianceId);
    const tags = new Map((await Alliance.findAll({ where: { id: [...new Set(alliances.values())] } })).map((a) => [a.id, a.tag]));
    return {
      camps: camps.sort((a, b) => a.distance - b.distance).slice(0, 30),
      castles: castles.map((c) => ({ id: c.key, name: c.name, civId: c.civId, tag: tags.get(alliances.get(c.playerId)) || null, distance: dist(c), protected: !saves.get(c.playerId) || isProtected(saves.get(c.playerId)) }))
        .sort((a, b) => a.distance - b.distance).slice(0, 40),
    };
  }

  // ---- alliance hooks: troops must never be lost when somebody leaves / the alliance ends ----
  allianceHooks.onMemberGone = (playerId, allianceId) => serial(async () => {
    const open = await Rally.findAll({ where: { allianceId, status: 'gathering' } });
    for (const r of open) {
      if (r.hostId === playerId) { await refundAll(r, 'host_left'); continue; }
      const j = await RallyJoin.findOne({ where: { rallyId: r.id, playerId } });
      if (j) await j.update({ result: { win: false, refund: true, reason: 'left_alliance', targetName: r.targetName, targetType: r.targetType, sent: j.troops, dead: {}, returned: j.troops, loot: {}, rallyId: r.id } });
    }
    if (conquest && conquest.releasePlayer) await conquest.releasePlayer(playerId); // troops stationed in a tower walk home
  });
  allianceHooks.onDisband = (allianceId) => serial(async () => {
    for (const r of await Rally.findAll({ where: { allianceId, status: 'gathering' } })) await refundAll(r, 'disbanded');
    if (conquest && conquest.releaseAlliance) await conquest.releaseAlliance(allianceId);
  });

  return { create, join, leave, cancel, launch, tick, claim, list, targets, setPlan };
}
