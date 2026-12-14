/**
 * Market building: three things, all calculated by the server from TIMESTAMPS (no tick needed).
 *
 *  1. NPC exchange   sell / buy / swap the 4 main resources for coins (or for each other).
 *                    Prices are dynamic: (a) a world EVENT (famine, war ...) moves some resources up or down
 *                    for a few hours, (b) YOUR OWN trades move the price for you: sell a lot of wood and wood gets
 *                    cheaper for you, then slowly recovers (half-life MARKET.pressureHalfLifeMs).
 *                    One trade is priced along the curve (average price from start to end), so splitting a
 *                    trade into many small ones gives no advantage.
 *  2. Merchant       a travelling caravan: every slot (default 6 h) a new set of limited offers (resource packs,
 *                    items, barter). The offers only depend on the slot number, so every player sees the same ones.
 *  3. Alliance trade members of ONE alliance can send each other resources: daily cap + 25% tax (burned).
 *
 * Player data lives in save.data.market[culture] (server-owned):
 *   { press: {res: p}, pressAt, day: {d, earned}, trader: {slot, bought: {offerId: n}}, ally: {d, sent, recv}, log: [] }
 * Pure: nothing here touches the database.
 */
import { httpError } from './httpError.js';
import { giveItems, takeItem } from './items.js';
import { bonuses } from './research.js';

/** Market terms of a player: market level, fee reduction and trade capacity bonus (both from research). A plain number means level N without research. */
const T = (t) => (typeof t === 'number' ? { lvl: t, fee: 0, cap: 0 } : t);
export const terms = (d, c) => { const b = bonuses(d, c); return { lvl: marketLevel(d, c), fee: b.fee, cap: b.tradeCap }; };

export const HOUR = 3600 * 1000;
export const DAY = 24 * HOUR;
export const RES = ['food', 'wood', 'stone', 'iron'];

/** Every balance number in one place. */
export const MARKET = {
  basePrice: { food: 0.06, wood: 0.08, stone: 0.08, iron: 0.12 }, // coins per unit, before events / pressure
  liquidity: { food: 40000, wood: 30000, stone: 30000, iron: 20000 }, // units you must sell to push YOUR price down to 37% (level 1)
  liquidityPerLevel: 0.12,        // +12% liquidity per market level above 1
  pressureHalfLifeMs: 4 * HOUR,   // your own price effect fades by half every 4 hours
  maxSellPressure: 0.9,           // you can not sell below 40% of the price (e^-0.9)
  maxBuyPressure: 0.5,            // you can not buy above 165% of the price (e^0.5)
  minTrade: 100,                  // units
  // All of these take the player's market terms (see terms()) or just a market level. Research: Market Bargaining (fee) narrows the spread, Great Caravans (cap) widens limits.
  sellFactor: (t) => Math.min(0.93, 0.75 + 0.01 * (T(t).lvl - 1) + T(t).fee / 2), // the market pays this share of the middle price (level 15: 89%)
  buyFactor: (t) => Math.max(1.05, 1.25 - 0.01 * (T(t).lvl - 1) - T(t).fee / 2),  // the market asks this much of the middle price (level 15: 111%)
  dailyCoinIntake: (t) => Math.round((2000 + 400 * (T(t).lvl - 1)) * (1 + T(t).cap)), // most coins the NPC market pays one player per UTC day (keeps coin inflation in check)
  slotHours: Number(process.env.MARKET_SLOT_HOURS) > 0 ? Number(process.env.MARKET_SLOT_HOURS) : 6, // events + merchant refresh
  extraOfferLevels: [5, 10],      // the merchant brings 3 offers, +1 at market level 5, +1 at level 10
  allyTax: 0.25,                  // share of every alliance transfer that is destroyed
  allyDailyValue: (t) => Math.round((1200 + 250 * (T(t).lvl - 1)) * (1 + T(t).cap)), // coin-value a player may SEND per UTC day (1000 wood = 80)
  allyReceiveFactor: 2,           // may RECEIVE this many times the send cap per day
  allyMinAmount: 500,
  allyMinMemberMs: (Number(process.env.MARKET_ALLY_MIN_HOURS ?? 12)) * HOUR, // both must have been in the alliance this long
  logSize: 15,
};

