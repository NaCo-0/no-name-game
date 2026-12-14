import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.MARKET_ALLY_MIN_HOURS = '0'; // alliance trading is open at once in the tests
const { boot } = await import('./helpers.js');
const market = await import('../src/market.js');

let t, M;
before(async () => { t = await boot(); M = await import('../src/models.js'); });
after(async () => { await t.close(); });

const api = (method, path, token, body) => t.call(method, path, { token, body });
/** Creates the economy (first /state), then sets the resources directly. */
async function withRes(p, res) {
  await api('GET', '/api/game/state', p.token);
  const row = await M.GameSave.findOne({ where: { playerId: p.id } });
  const data = JSON.parse(JSON.stringify(row.data));
  data.resources.persian = { food: 0, wood: 0, stone: 0, iron: 0, coin: 0, ...res };
  await row.update({ data, revision: row.revision + 1 });
}
const state = async (p) => (await api('GET', '/api/game/state', p.token)).json;
const resOf = async (p) => (await state(p)).resources;

test('events and merchant offers are the same for everybody and never repeat a non-calm event twice in a row', () => {
  let prev = null;
  for (let s = 1000; s < 1400; s++) {
    const ev = market.eventOfSlot(s);
    assert.equal(ev.id, market.eventOfSlot(s).id);
    if (prev && prev.id !== 'calm') assert.notEqual(ev.id, prev.id);
    prev = ev;
  }
  assert.deepEqual(market.offersOfSlot(5000, 1), market.offersOfSlot(5000, 1));
  assert.equal(market.offersOfSlot(5000, 1).length, 3);
  assert.equal(market.offersOfSlot(5000, 5).length, 4);
  assert.equal(market.offersOfSlot(5000, 10).length, 5);
  assert.notDeepEqual(market.offersOfSlot(5000, 1).map((o) => o.id), market.offersOfSlot(5001, 1).map((o) => o.id));
  // a merchant pack is never cheaper than what the market pays for the same goods (no buy-cheap-sell-dear loop)
  for (let s = 2000; s < 2200; s++) {
    for (const o of market.offersOfSlot(s, 15).filter((x) => x.kind === 'pack')) {
      const [id] = Object.keys(o.reward.items), [res, tier] = id.split('_');
      const units = { 2: 5000, 3: 20000 }[tier], ev = market.eventOfSlot(s);
      const marketPays = units * market.MARKET.basePrice[res] * (ev.mult[res] ?? 1) * market.MARKET.sellFactor(15);
      assert.ok(o.cost.coin > marketPays, `${o.id} costs ${o.cost.coin}, market pays ${marketPays}`);
    }
  }
});

test('selling lowers your price, buying back costs more than you got, splitting a trade gives no advantage', async () => {
  const a = await t.player('MktSeller');
  await withRes(a, { wood: 4000, iron: 40000, coin: 5000 });
  const before = (await state(a)).market.prices.wood;
  const sold = await api('POST', '/api/game/market/trade', a.token, { mode: 'sell', res: 'wood', amount: 4000 });
  assert.equal(sold.status, 201);
  const got = sold.json.resources.coin - 5000;
  assert.ok(got > 0);
  assert.equal(sold.json.resources.wood, 0);
  assert.ok(sold.json.market.prices.wood.mid < before.mid, 'the price fell');
  assert.equal(sold.json.market.prices.iron.pressure, 0, 'other resources are not touched');
  // buying the same wood back costs more than the coins we got
  const back = await api('POST', '/api/game/market/trade', a.token, { mode: 'buy', res: 'wood', amount: 4000 });
  assert.equal(back.status, 201);
  assert.ok(5000 - back.json.resources.coin + got < 0 || back.json.resources.coin < 5000, 'round trip loses coins');
  assert.equal(back.json.resources.wood, 4000);

  // splitting: sell 5000 in one go vs 10 x 500 (fresh players, same start)
  const one = await t.player('MktOne'), many = await t.player('MktMany');
  await withRes(one, { wood: 5000 }); await withRes(many, { wood: 5000 });
  await api('POST', '/api/game/market/trade', one.token, { mode: 'sell', res: 'wood', amount: 5000 });
  for (let i = 0; i < 10; i++) await api('POST', '/api/game/market/trade', many.token, { mode: 'sell', res: 'wood', amount: 500 });
  const c1 = (await resOf(one)).coin, c2 = (await resOf(many)).coin;
  assert.ok(Math.abs(c1 - c2) <= 10, `one trade ${c1} vs ten trades ${c2}`);
});

