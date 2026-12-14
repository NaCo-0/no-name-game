/**
 * Alliance trade: members of ONE alliance send each other the 4 main resources (never coins).
 * Rules (numbers in market.js MARKET): daily cap by coin-value for the sender and for the receiver,
 * 25% of every transfer is destroyed (tax), both must have been in the alliance for a while,
 * the receiver's warehouse must have room. Same pattern as donate.js (one transfer at a time, revision-guarded writes).
 */
import { Player, sequelize } from '../models.js';
import { membershipOf } from './alliance.js';
import { loadRow, writeRow } from './saves.js';
import { httpError } from '../httpError.js';
import { prepare, view, collect, storageOf } from '../economy.js';
import * as market from '../market.js';
import * as live from '../live.js';

const fail = (code, msg, status = 409) => { throw httpError(status, msg, { code }); };
let chain = Promise.resolve();
const serial = (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };

export const send = (player, body = {}) => serial(async () => {
  const toId = Number(body.playerId), res = body.res, amount = Math.floor(Number(body.amount));
  if (!market.RES.includes(res)) fail('bad_resource', 'you can send food, wood, stone or iron', 400);
  if (!Number.isInteger(amount) || amount < market.MARKET.allyMinAmount || amount > 1e9) fail('bad_amount', `the minimum is ${market.MARKET.allyMinAmount}`, 400);
  if (!Number.isInteger(toId) || toId === player.id) fail('not_ally', 'choose another member of your alliance');
  const [a, b] = [await membershipOf(player.id), await membershipOf(toId)];
  if (!a || !b || a.allianceId !== b.allianceId) fail('not_ally', 'choose a member of your alliance');
  const now = Date.now();
  for (const m of [a, b]) {
    if (now - new Date(m.createdAt).getTime() < market.MARKET.allyMinMemberMs) fail('too_new', `trading opens after ${Math.round(market.MARKET.allyMinMemberMs / 3600000)} hours in the alliance (both players)`);
  }
  const to = await Player.findByPk(toId, { attributes: ['id', 'username'] });
  if (!to) fail('not_ally', 'unknown player');

  return sequelize.transaction(async (t) => {
    const me = await loadRow(player.id), other = await loadRow(toId);
    me.data = prepare(me.data, me.culture, now);
    other.data = prepare(other.data, other.culture, now);
    collect(me.data, me.culture);
    const have = me.data.resources[me.culture];
    if ((have[res] || 0) < amount) fail('not_enough_resources', `you do not have ${amount} ${res}`);

    const mm = market.state(me.data, me.culture, now), om = market.state(other.data, other.culture, now);
    const value = market.allyValue(res, amount);
    const sendCap = market.allyCap(me.data, me.culture);
    if (mm.ally.sent + value > sendCap) fail('daily_limit', `daily send limit reached (${mm.ally.sent} / ${sendCap} coin-value): upgrade your Market or come back after 00:00 UTC`);
    const recvCap = market.allyCap(other.data, other.culture) * market.MARKET.allyReceiveFactor;
    if (om.ally.recv + value > recvCap) fail('receiver_limit', `${to.username} cannot receive more today`);

    const tax = market.allyTax(amount, market.allyTaxRate(me.data, me.culture)), net = amount - tax;
    const theirs = other.data.resources[other.culture];
    const room = Math.max(0, storageOf(other.data, other.culture) - (theirs[res] || 0));
    if (net > room) fail('receiver_full', `${to.username}'s warehouse only has room for ${room} ${res}`);

    have[res] -= amount;
    theirs[res] = (theirs[res] || 0) + net;
    mm.ally.sent += value; om.ally.recv += value;
    market.logEntry(mm, { t: now, dir: 'sent', who: to.username, res, amount, net, tax });
    market.logEntry(om, { t: now, dir: 'recv', who: player.username, res, amount, net, tax });

    await writeRow(other, other.data, t);
    const version = await writeRow(me, me.data, t);
    live.send(toId, { type: 'alliance', why: 'trade' });
    return { version, ...view(me.data, me.culture, now) };
  });
});