/** Items the NPC market also buys and sells for coins (fixed prices, from the list prices below). Shields are sell-only (they are meant to come from diamonds / rewards). */
export const SELL_ONLY_ITEMS = new Set(['shield_1', 'shield_2', 'shield_3']);
export const itemSellFactor = (t) => Math.min(0.69, 0.5 + 0.01 * (T(t).lvl - 1) + T(t).fee / 2); // always below the cheapest merchant price (0.70), so merchant -> market is never a profit

/** Items the merchant sells for coins: list price (coins) used to show the discount. */
const ITEM_LIST = { shield_1: 120, shield_2: 400, shield_3: 1100, boots_1: 90, boots_2: 200, tp_province: 900, tp_world: 2600 };
const ITEM_NAMES = { shield_1: 'Shield 2h', shield_2: 'Shield 8h', shield_3: 'Shield 24h', boots_1: 'Speed 25%', boots_2: 'Speed 50%', tp_province: 'Province Teleport', tp_world: 'World Teleport' };
const PACK = { 2: 5000, 3: 20000 }; // tiers of the resource packs in items.js (food_2 = 5K ...)
const RES_NAME = { food: 'Food', wood: 'Wood', stone: 'Stone', iron: 'Iron' };

// ---------- world events ----------
export const EVENTS = [
  { id: 'calm', weight: 3, name: 'Calm markets', desc: 'Nothing special: normal prices.', mult: {} },
  { id: 'famine', weight: 2, name: 'Famine', desc: 'Harvests failed. Food is expensive.', mult: { food: 1.6 } },
  { id: 'war', weight: 2, name: 'War in the land', desc: 'Armies are buying. Iron, food and wood cost more.', mult: { iron: 1.5, food: 1.2, wood: 1.1 } },
  { id: 'harvest', weight: 2, name: 'Bumper harvest', desc: 'Barns are full. Food is cheap.', mult: { food: 0.7 } },
  { id: 'mining_boom', weight: 2, name: 'Mining boom', desc: 'New veins found. Iron and stone are cheap.', mult: { iron: 0.75, stone: 0.85 } },
  { id: 'building_rush', weight: 1, name: 'Building rush', desc: 'Everybody is building. Wood and stone cost more.', mult: { wood: 1.35, stone: 1.35 } },
  { id: 'storms', weight: 1, name: 'Storms', desc: 'Roads are slow. Wood and food cost more.', mult: { wood: 1.25, food: 1.15 } },
];
const EVENT_BY_ID = new Map(EVENTS.map((x) => [x.id, x]));

/** Small seeded random numbers (mulberry32): the same seed always gives the same sequence. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const slotMs = () => MARKET.slotHours * HOUR;
export const slotOf = (now) => Math.floor(now / slotMs());
export const slotEnd = (slot) => (slot + 1) * slotMs();

function pickEvent(slot) {
  const r = rng(Math.imul(slot, 2654435761) ^ 0x51ed270b)();
  const total = EVENTS.reduce((a, x) => a + x.weight, 0);
  let acc = 0;
  for (const ev of EVENTS) { acc += ev.weight; if (r * total < acc) return ev; }
  return EVENTS[0];
}
/** The event of a slot. The same non-calm event never comes twice in a row. */
export function eventOfSlot(slot) {
  const ev = pickEvent(slot);
  return ev.id !== 'calm' && pickEvent(slot - 1).id === ev.id ? EVENT_BY_ID.get('calm') : ev;
}
export const eventAt = (now) => eventOfSlot(slotOf(now));
const evMult = (ev, res) => ev.mult[res] ?? 1;

// ---------- player state ----------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const marketLevel = (d, c) => d.buildings?.[c]?.find((b) => b.id === 'market')?.level || 1;

/** The player's market record, with the price pressure decayed up to `now` (mutates d, which is already a private copy). */
export function state(d, c, now) {
  d.market ||= {};
  const m = (d.market[c] ||= {});
  m.press = m.press && typeof m.press === 'object' ? m.press : {};
  m.day = m.day && isNum(m.day.d) ? m.day : { d: 0, earned: 0 };
  m.trader = m.trader && isNum(m.trader.slot) ? m.trader : { slot: -1, bought: {} };
  m.ally = m.ally && isNum(m.ally.d) ? m.ally : { d: 0, sent: 0, recv: 0 };
  m.log = Array.isArray(m.log) ? m.log : [];
  const at = isNum(m.pressAt) && m.pressAt <= now ? m.pressAt : now;
  const k = 0.5 ** ((now - at) / MARKET.pressureHalfLifeMs);
  for (const r of Object.keys(m.press)) { m.press[r] *= k; if (Math.abs(m.press[r]) < 0.002) delete m.press[r]; }
  m.pressAt = now;
  const day = Math.floor(now / DAY);
  if (m.day.d !== day) m.day = { d: day, earned: 0 };
  if (m.ally.d !== day) m.ally = { d: day, sent: 0, recv: 0 };
  return m;
}

