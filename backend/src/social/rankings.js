/**
 * Rankings + profile numbers.
 *   power  = buildings (level) + troops (home and away), see runtime/power.js
 *   kills  = enemy soldiers killed in battles (see stats.js)
 * Players are ranked on their own numbers, alliances on the sum of their members. Computed from the saves every few seconds (cached).
 */
import { literal } from 'sequelize';
import { Player, GameSave, Expedition } from '../models.js';
import { Alliance, AllianceMember, RallyJoin, TowerTroops, TroopReturn, PlayerSkin } from './models.js';
import { powerOfSave } from '../economy.js';
import { killsMap } from './stats.js';
import { CIVILIZATIONS } from '../../../runtime/civilizations.js';
import { httpError } from '../httpError.js';
import { avatarRefs } from '../avatar.js';

const CACHE_MS = 15000;
let cache = {};
let homePower = new Map();

export function invalidate() {
  cache = {};
}

// Keep only numeric power between refreshes. Load large save JSON only for changed revisions.
async function powers() {
  const saves = await GameSave.findAll({ attributes: ['id', 'playerId', 'culture', 'revision'], raw: true });
  const next = new Map();
  const changed = [];
  for (const save of saves) {
    if (!save.culture) continue;
    const previous = homePower.get(save.id);
    if (previous && previous.revision === save.revision && previous.culture === save.culture) {
      next.set(save.id, previous);
    } else {
      changed.push(save.id);
    }
  }
  for (let start = 0; start < changed.length; start += 250) {
    const rows = await GameSave.findAll({
      where: { id: changed.slice(start, start + 250) },
      attributes: ['id', 'playerId', 'culture', 'revision', 'data'],
    });
    for (const row of rows) {
      const { id, playerId, culture, revision } = row;
      if (culture) next.set(id, { playerId, culture, revision, power: powerOfSave(row.data, culture).total });
    }
  }
  homePower = next;
  return next.values();
}

async function compute() {
  const current = cache;
  if (current.data && Date.now() - current.at < CACHE_MS) return current.data;
  if (!current.pending) {
    current.pending = refresh().then(data => {
      current.data = data;
      current.at = Date.now();
      return data;
    }).finally(() => { current.pending = null; });
  }
  return current.pending;
}

async function refresh() {
  const [saves, players, members, alliances, kills] = await Promise.all([
    powers(),
    Player.findAll({ attributes: ['id', 'username', 'banned'] }),
    AllianceMember.findAll({ attributes: ['playerId', 'allianceId'] }),
    Alliance.findAll({ attributes: ['id', 'name', 'tag'] }),
    killsMap(),
  ]);
  // troops that are away still belong to their owner
  const away = new Map();
  const addAway = (pid, troops) => { const m = away.get(pid) || {}; for (const [id, n] of Object.entries(troops || {})) m[id] = (m[id] || 0) + (Number(n) || 0); away.set(pid, m); };
  const marches = await Expedition.findAll({
    where: { claimed: false },
    attributes: [
      'playerId', 'troops', 'status',
      [literal("json_extract(report, '$.survivors')"), 'survivors'],
    ],
    raw: true,
  });
  for (const march of marches) {
    const returning = march.status === 'returning' && march.survivors != null;
    addAway(march.playerId, JSON.parse(returning ? march.survivors : march.troops));
  }
  for (const j of await RallyJoin.findAll({ where: { claimed: false }, attributes: ['playerId', 'troops', 'result'] })) addAway(j.playerId, j.result ? j.result.returned : j.troops);
  for (const t of await TowerTroops.findAll({ attributes: ['playerId', 'troops'] })) addAway(t.playerId, t.troops);
  for (const t of await TroopReturn.findAll({ where: { claimed: false }, attributes: ['playerId', 'troops'] })) addAway(t.playerId, t.troops);

  const name = new Map(players.filter((p) => !p.banned).map((p) => [p.id, p.username]));
  const allianceOf = new Map(members.map((m) => [m.playerId, m.allianceId]));
  const aInfo = new Map(alliances.map((a) => [a.id, a]));
  const rows = [];
  for (const s of saves) {
    if (!s.culture || !name.has(s.playerId)) continue;
    const aid = allianceOf.get(s.playerId) || null, a = aid ? aInfo.get(aid) : null;
    rows.push({ id: s.playerId, name: name.get(s.playerId), culture: s.culture, power: s.power + powerOfSave({}, s.culture, away.get(s.playerId)).away, kills: kills.get(s.playerId) || 0, allianceId: aid, tag: a ? a.tag : null });
  }
  const byAlliance = new Map();
  for (const r of rows) {
    if (!r.allianceId || !aInfo.has(r.allianceId)) continue;
    const a = aInfo.get(r.allianceId), e = byAlliance.get(r.allianceId) || { id: r.allianceId, name: a.name, tag: a.tag, power: 0, kills: 0, members: 0 };
    e.power += r.power; e.kills += r.kills; e.members++; byAlliance.set(r.allianceId, e);
  }
  const ranked = (list, by) => [...list].sort((x, y) => y[by] - x[by] || String(x.name).localeCompare(String(y.name))).map((r, i) => ({ ...r, rank: i + 1 }));
  const data = {
    players: { power: ranked(rows, 'power'), kills: ranked(rows, 'kills') },
    alliances: { power: ranked([...byAlliance.values()], 'power'), kills: ranked([...byAlliance.values()], 'kills') },
  };
  return data;
}