test('quote matches the trade; swap, limits and errors', async () => {
  const a = await t.player('MktSwap');
  await withRes(a, { stone: 30000, iron: 0, food: 0, coin: 0 });
  const q = await api('GET', '/api/game/market/quote?mode=swap&res=stone&to=iron&amount=10000', a.token);
  assert.equal(q.status, 200);
  assert.ok(q.json.get.iron > 0);
  const tr = await api('POST', '/api/game/market/trade', a.token, { mode: 'swap', res: 'stone', to: 'iron', amount: 10000 });
  assert.equal(tr.status, 201);
  assert.equal(tr.json.resources.iron, q.json.get.iron);
  assert.equal(tr.json.resources.stone, 20000);
  assert.equal(tr.json.resources.coin, 0, 'a swap never hands out coins');
  // errors
  assert.equal((await api('POST', '/api/game/market/trade', a.token, { mode: 'sell', res: 'gold', amount: 500 })).status, 400);
  assert.equal((await api('POST', '/api/game/market/trade', a.token, { mode: 'sell', res: 'stone', amount: 5 })).json.error, 'bad_amount');
  assert.equal((await api('POST', '/api/game/market/trade', a.token, { mode: 'sell', res: 'food', amount: 1000 })).json.code, 'not_enough_resources');
  assert.equal((await api('POST', '/api/game/market/trade', a.token, { mode: 'swap', res: 'stone', to: 'stone', amount: 1000 })).status, 400);
  assert.equal((await api('POST', '/api/game/market/trade', a.token, { mode: 'buy', res: 'wood', amount: 1000 })).json.code, 'not_enough_resources');
});

test('the NPC market pays only so many coins per day, and a huge sale is refused until the price recovers', async () => {
  const a = await t.player('MktCap');
  await withRes(a, { iron: 400000 });
  const huge = await api('POST', '/api/game/market/trade', a.token, { mode: 'sell', res: 'iron', amount: 100000 });
  assert.equal(huge.status, 409);
  assert.equal(huge.json.code, 'saturated');
  let paid = 0, last;
  for (let i = 0; i < 40 && paid < 2500; i++) {
    last = await api('POST', '/api/game/market/trade', a.token, { mode: 'sell', res: 'iron', amount: 6000 });
    if (last.status !== 201) break;
    paid = last.json.resources.coin;
  }
  assert.equal(last.status, 409);
  assert.ok(['daily_limit', 'saturated'].includes(last.json.code));
  assert.ok(paid <= market.MARKET.dailyCoinIntake(1));
});

test('merchant: buy a pack once per slot, not without coins, and an old offer is gone', async () => {
  const a = await t.player('MktMerchant');
  await withRes(a, { coin: 0 });
  const s0 = (await state(a)).market.merchant;
  assert.equal(s0.offers.length, 3);
  const o = s0.offers.find((x) => x.cost.coin) || s0.offers[0];
  assert.equal((await api('POST', '/api/game/market/merchant', a.token, { offerId: o.id })).json.code, 'not_enough_resources');
  await withRes(a, { coin: 100000, food: 100000, wood: 100000, stone: 100000, iron: 100000 });
  const buy = await api('POST', '/api/game/market/merchant', a.token, { offerId: o.id });
  assert.equal(buy.status, 201);
  const got = buy.json.market.merchant.offers.find((x) => x.id === o.id);
  assert.equal(got.bought, 1);
  if (o.stock === 1) assert.equal((await api('POST', '/api/game/market/merchant', a.token, { offerId: o.id })).json.code, 'sold_out');
  assert.equal((await api('POST', '/api/game/market/merchant', a.token, { offerId: '1:pack_wood_2' })).json.code, 'offer_gone');
  // the reward arrived (item or coins)
  const items = buy.json.items;
  if (o.reward.items) for (const [id, n] of Object.entries(o.reward.items)) assert.ok((items[id] || 0) >= n);
});