// ---------- prices ----------
const liquidity = (res, t) => MARKET.liquidity[res] * (1 + MARKET.liquidityPerLevel * (T(t).lvl - 1)) * (1 + T(t).cap);
/** Average of e^-p while p moves from p0 to p1 (the price multiplier along a trade). */
const avgExp = (p0, p1) => (Math.abs(p1 - p0) < 1e-9 ? Math.exp(-p0) : (Math.exp(-p0) - Math.exp(-p1)) / (p1 - p0));

/** Price info of one resource right now: base (event applied), mid (your pressure applied), what the market pays and asks. */
export function priceOf(m, res, lvl, now) {
  const ev = eventAt(now);
  const base = MARKET.basePrice[res] * evMult(ev, res);
  const p = m.press[res] || 0;
  const mid = base * Math.exp(-p);
  return { base, mid, sell: mid * MARKET.sellFactor(lvl), buy: mid * MARKET.buyFactor(lvl), pressure: p, event: evMult(ev, res) };
}

function sellQuote(m, res, amount, lvl, now) {
  const L = liquidity(res, lvl), p0 = m.press[res] || 0, p1 = p0 + amount / L;
  if (p1 > MARKET.maxSellPressure) {
    const max = Math.max(0, Math.floor((MARKET.maxSellPressure - p0) * L));
    throw httpError(409, `the price of ${res} would fall too far: you can sell at most ${max} now (the price recovers over a few hours)`, { code: 'saturated', max });
  }
  const base = MARKET.basePrice[res] * evMult(eventAt(now), res);
  return { coins: Math.floor(amount * base * avgExp(p0, p1) * MARKET.sellFactor(lvl)), p1 };
}
function buyQuote(m, res, units, lvl, now) {
  const L = liquidity(res, lvl), p0 = m.press[res] || 0, p1 = p0 - units / L;
  if (p1 < -MARKET.maxBuyPressure) {
    const max = Math.max(0, Math.floor((p0 + MARKET.maxBuyPressure) * L));
    throw httpError(409, `the price of ${res} would rise too far: you can buy at most ${max} now (the price recovers over a few hours)`, { code: 'saturated', max });
  }
  const base = MARKET.basePrice[res] * evMult(eventAt(now), res);
  return { coins: Math.ceil(units * base * avgExp(p0, p1) * MARKET.buyFactor(lvl)), p1 };
}
/** The most units of `res` that `coins` can buy (binary search on the same cost curve). */
function unitsFor(m, res, coins, lvl, now) {
  let lo = 0, hi = Math.floor(((m.press[res] || 0) + MARKET.maxBuyPressure) * liquidity(res, lvl));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    let cost;
    try { cost = buyQuote(m, res, mid, lvl, now).coins; } catch { cost = Infinity; }
    if (cost <= coins) lo = mid; else hi = mid - 1;
  }
  return lo;
}

const bad = (msg, code = 'bad_request', status = 400, extra = {}) => httpError(status, msg, { code, ...extra });
const resOf = (d, c) => d.resources[c];

/**
 * Works out a trade without changing anything. body = { mode: 'sell'|'buy'|'swap', res, to?, amount }
 *   sell: give `amount` of res, get coins          buy: get `amount` of res, pay coins
 *   swap: give `amount` of res, get as much of `to` as that is worth
 * ctx = { storage }  (warehouse size). Returns what would happen: { mode, res, to, give, get, coins, steps }.
 */