const myAlliance = async (playerId) => (await AllianceMember.findOne({ where: { playerId } }))?.allianceId || null;

/** GET /rankings?scope=players|alliances&by=power|kills : the top 50 and your own place. */
export async function ranking(player, { scope = 'players', by = 'power', limit = 50 } = {}) {
  if (!['players', 'alliances'].includes(scope) || !['power', 'kills'].includes(by)) throw httpError(400, 'scope: players|alliances, by: power|kills', { code: 'bad_query' });
  const data = await compute(), list = data[scope][by];
  const myId = scope === 'players' ? player.id : await myAlliance(player.id);
  const mine = list.find((r) => r.id === myId);
  const shown = list.slice(0, Math.min(100, Math.max(1, Math.floor(limit) || 50)));
  // player rows also carry the profile picture reference (same short "/api/avatar/<id>?v=<n>" the chat uses) and the civilization (for the default crest)
  const refs = scope === 'players' ? await avatarRefs([...shown.map((r) => r.id), ...(mine ? [mine.id] : [])]) : null;
  const row = (r) => ({ rank: r.rank, id: r.id, name: r.name, tag: r.tag || null, value: r[by], members: r.members ?? null, power: r.power, kills: r.kills, you: r.id === myId, ...(refs ? { avatar: refs.get(r.id) ?? null, culture: r.culture || null } : {}) });
  return { scope, by, total: list.length, rows: shown.map(row), mine: mine ? row(mine) : null, at: Date.now() };
}

/** GET /profile : the numbers for the profile screen. */
export async function profile(player) {
  const data = await compute(), me = data.players.power.find((r) => r.id === player.id);
  const meK = data.players.kills.find((r) => r.id === player.id);
  const aid = await myAlliance(player.id);
  const aP = aid ? data.alliances.power.find((r) => r.id === aid) : null, aK = aid ? data.alliances.kills.find((r) => r.id === aid) : null;
  const skin = (await PlayerSkin.findOne({ where: { playerId: player.id } }))?.castleSkin || null;
  return {
    profile: {
      username: player.username, power: me ? me.power : 0, kills: me ? me.kills : 0, rankPower: me ? me.rank : null, rankKills: meK ? meK.rank : null, players: data.players.power.length,
      alliance: aP ? { id: aid, name: aP.name, tag: aP.tag, members: aP.members, power: aP.power, kills: aP.kills, rankPower: aP.rank, rankKills: aK ? aK.rank : null } : null,
      skin, skins: CIVILIZATIONS.map((c) => ({ id: c.id, name: c.name })),
    },
  };
}

/** POST /skin { castleSkin: civId | null } : draw my castle with another civilization's picture (cosmetic). */
export async function setSkin(world, player, body = {}) {
  const skin = body.castleSkin == null ? null : String(body.castleSkin);
  if (skin && !CIVILIZATIONS.some((c) => c.id === skin)) throw httpError(400, 'unknown skin', { code: 'bad_skin' });
  await world.setSkin(player.id, skin);
  return { castleSkin: skin };
}