test('alliance trade: only allies, 25% tax, daily caps, no coins, receiver warehouse', async () => {
  const a = await t.player('TradeA'), b = await t.player('TradeB'), c = await t.player('TradeStranger');
  await withRes(a, { wood: 50000, coin: 500 }); await withRes(b, { wood: 0 }); await withRes(c, {});
  assert.equal((await api('POST', '/api/game/market/ally', a.token, { playerId: b.id, res: 'wood', amount: 1000 })).json.code, 'not_ally');
  const made = await api('POST', '/api/alliance', a.token, { name: 'Traders', tag: 'TRD' });
  await api('POST', '/api/alliance/join', b.token, { allianceId: made.json.alliance.id });
  assert.equal((await api('POST', '/api/game/market/ally', a.token, { playerId: c.id, res: 'wood', amount: 1000 })).json.code, 'not_ally');
  assert.equal((await api('POST', '/api/game/market/ally', a.token, { playerId: b.id, res: 'coin', amount: 1000 })).status, 400);
  assert.equal((await api('POST', '/api/game/market/ally', a.token, { playerId: b.id, res: 'wood', amount: 100 })).json.code, 'bad_amount');

  const ok = await api('POST', '/api/game/market/ally', a.token, { playerId: b.id, res: 'wood', amount: 4000 });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.resources.wood, 46000);
  assert.equal((await resOf(b)).wood, 3000, '4000 sent, 25% tax = 1000 destroyed');
  assert.equal(ok.json.market.ally.log[0].tax, 1000);
  assert.equal((await state(b)).market.ally.log[0].dir, 'recv');

  // the daily send cap (level 1 = 1200 coin-value = 15000 wood): 4000 sent so far (320), so 12000 more is too much
  const over = await api('POST', '/api/game/market/ally', a.token, { playerId: b.id, res: 'wood', amount: 12000 });
  assert.equal(over.status, 409);
  assert.equal(over.json.code, 'daily_limit');
});

test('items: sell and buy for coins at fixed prices, shields are sell-only, no profit loop with the merchant', async () => {
  const a = await t.player('MktItems');
  await withRes(a, { coin: 1000 });
  const st = await state(a);
  const have = st.items.boots_1 || 0;
  assert.ok(have > 0, 'starter boots');
  const row = st.market.items.find((i) => i.id === 'boots_1');
  assert.ok(row.buy > row.sell);
  const sold = await api('POST', '/api/game/market/item', a.token, { mode: 'sell', item: 'boots_1', count: 1 });
  assert.equal(sold.status, 201);
  assert.equal(sold.json.resources.coin, 1000 + row.sell);
  assert.equal(sold.json.items.boots_1, have - 1);
  const bought = await api('POST', '/api/game/market/item', a.token, { mode: 'buy', item: 'boots_1', count: 2 });
  assert.equal(bought.status, 201);
  assert.equal(bought.json.items.boots_1, have + 1);
  assert.equal(bought.json.resources.coin, 1000 + row.sell - 2 * row.buy);
  assert.equal((await api('POST', '/api/game/market/item', a.token, { mode: 'buy', item: 'shield_2', count: 1 })).json.code, 'bad_item');
  assert.equal((await api('POST', '/api/game/market/item', a.token, { mode: 'sell', item: 'tp_world', count: 50 })).json.code, 'not_enough_items');
  assert.equal((await api('POST', '/api/game/market/item', a.token, { mode: 'sell', item: 'gold', count: 1 })).json.code, 'bad_item');
  for (let s = 3000; s < 3100; s++) for (const o of market.offersOfSlot(s, 15).filter((x) => x.kind === 'item')) {
    const [id] = Object.keys(o.reward.items);
    assert.ok(o.cost.coin > Math.floor({ shield_1: 120, shield_2: 400, shield_3: 1100, boots_1: 90, boots_2: 200, tp_province: 900, tp_world: 2600 }[id] * market.itemSellFactor(15)));
  }
});