export function plan(d, c, body, now, ctx) {
  const mode = body?.mode, res = body?.res, to = body?.to, amount = Math.floor(Number(body?.amount));
  if (!['sell', 'buy', 'swap'].includes(mode)) throw bad('mode must be sell, buy or swap', 'bad_mode');
  if (!RES.includes(res)) throw bad('unknown resource', 'bad_resource');
  if (mode === 'swap' && (!RES.includes(to) || to === res)) throw bad('choose two different resources', 'bad_resource');
  if (!Number.isInteger(amount) || amount < MARKET.minTrade || amount > 1e9) throw bad(`the minimum trade is ${MARKET.minTrade}`, 'bad_amount');
  const m = state(d, c, now), lvl = terms(d, c), have = resOf(d, c);
  const room = (r) => Math.max(0, (ctx?.storage ?? Infinity) - (have[r] || 0));

  if (mode === 'sell') {
    if ((have[res] || 0) < amount) throw bad(`not enough ${res}`, 'not_enough_resources', 409, { missing: [res] });
    const q = sellQuote(m, res, amount, lvl, now);
    const left = MARKET.dailyCoinIntake(lvl) - m.day.earned;
    if (q.coins > left) throw bad(`the market pays at most ${Math.max(0, left)} more coins today (market level ${lvl.lvl}); come back after 00:00 UTC or upgrade the Market`, 'daily_limit', 409, { left: Math.max(0, left) });
    if (q.coins < 1) throw bad('that is worth less than 1 coin', 'bad_amount');
    return { mode, res, give: { [res]: amount }, get: { coin: q.coins }, coins: q.coins, steps: { spend: { [res]: amount }, gain: { coin: q.coins }, press: { [res]: q.p1 }, earned: q.coins } };
  }
  if (mode === 'buy') {
    const q = buyQuote(m, res, amount, lvl, now);
    if ((have.coin || 0) < q.coins) throw bad('not enough coin', 'not_enough_resources', 409, { missing: ['coin'], cost: { coin: q.coins } });
    if (amount > room(res)) throw bad(`your warehouse only has room for ${room(res)} more ${res}`, 'warehouse_full', 409, { room: room(res) });
    return { mode, res, give: { coin: q.coins }, get: { [res]: amount }, coins: q.coins, steps: { spend: { coin: q.coins }, gain: { [res]: amount }, press: { [res]: q.p1 }, earned: 0 } };
  }
  // swap: sell `res` for coins at the sell price, then buy `to` with exactly those coins (the coins never reach the player)
  if ((have[res] || 0) < amount) throw bad(`not enough ${res}`, 'not_enough_resources', 409, { missing: [res] });
  const s = sellQuote(m, res, amount, lvl, now);
  const units = unitsFor(m, to, s.coins, lvl, now);
  if (units < MARKET.minTrade) throw bad(`that only buys ${units} ${to}: the minimum trade is ${MARKET.minTrade}`, 'bad_amount');
  if (units > room(to)) throw bad(`your warehouse only has room for ${room(to)} more ${to}`, 'warehouse_full', 409, { room: room(to) });
  const b = buyQuote(m, to, units, lvl, now);
  return { mode, res, to, give: { [res]: amount }, get: { [to]: units }, coins: s.coins, steps: { spend: { [res]: amount }, gain: { [to]: units }, press: { [res]: s.p1, [to]: b.p1 }, earned: 0 } };
}

/** Does the trade. Mutates d (a private prepared copy). The caller has already collected the producers. */
export function trade(d, c, body, now, ctx) {
  const p = plan(d, c, body, now, ctx);
  const have = resOf(d, c), m = state(d, c, now);
  for (const [r, n] of Object.entries(p.steps.spend)) have[r] -= n;
  for (const [r, n] of Object.entries(p.steps.gain)) have[r] = (have[r] || 0) + n;
  for (const [r, v] of Object.entries(p.steps.press)) m.press[r] = v;
  m.day.earned += p.steps.earned;
  return p;
}


