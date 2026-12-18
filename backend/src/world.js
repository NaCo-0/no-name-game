import { writeRow as writeData, staleCheck } from './social/saves.js';
import { invalidate as invalidateRankings } from './social/rankings.js';
/**
 * Donya-ye bazi (server-authoritative baraye chizayi ke client nabayad tasmim begire):
 *   - ghale-haye bazikon-ha + ghale-haye NPC rooye naghshe-ye baked (public/map.json)
 *   - ordogah-haye NPC (spawn, respawn)
 *   - hamle-ha (expedition): ferestadan, jang, bargasht, gereftan-e ghanimat
 * Hame-chiz dar yek saf (serial) anjam mishe ta dota bazikon yek jaye ghale ya yek ordogah ro nagiran.
 */
import { campDrop, giveItems } from './items.js';
import { capLoot } from './loot.js';
import { buffsOf } from './buffs.js';
import { Op } from 'sequelize';
import { Castle, NpcCamp, Expedition, GameSave, Meta, Player, Territory, sequelize } from './models.js';
import { CIV_TO_CULTURE, CULTURE_TO_CIV, CIV_IDS } from './constants.js';
import { httpError } from './httpError.js';
import { troopFor } from './troops.js';
import { fight, armyPower } from './battle.js';
import { rollLevel, makeCampArmy, makeCampLoot, newCampKey } from './camps.js';
import * as NPC from './npcConfig.js';
import * as live from './live.js';
import * as mail from './mail.js';
import { protectedCastleIds } from './protection.js';
import { prepare, marchCapacity } from './economy.js';
import { bonuses } from './research.js';
import { armySpeed, DEFAULT_SPEED } from './battleConfig.js';
import * as events from './social/events.js';
import { PlayerSkin } from './social/models.js';
import { addKills, sumTroops } from './social/stats.js';

