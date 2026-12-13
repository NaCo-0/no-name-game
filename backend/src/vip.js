/**
 * VIP: the player taps once a day to get points; points give levels, levels give perks.
 * Lives in save.data.vip (server-owned: the client save cannot write it). Pure, no database.
 * All numbers are here.
 */
import { httpError } from './httpError.js';
import { giveItems } from './items.js';

/** Points needed to REACH level i (index = level). */
export const VIP_LEVELS = [0, 50, 150, 350, 700, 1200, 1900, 2800, 4000, 5500, 7500];
const BASE_POINTS = 20, STREAK_STEP = 5, MAX_POINTS = 50; // 20, 25, 30 ... 50 for days in a row
const DAY_MS = 86400000; // the day changes at 00:00 UTC

/** What each level ADDS (a level keeps everything below it). */
const PERKS = [
  null,
  { text: '+5% resource production', add: { production: 0.05 } },
  { text: 'Daily gift: March Boots', gift: { boots_1: 1 } },
  { text: '+5% building speed', add: { build: 0.05 } },
  { text: '2nd builder at any Main Hall level', add: { builders: 1 } },
  { text: '+10% training speed, daily 2h Shield', add: { train: 0.10 }, gift: { shield_1: 1 } },
  { text: '+10% warehouse capacity', add: { storage: 0.10 } },
  { text: '+5% attack, +3% defense', add: { atk: 0.05, def: 0.03 } },
  { text: 'Daily gift: better March Boots', gift: { boots_2: 1 } },
  { text: '+10% more resource production', add: { production: 0.10 } },
  { text: 'One extra builder', add: { extraBuilder: 1 } },
];

export const vipLevel = (d) => VIP_LEVELS.filter((need) => (d?.vip?.points || 0) >= need).length - 1;

export function vipPerks(d) {
  const sum = { production: 0, build: 0, train: 0, storage: 0, atk: 0, def: 0, builders: 0, extraBuilder: 0 };
  const gift = {};
  for (const p of PERKS.slice(1, vipLevel(d) + 1)) {
    for (const [k, v] of Object.entries(p.add || {})) sum[k] += v;
    for (const [k, v] of Object.entries(p.gift || {})) gift[k] = (gift[k] || 0) + v;
  }
  return { ...sum, gift };
}

function today(d, now) {
  const day = Math.floor(now / DAY_MS), last = d.vip?.lastDay;
  const streak = last === day ? d.vip.streak : last === day - 1 ? d.vip.streak + 1 : 1;
  return { day, claimed: last === day, streak, points: Math.min(MAX_POINTS, BASE_POINTS + STREAK_STEP * (streak - 1)) };
}

/** Mutates `d` (a prepared private copy). */
export function claimVip(d, now) {
  const t = today(d, now);
  if (t.claimed) throw httpError(409, 'you already claimed your VIP points today', { code: 'vip_claimed' });
  d.vip = { points: (d.vip?.points || 0) + t.points, lastDay: t.day, streak: t.streak };
  Object.assign(d, giveItems(d, vipPerks(d).gift)); // the gift of the level reached with today's points
}

export function vipView(d, now) {
  const level = vipLevel(d), t = today(d, now);
  return {
    level, points: d.vip?.points || 0, floor: VIP_LEVELS[level], nextAt: VIP_LEVELS[level + 1] ?? null,
    claimed: t.claimed, streak: t.claimed ? t.streak : t.streak - 1, todayPoints: t.points,
    nextClaimAt: (t.day + 1) * DAY_MS,
    perks: PERKS.slice(1).map((p, i) => ({ level: i + 1, text: p.text, active: i + 1 <= level })),
  };
}