// ---------- items for coins ----------
/** body = { mode: 'sell'|'buy', item, count }. Prices are fixed (list price x factor); item sales count toward the daily coin limit. */
export function itemPlan(d, c, body, now) {
  const mode = body?.mode, item = body?.item, count = Math.floor(Number(body?.count));
  if (!['sell', 'buy'].includes(mode)) throw bad('mode must be sell or buy', 'bad_mode');
  if (!Object.hasOwn(ITEM_LIST, item)) throw bad('the market does not trade that item', 'bad_item');
  if (!Number.isInteger(count) || count < 1 || count > 99) throw bad('count must be 1 to 99', 'bad_amount');
  const m = state(d, c, now), lvl = terms(d, c), have = resOf(d, c), list = ITEM_LIST[item];
  if (mode === 'sell') {
    if ((d.items?.[item] || 0) < count) throw bad('you do not have that many', 'not_enough_items', 409);
    const coins = Math.floor(list * itemSellFactor(lvl)) * count, left = MARKET.dailyCoinIntake(lvl) - m.day.earned;
    if (coins > left) throw bad(`the market pays at most ${Math.max(0, left)} more coins today`, 'daily_limit', 409, { left: Math.max(0, left) });
    return { mode, item, count, coins };
  }
  if (SELL_ONLY_ITEMS.has(item)) throw bad('the market does not sell that item', 'bad_item');
  const coins = Math.ceil(list * MARKET.buyFactor(lvl)) * count;
  if ((have.coin || 0) < coins) throw bad('not enough coin', 'not_enough_resources', 409, { missing: ['coin'], cost: { coin: coins } });
  return { mode, item, count, coins };
}
export function itemTrade(d, c, body, now) {
  const p = itemPlan(d, c, body, now), have = resOf(d, c), m = state(d, c, now);
  if (p.mode === 'sell') { takeItem(d, p.item, p.count); have.coin = (have.coin || 0) + p.coins; m.day.earned += p.coins; }
  else { have.coin -= p.coins; Object.assign(d, giveItems(d, { [p.item]: p.count })); }
  return p;
}

// ---------- travelling merchant ----------
const unitValue = (res, ev) => MARKET.basePrice[res] * evMult(ev, res);

/** All offers of a slot (the same for every player). Offer prices use the slot's own event. */
export function offersOfSlot(slot, level) {
  const rand = rng(Math.imul(slot, 40503) ^ 0x9e3779b9);
  const ev = eventOfSlot(slot);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const shuffle = (a) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };

  const packs = [];
  for (const res of RES) for (const tier of [2, 3]) {
    const units = PACK[tier], list = Math.round(units * unitValue(res, ev) * 1.2);
    const price = Math.max(1, Math.round(units * unitValue(res, ev) * (0.95 + rand() * 0.05)));
    packs.push({ id: `pack_${res}_${tier}`, kind: 'pack', title: `${units / 1000}K ${RES_NAME[res]}`, cost: { coin: price }, reward: { items: { [`${res}_${tier}`]: 1 } }, listPrice: list, stock: 1 });
  }
  const items = Object.keys(ITEM_LIST).map((it) => {
    const list = ITEM_LIST[it], price = Math.round(list * (0.7 + rand() * 0.15));
    return { id: `item_${it}`, kind: 'item', title: ITEM_NAMES[it], cost: { coin: price }, reward: { items: { [it]: 1 } }, listPrice: list, stock: it.startsWith('shield_1') || it.startsWith('boots_1') ? 2 : 1 };
  });
  const barter = [];
  for (const res of RES) { // the caravan buys your surplus above the normal price (no price pressure, once per slot)
    const units = pick([8000, 12000, 20000]);
    barter.push({ id: `barter_coin_${res}`, kind: 'barter', title: `${Math.round(units * unitValue(res, ev) * 1.08)} Coins`, cost: { [res]: units }, reward: { res: { coin: Math.round(units * unitValue(res, ev) * 1.08) } }, stock: 1 });
  }
  for (const it of ['shield_2', 'boots_2', 'tp_province']) { // two resources for an item
    const [a, b] = shuffle(RES);
    const worth = ITEM_LIST[it] * 0.85;
    barter.push({ id: `barter_${it}`, kind: 'barter', title: ITEM_NAMES[it], cost: { [a]: Math.ceil(worth * 0.5 / unitValue(a, ev) / 100) * 100, [b]: Math.ceil(worth * 0.5 / unitValue(b, ev) / 100) * 100 }, reward: { items: { [it]: 1 } }, listPrice: ITEM_LIST[it], stock: 1 });
  }

  const count = 3 + MARKET.extraOfferLevels.filter((l) => level >= l).length;
  const cats = [shuffle(packs), shuffle(items), shuffle(barter)];
  const out = cats.map((x) => x.shift());
  const rest = shuffle(cats.flat());
  while (out.length < count) out.push(rest.shift());
  return out.slice(0, count).map((o) => ({ ...o, id: `${slot}:${o.id}`, discount: o.listPrice ? Math.max(0, Math.round((1 - (o.cost.coin ?? 0) / o.listPrice) * 100)) : null }));
}

