/** Army camps: troops standing on a point of the world map. Stored in save.data.posts[culture]. */
import { GameSave, Castle } from './models.js';
import { prepare } from './economy.js';
import { httpError } from './httpError.js';

export const MAX_POSTS = 3;
const fail = (msg, status = 409) => { throw httpError(status, msg, { code: 'camp' }); };

/** Brings the recalled troops home (mutates d). */
export function settlePosts(d, c, now) {
  const list = d.posts?.[c];
  if (!list) return;
  d.posts[c] = list.filter((p) => {
    if (!p.returnAt || p.returnAt > now) return true;
    const have = d.army.troops[c];
    for (const [id, n] of Object.entries(p.troops)) have[id] = (have[id] || 0) + n;
    return false;
  });
}

async function load(player) {
  const row = await GameSave.findOne({ where: { playerId: player.id } });
  if (!row?.culture) fail('choose a civilization first');
  const castle = await Castle.findOne({ where: { playerId: player.id } });
  if (!castle) fail('you have no castle yet');
  const d = prepare(row.data, row.culture, Date.now());
  return { row, castle, d, c: row.culture };
}
async function save(row, d) {
  const [ok] = await GameSave.update({ data: d, revision: row.revision + 1 }, { where: { id: row.id, revision: row.revision } });
  if (!ok) fail('stale save: try again');
}
const answer = (d, c) => ({ ok: true, now: Date.now(), max: MAX_POSTS, posts: d.posts?.[c] || [], troops: d.army.troops[c] || {} });

export async function listPosts(player) {
  const { d, c } = await load(player);
  return answer(d, c);
}

export const sendPost = (world, spawner, player, body = {}) => world.serial(async () => {
  const { row, castle, d, c } = await load(player);
  const list = ((d.posts ||= {})[c] ||= []);
  if (list.length >= MAX_POSTS) fail(`at most ${MAX_POSTS} camps at the same time`);
  const x = Number(body.x), y = Number(body.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) fail('choose a point on the map', 400);
  const spot = spawner?.spotNear ? spawner.spotNear(x, y, [], 3) : { tileX: x, tileY: y };
  if (!spot) fail('troops cannot camp there');
  const to = { tileX: spot.tileX, tileY: spot.tileY };
  if (world.route && world.route(castle, to) === null) throw world.noRoad();
  const have = d.army.troops[c], troops = {};
  for (const [id, n] of Object.entries(body.troops || {})) {
    if (!Number.isInteger(n) || n < 0 || n > (have[id] || 0)) fail('you do not have those troops', 400);
    if (!n) continue;
    troops[id] = n;
    have[id] -= n;
    if (!have[id]) delete have[id];
  }
  if (!Object.keys(troops).length) fail('send at least one soldier', 400);
  const now = Date.now();
  list.push({ id: now, troops, from: { tileX: castle.tileX, tileY: castle.tileY }, to, departAt: now, arriveAt: now + world.marchMs(castle, to) });
  await save(row, d);
  return answer(d, c);
});

export const recallPost = (world, player, body = {}) => world.serial(async () => {
  const { row, castle, d, c } = await load(player);
  const p = (d.posts?.[c] || []).find((x) => x.id === Number(body.id));
  if (!p || p.returnAt) fail('this camp cannot be recalled');
  const now = Date.now();
  p.from = { tileX: castle.tileX, tileY: castle.tileY };
  // recalled on the way: walk back only as long as it has walked
  const back = now < p.arriveAt ? now - p.departAt : world.marchMs(castle, p.to);
  if (now < p.arriveAt) p.turnedAt = (now - p.departAt) / (p.arriveAt - p.departAt);
  p.recallAt = now;
  p.returnAt = now + Math.max(1000, back);
  await save(row, d);
  return answer(d, c);
});