export function createWorld({ spawner, npc = {} }) {
  const N = {
    campsPerType: NPC.CAMPS_PER_TYPE, respawnMs: NPC.RESPAWN_MS, marchMsPerTile: NPC.MARCH_MS_PER_TILE,
    marchMinMs: NPC.MARCH_MIN_MS, maxActive: NPC.MAX_ACTIVE_EXPEDITIONS, ...npc,
  };
  const rules = { marchMsPerTile: N.marchMsPerTile, normalMsPerTile: NPC.MARCH_MS_PER_TILE, marchMinMs: N.marchMinMs, maxActive: N.maxActive, unitPower: NPC.UNIT_POWER };

  // ---- roads: armies walk AROUND the mountains (runtime/MarchPath.js through the map spawner) -------------------------------------
  /** { pts, len } | null (no road leads there) | undefined (no baked map / no router: callers fall back to the straight line) */
  const roadOf = (a, b) => { try { return spawner && spawner.route ? spawner.route(a, b) : undefined; } catch { return undefined; } };
  const walkTiles = (a, b) => { const r = roadOf(a, b); return r ? r.len : Math.hypot(a.tileX - b.tileX, a.tileY - b.tileY); };
  /**
   * One-way march time in ms. `speed` = the army's speed in TILES PER SECOND (battleConfig.armySpeed: the weighted average of its troops).
   * N.marchMsPerTile only scales time (400 = normal; tests use 0 to make marches instant).
   */
  const marchMs = (a, b, speed = DEFAULT_SPEED) => Math.max(N.marchMinMs, Math.round((walkTiles(a, b) / (speed > 0 ? speed : DEFAULT_SPEED)) * 1000 * (N.marchMsPerTile / NPC.MARCH_MS_PER_TILE)));
  const noRoad = () => httpError(409, 'No road leads there: the mountains block the way', { code: 'no_road' });

  // ---- json-haye ke be client mirran ---------------------------------------------------
  // Cosmetic castle skins (PlayerSkin): the castle is drawn with the picture of another civilization. Loaded once, kept in memory.
  const skins = new Map();
  let skinsLoaded = false;
  const loadSkins = async () => { if (skinsLoaded) return; for (const s of await PlayerSkin.findAll()) skins.set(s.playerId, s.castleSkin); skinsLoaded = true; };
  const castleJson = (c) => ({ id: c.key, name: c.name, civId: c.civId, tileX: c.tileX, tileY: c.tileY, skin: (c.playerId && skins.get(c.playerId)) || null });
  async function setSkin(playerId, skin) {
    await loadSkins();
    if (skin) { await PlayerSkin.upsert({ playerId, castleSkin: skin }); skins.set(playerId, skin); }
    else { await PlayerSkin.destroy({ where: { playerId } }); skins.delete(playerId); }
    const c = await Castle.findOne({ where: { playerId } });
    if (c) { live.broadcast({ type: 'castleGone', id: c.key }); live.broadcast({ type: 'castle', castle: castleJson(c) }); } // everybody redraws it
  }
  const campJson = (c) => ({
    id: c.key, type: c.type, name: NPC.CAMP_TYPES[c.type].name, level: c.level, tileX: c.tileX, tileY: c.tileY,
    army: c.army, formation: NPC.CAMP_TYPES[c.type].formation || 'wedge', power: Math.round(armyPower(c.army, {})), loot: c.loot,
  });
  const expJson = (e, now = Date.now()) => ({
    id: e.id, campId: e.campKey, campType: e.campType, campLevel: e.campLevel, troops: e.troops, kind: e.campType === 'castle' ? 'castle' : 'camp', targetName: e.campType === 'castle' ? ((e.report && (e.report.castleName || (e.report.plan && e.report.plan.castleName))) || null) : null,
    from: { tileX: e.fromX, tileY: e.fromY }, to: { tileX: e.toX, tileY: e.toY },
    arriveAt: e.arriveAt, returnAt: e.returnAt, status: e.status, claimed: e.claimed,
    report: now >= e.arriveAt ? e.report : null, // natije ta residan-e lashkar mahrame
  });

  // Yek kar dar har lahze: entekhab-e jay-e ghale / ordogah va jang-ha.
  let chain = Promise.resolve();
  const serial = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };

  // ---- ghale-ha -----------------------------------------------------------------------
  /** A castle spot in a RANDOM biome (any civilization's land), whatever civilization the player chose. */
  function pickCastleSpot(placed) {
    const order = [...CIV_IDS].sort(() => Math.random() - 0.5);
    for (const id of order) { const spot = spawner.pickSpot(id, placed); if (spot) return spot; }
    return spawner.pickAnySpot ? spawner.pickAnySpot(placed) : null;
  }
  /** Ghale-haye NPC ro ba naghshe-ye baked-e felli hamahang mikone. */
  async function syncWorld() {
    const key = spawner.mapKey();
    if (!key) return;
    const saved = await Meta.findByPk('mapKey');
    // A world saved with the old (file modification time) key of THIS very file: same map, only switch to the new key.
    if (saved && spawner.legacyMapKey && saved.value !== key && saved.value === spawner.legacyMapKey()) {
      await Meta.upsert({ key: 'mapKey', value: key });
      saved.value = key;
    }
    if (saved && saved.value === key && (await Castle.count({ where: { isNpc: true } })) > 0) return;
    await Castle.destroy({ where: { isNpc: true } });
    for (const n of spawner.makeNpcs()) await Castle.create({ ...n, isNpc: true, isCapital: true });
    // Naghshe dobare baked shode: jay-e ghadimi-e bazikon-ha shayad nadorost bashe -> jay-e jadid (save-ha mimoonan).
    if (saved) {
      const players = await Castle.findAll({ where: { isNpc: false } });
      const placed = await Castle.findAll({ where: { isNpc: true } });
      for (const c of players) {
        const spot = pickCastleSpot(placed);
        if (spot) { await c.update({ tileX: spot.tileX, tileY: spot.tileY }); placed.push(c); }
      }
      console.log('[game] map was baked again: castles were placed anew');
    }
    await Meta.upsert({ key: 'mapKey', value: key });
  }

  /**
   * Vorood be donya. Avvalin bar: tamaddon ONJA entekhab mishe (fght yek bar) va ghale ja dade mishe.
   * Bad az on, tamaddon-e server hamishe bar-e (civId-e darkhast ignore mishe).
   * Agar admin tamaddon ro set karde ama ghale nist, ghale baraye hamon tamaddon sakhte mishe.
   */
  const joinWorld = (player, requestedCivId) => serial(async () => {
    await syncWorld();
    const save = await GameSave.findOne({ where: { playerId: player.id } });
    let castle = await Castle.findOne({ where: { playerId: player.id } });
    const returning = !!castle;
    if (!castle) {
      const civId = save.culture ? CULTURE_TO_CIV[save.culture] : requestedCivId;
      if (!CIV_IDS.includes(civId)) throw httpError(400, 'choose a civilization', { code: 'bad_civ' });
      const placed = await Castle.findAll();
      const spot = pickCastleSpot(placed); // the spawn spot has nothing to do with the chosen civilization: any biome
      if (!spot) throw httpError(503, 'no free spot found for a new castle', { code: 'no_spot' });
      castle = await sequelize.transaction(async (t) => {
        const c = await Castle.create({
          key: `u_${player.id}`, name: player.username.slice(0, 32), civId, tileX: spot.tileX, tileY: spot.tileY,
          isNpc: false, isCapital: true, playerId: player.id,
        }, { transaction: t });
        if (!save.culture) {
          const terr = await Territory.findOne({ where: { culture: CIV_TO_CULTURE[civId] }, transaction: t });
          save.culture = CIV_TO_CULTURE[civId]; save.revision += 1;
          await save.save({ transaction: t });
          await player.update({ territoryId: terr?.id ?? null }, { transaction: t });
        }
        return c;
      });
      live.broadcast({ type: 'castle', castle: castleJson(castle) });
      console.log(`[game] new player "${player.username}" (${civId}) at tile ${spot.tileX},${spot.tileY}`);
    }
    return { returning, castle, save: await GameSave.findOne({ where: { playerId: player.id } }) };
  });

  /** Ghale + hamle-haye yek bazikon pak mishe (reset / taghir-e tamaddon / hazf-e bazikon). */
  async function dropPlayer(playerId, transaction) {
    const castles = await Castle.findAll({ where: { playerId }, transaction });
    await Expedition.destroy({ where: { playerId }, transaction });
    await Castle.destroy({ where: { playerId }, transaction });
    for (const c of castles) live.broadcast({ type: 'castleGone', id: c.key });
  }

  const worldJson = async () => (await loadSkins(), {
    castles: (await Castle.findAll()).map(castleJson),
    camps: (await NpcCamp.findAll()).map(campJson),
    shields: await protectedCastleIds(),
    rules,
  });

  // ---- ordogah-haye NPC -----------------------------------------------------------------
  const respawnTimers = new Set();
  const notifiedHome = new Set();

  async function spawnCamp(type) {
    const placed = [...(await Castle.findAll()), ...(await NpcCamp.findAll())];
    const spot = spawner.pickAnySpot(placed);
    if (!spot) return null;
    const level = rollLevel(Math.random);
    const camp = await NpcCamp.create({
      key: newCampKey(type, Math.random), type, level, tileX: spot.tileX, tileY: spot.tileY,
      army: makeCampArmy(type, level, Math.random), loot: makeCampLoot(type, level),
    });
    live.broadcast({ type: 'camp', camp: campJson(camp) });
    return camp;
  }

  /** Har bar ke server start mishe hame-ye ordogah-ha tasadofi dobare pakhsh mishan. */
  async function syncCamps() {
    if (!spawner.mapKey()) return;
    await NpcCamp.destroy({ where: {} });
    for (const type of Object.keys(NPC.CAMP_TYPES)) {
      for (let i = 0; i < N.campsPerType; i++) await spawnCamp(type);
    }
    console.log(`[game] ${await NpcCamp.count()} NPC camps placed`);
  }

  // ---- hamle-ha ----------------------------------------------------------------------------
  /** A camp was defeated (by an expedition or a rally): it disappears and a new one spawns elsewhere after RESPAWN_MS. */
  async function removeCamp(camp) {
    await camp.destroy();
    live.broadcast({ type: 'campGone', id: camp.key });
    const t = setTimeout(() => { respawnTimers.delete(t); serial(() => spawnCamp(camp.type)).catch(() => {}); }, N.respawnMs);
    t.unref?.();
    respawnTimers.add(t);
  }

  /** Lashkar-haye reside jang mikonan (ghadimi-tarin avval) va natije zakhire mishe. Ba ticker-e 1 sanie-ee va ghabl-e har attack/claim. */
  function resolveDue(now = Date.now()) {
    return serial(async () => {
      const arrived = await Expedition.findAll({ where: { status: 'marching', arriveAt: { [Op.lte]: now } }, order: [['arriveAt', 'ASC']] });
      for (const e of arrived) {
        if (e.campType === 'castle') { // an army against another player's castle: pvp.js fights it
          let report;
          try { report = await hooks.castle(e); } catch (err) { console.error('[castle fight]', err.message); report = { gone: true, win: false, survivors: e.troops, losses: {}, loot: {} }; }
          await e.update({ status: 'returning', report });
          invalidateRankings();
          live.send(e.playerId, { type: 'expedition', id: e.id, phase: 'arrived' });
          continue;
        }
        const camp = await NpcCamp.findOne({ where: { key: e.campKey } });
        let report;
        if (!camp) {
          report = { gone: true, win: false, survivors: e.troops, losses: {}, loot: {} }; // yeki dige zoodtar bood
        } else {
          const r = fight(e.troops, camp.army, { defenderFormation: NPC.CAMP_TYPES[camp.type].formation, att: await buffsOf(e.playerId) });
          await addKills(e.playerId, sumTroops(r.defenderLosses));
          report = {
            gone: false, win: r.win, ticks: r.ticks, log: r.log, events: r.events, attackerPower: r.attackerPower, defenderPower: r.defenderPower,
            attackerFormation: r.attackerFormation, defenderFormation: r.defenderFormation, effects: r.effects, slots: r.slots,
            survivors: r.attackerSurvivors, losses: r.attackerLosses, defenderLosses: r.defenderLosses, defenderSent: r.defenderSent,
            loot: r.win ? capLoot(camp.loot, r.attackerSurvivors) : {}, items: r.win ? campDrop(camp.level) : {},
          };
          if (r.win) {
            await removeCamp(camp);
            await events.record(e.playerId, 'camp_win', { level: camp.level });
          }
        }
        await e.update({ status: 'returning', report });
        invalidateRankings();
        live.send(e.playerId, { type: 'expedition', id: e.id, phase: 'arrived' });
      }
      const home = await Expedition.findAll({ attributes: ['id', 'playerId'], where: { status: 'returning', claimed: false, returnAt: { [Op.lte]: now } } });
      const pending = new Set(home.map(e => e.id));
      for (const id of notifiedHome) if (!pending.has(id)) notifiedHome.delete(id);
      for (const e of home) if (!notifiedHome.has(e.id)) { notifiedHome.add(e.id); live.send(e.playerId, { type: 'expedition', id: e.id, phase: 'home' }); }
    });
  }

  const hooks = { castle: null }; // pvp.js plugs in the fight for armies that were sent against another player's castle
  const tick = { id: null };
  const tickHooks = new Set(); // other systems (rallies) run on the same 1-second ticker
  const addTickHook = (fn) => { tickHooks.add(fn); };

  // Shield domes: a shield can be used, dropped or run out at any moment, so every 2s the online players get the list if it changed.
  let shieldsAt = 0, shieldsSent = '';
  addTickHook(async () => {
    if (Date.now() - shieldsAt < 2000 || !live.onlineIds().length) return;
    shieldsAt = Date.now();
    const ids = await protectedCastleIds(), key = ids.join();
    if (key === shieldsSent) return;
    shieldsSent = key;
    live.broadcast({ type: 'shields', ids });
  });
  const startTicker = (ms = 1000) => {
    if (tick.id) return;
    tick.id = setInterval(() => {
      resolveDue().catch((err) => console.error('[tick]', err));
      for (const fn of tickHooks) Promise.resolve().then(() => fn()).catch((err) => console.error('[tick hook]', err));
    }, ms);
    tick.id.unref?.();
  };
  const stopTicker = () => {
    clearInterval(tick.id); tick.id = null;
    for (const t of respawnTimers) clearTimeout(t);
    respawnTimers.clear();
  };

  async function expeditionsOf(playerId) {
    const now = Date.now();
    const list = await Expedition.findAll({ where: { playerId, claimed: false }, order: [['id', 'ASC']] });
    return { now, expeditions: list.map((e) => expJson(e, now)) };
  }

  /** body: { campId, troops: { troopId: count }, baseVersion } -- sarbaz-ha az army-ye ZAKHIRE-SHODE-ye server kam mishan. */
  async function attack(player, body = {}) {
    await resolveDue();
    const out = await serial(async () => {
      const row = await GameSave.findOne({ where: { playerId: player.id } });
      if (!row.culture) throw httpError(409, 'choose a civilization first (POST /api/game/join)', { code: 'no_culture' });
      staleCheck(row, body.baseVersion, 'attack');
      const camp = await NpcCamp.findOne({ where: { key: String(body.campId || '') } });
      if (!camp) throw httpError(404, 'this camp does not exist (any more)', { code: 'no_camp' });
      if (!body.troops || typeof body.troops !== 'object' || Array.isArray(body.troops)) throw httpError(400, 'troops: choose the troops to send');
      const data = prepare(row.data, row.culture, Date.now()); // finished training batches count as troops
      const have = ((data.army || {}).troops || {})[row.culture] || {};
      const sent = {};
      let total = 0;
      for (const [id, n] of Object.entries(body.troops)) {
        if (!Number.isInteger(n) || n < 0 || n > 1e6) throw httpError(400, 'troops: counts must be whole numbers');
        if (n === 0) continue;
        if (!troopFor(id, row.culture)) throw httpError(400, `troops: unknown troop "${String(id).slice(0, 40)}"`);
        if ((have[id] || 0) < n) throw httpError(400, `you do not have ${n} x ${id}`);
        sent[id] = n; total += n;
      }
      if (!total) throw httpError(400, 'troops: send at least one soldier');
      const cap = marchCapacity(data, row.culture);
      if (total > cap) throw httpError(409, `one army can have at most ${cap} troops (upgrade the Command building or study Field Command)`, { code: 'march_cap', cap });
      const active = await Expedition.count({ where: { playerId: player.id, claimed: false } });
      if (active >= N.maxActive) throw httpError(409, `at most ${N.maxActive} armies can be out at the same time`);
      const castle = await Castle.findOne({ where: { playerId: player.id } });
      if (!castle) throw httpError(409, 'you have no castle yet');

      if (roadOf(castle, camp) === null) throw noRoad();
      const oneWay = marchMs(castle, camp, armySpeed(sent, bonuses(data, row.culture)));
      const now = Date.now();
      const left = { ...have };
      for (const [id, n] of Object.entries(sent)) { left[id] -= n; if (left[id] <= 0) delete left[id]; }
      const army = { ...(data.army || { troops: {}, queue: {} }) };
      army.troops = { ...(army.troops || {}), [row.culture]: left };
      const revision = await writeData(row, { ...data, army });
      const e = await Expedition.create({
        playerId: player.id, campKey: camp.key, campType: camp.type, campLevel: camp.level, troops: sent,
        fromX: castle.tileX, fromY: castle.tileY, toX: camp.tileX, toY: camp.tileY,
        arriveAt: now + oneWay, returnAt: now + 2 * oneWay, status: 'marching',
      });
      return { e, version: revision, troops: left };
    });
    return { now: Date.now(), expedition: expJson(out.e), save: { version: out.version, troops: out.troops } };
  }

  /** Lashkar-haye bargashte: zende-ha + ghanimat be save-ye server ezafe mishan. body: { baseVersion } */
  async function claim(player, body = {}) {
    await resolveDue();
    const out = await serial(async () => {
      const row = await GameSave.findOne({ where: { playerId: player.id } });
      if (!row.culture) throw httpError(409, 'choose a civilization first (POST /api/game/join)', { code: 'no_culture' });
      staleCheck(row, body.baseVersion, 'claim');
      const now = Date.now();
      const home = await Expedition.findAll({ where: { playerId: player.id, status: 'returning', claimed: false, returnAt: { [Op.lte]: now } }, order: [['id', 'ASC']] });
      const data = prepare(row.data, row.culture, now);
      const army = { ...(data.army || { troops: {}, queue: {} }) };
      const troops = { ...(((army.troops || {})[row.culture]) || {}) };
      const resources = { food: 0, wood: 0, stone: 0, iron: 0, coin: 0, ...(((data.resources || {})[row.culture]) || {}) };
      const reports = [];
      let gained = data;
      for (const e of home) {
        const r = e.report || {};
        for (const [id, n] of Object.entries(r.survivors || {})) troops[id] = Math.min(1e9, (troops[id] || 0) + n);
        for (const [k, n] of Object.entries(r.loot || {})) if (k in resources) resources[k] = Math.min(1e12, resources[k] + n);
        gained = giveItems(gained, r.items);
        reports.push({ id: e.id, campType: e.campType, campLevel: e.campLevel, sent: e.troops, ...r });
      }
      if (!home.length) return { version: row.revision, troops, resources, reports };
      army.troops = { ...(army.troops || {}), [row.culture]: troops };
      const ids = home.map(e => e.id);
      const next = { ...gained, army, resources: { ...(data.resources || {}), [row.culture]: resources } };
      const revision = await sequelize.transaction(async transaction => {
        const version = await writeData(row, next, transaction);
        const [count] = await Expedition.update({ claimed: true }, {
          where: { id: ids, playerId: player.id, claimed: false, status: 'returning' },
          transaction,
        });
        if (count !== ids.length) throw httpError(409, 'expeditions changed, retry', { code: 'stale' });
        return version;
      });
      for (const id of ids) notifiedHome.delete(id);
      invalidateRankings();
      return { version: revision, troops, resources, reports };
    });
    // Every returned army leaves a report in the letters (already read: the player gets the report sheet right now).
    for (const rep of out.reports) {
      if (rep.campType === 'castle') { // the army that raided another player's castle is home: its report goes to the letters
        await mail.deliver({
          playerId: player.id, kind: 'report', read: true,
          subject: rep.gone ? `Too late: ${rep.castleName || 'the castle'} could not be attacked` : `${rep.win ? 'Victory' : 'Defeat'}: attacked ${rep.castleName}`,
          data: { role: 'attacker', source: 'castle', castleId: rep.castleId, castleName: rep.castleName, attacker: player.username, at: Date.now(), report: rep },
        }).catch(() => {});
        continue;
      }
      const name = NPC.CAMP_TYPES[rep.campType]?.name || 'Camp';
      await mail.deliver({
        playerId: player.id, kind: 'report', read: true,
        subject: rep.gone ? `Too late: ${name} was already destroyed` : `${rep.win ? 'Victory' : 'Defeat'}: ${name} (Lv ${rep.campLevel})`,
        data: { role: 'attacker', source: 'camp', at: Date.now(), report: rep },
      }).catch(() => {});
    }
    return { now: Date.now(), save: { version: out.version, troops: out.troops, resources: out.resources }, reports: out.reports };
  }

  return {
    rules, castleJson, campJson, setSkin, syncWorld, syncCamps, joinWorld, dropPlayer, worldJson,
    resolveDue, startTicker, stopTicker, attack, claim, expeditionsOf,
    serial, removeCamp, addTickHook, hooks, expJson,
    /** One-way march time between two tiles (ms). Used by castle attacks and rallies. */
    marchMs,
    /** The road between two tiles: { pts, len } | null (walled in by mountains) | undefined (no map). */
    route: roadOf,
    noRoad,
  };
}