/** Buys one merchant offer. Mutates d (already collected). */
export function buyOffer(d, c, offerId, now) {
  const slot = slotOf(now), m = state(d, c, now);
  if (m.trader.slot !== slot) m.trader = { slot, bought: {} };
  const offer = offersOfSlot(slot, marketLevel(d, c)).find((o) => o.id === String(offerId));
  if (!offer) throw bad('that offer is gone: the merchant has moved on', 'offer_gone', 409);
  if ((m.trader.bought[offer.id] || 0) >= offer.stock) throw bad('you already bought this', 'sold_out', 409);
  const have = resOf(d, c);
  const miss = Object.entries(offer.cost).filter(([r, n]) => (have[r] || 0) < n).map(([r]) => r);
  if (miss.length) throw bad(`not enough ${miss.join(', ')}`, 'not_enough_resources', 409, { missing: miss, cost: offer.cost });
  for (const [r, n] of Object.entries(offer.cost)) have[r] -= n;
  for (const [r, n] of Object.entries(offer.reward.res || {})) have[r] = (have[r] || 0) + n;
  if (offer.reward.items) Object.assign(d, giveItems(d, offer.reward.items));
  m.trader.bought[offer.id] = (m.trader.bought[offer.id] || 0) + 1;
  return offer;
}

// ---------- alliance trade rules (the database part is in social/trade.js) ----------
export const allyCap = (d, c) => MARKET.allyDailyValue(terms(d, c));
export const allyValue = (res, amount) => Math.ceil(amount * MARKET.basePrice[res]); // neutral value (no event), so events can not be used to dodge the cap
/** Share destroyed in an alliance transfer: 25%, lowered by Market Bargaining (never below 10%). */
export const allyTaxRate = (d, c) => Math.max(0.10, MARKET.allyTax - bonuses(d, c).fee);
export const allyTax = (amount, rate = MARKET.allyTax) => Math.floor(amount * rate);
export function logEntry(m, entry) {
  m.log = [entry, ...m.log].slice(0, MARKET.logSize);
}

// ---------- what the client gets ----------
export function view(d, c, now, ctx) {
  const m = state(d, c, now), lvl = terms(d, c), ev = eventAt(now), slot = slotOf(now);
  const prices = {};
  for (const r of RES) {
    const p = priceOf(m, r, lvl, now);
    prices[r] = {
      base: MARKET.basePrice[r], event: p.event, mid: p.mid, sell: p.sell, buy: p.buy, pressure: p.pressure,
      // 'up' / 'down' compared with the normal price, for the arrow
      trend: p.mid > MARKET.basePrice[r] * 1.04 ? 'up' : p.mid < MARKET.basePrice[r] * 0.96 ? 'down' : 'flat',
    };
  }
  const bought = m.trader.slot === slot ? m.trader.bought : {};
  const cap = allyCap(d, c);
  return {
    level: lvl.lvl, slotHours: MARKET.slotHours, minTrade: MARKET.minTrade, storage: ctx?.storage ?? null,
    sellFactor: MARKET.sellFactor(lvl), buyFactor: MARKET.buyFactor(lvl),
    event: { id: ev.id, name: ev.name, desc: ev.desc, mult: ev.mult, endsAt: slotEnd(slot) },
    prices,
    items: Object.entries(ITEM_LIST).map(([id, list]) => ({ id, name: ITEM_NAMES[id], list, have: d.items?.[id] || 0, sell: Math.floor(list * itemSellFactor(lvl)), buy: SELL_ONLY_ITEMS.has(id) ? null : Math.ceil(list * MARKET.buyFactor(lvl)) })),
    intake: { cap: MARKET.dailyCoinIntake(lvl), earned: m.day.earned, resetsAt: (Math.floor(now / DAY) + 1) * DAY },
    merchant: { slot, endsAt: slotEnd(slot), offers: offersOfSlot(slot, lvl.lvl).map((o) => ({ ...o, bought: bought[o.id] || 0 })), itemNames: ITEM_NAMES },
    ally: { unitValue: MARKET.basePrice, tax: allyTaxRate(d, c), minAmount: MARKET.allyMinAmount, cap, sent: m.ally.sent, recvCap: cap * MARKET.allyReceiveFactor, recv: m.ally.recv, resetsAt: (Math.floor(now / DAY) + 1) * DAY, log: m.log },
  };
}
