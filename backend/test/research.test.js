import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/research.js';
import * as eco from '../src/economy.js';
import * as C from '../src/battleConfig.js';
import { simulate } from '../src/battle.js';
import * as market from '../src/market.js';

const fresh = () => eco.initState({}, 'persian', Date.now());
const withLevels = (levels) => { const d = fresh(); d.research = { persian: { levels, current: null } }; return d; };

test('the tree: 2 tabs x 5 layers, every prerequisite exists and sits in an earlier row', () => {
  assert.equal(R.TECHS.length, 30);
  const by = Object.fromEntries(R.TECHS.map((t) => [t.id, t]));
  for (const t of R.TECHS) {
    assert.ok(R.BRANCHES.includes(t.branch));
    assert.ok(t.layer >= 1 && t.layer <= 5);
    for (const [rid, lv] of Object.entries(t.requires)) {
      assert.ok(by[rid], `${t.id} needs ${rid}`);
      assert.equal(by[rid].branch, t.branch);
      assert.ok(by[rid].tier < t.tier, `${rid} must be above ${t.id}`);
      assert.ok(lv >= 1 && lv <= by[rid].max);
      assert.ok(by[rid].layer <= t.layer);
    }
  }
  for (const b of R.BRANCHES) for (let layer = 1; layer <= 5; layer++) assert.ok(R.TECHS.some((t) => t.branch === b && t.layer === layer));
  assert.deepEqual(R.LAYER_CENTER.economy, [1, 4, 7, 11, 15]);
  assert.deepEqual(R.LAYER_CENTER.military, [1, 5, 8, 12, 15]);
});

test('studying: prerequisites and Research Center level are checked', () => {
  const d = fresh(); d.resources.persian = { food: 1e9, wood: 1e9, stone: 1e9, iron: 1e9, coin: 0 };
  assert.throws(() => R.startResearch(d, 'persian', 'farming', 1, 0, 1), (e) => e.extra.code === 'requires');
  R.startResearch(d, 'persian', 'management', 1, 0, 1);
  assert.equal(d.research.persian.current.id, 'management');
  d.research.persian.current = null; d.research.persian.levels = { management: 1, farming: 3, forestry: 3 };
  assert.throws(() => R.startResearch(d, 'persian', 'mining', 3, 0, 1), (e) => e.extra.code === 'center_level' && e.extra.need === 4); // layer 2 needs Center 4
  R.startResearch(d, 'persian', 'mining', 4, 0, 1);
  d.research.persian.current = null;
  assert.throws(() => R.startResearch(d, 'persian', 'swordsmanship', 15, 0, 1), (e) => e.extra.code === 'requires');
  d.research.persian.levels.management = 5;
  assert.throws(() => R.startResearch(d, 'persian', 'management', 15, 0, 1), (e) => e.extra.code === 'max_level');
});

test('bonuses: global, per class, and research speed shortens research', () => {
  const d = withLevels({ management: 5, modern_architecture: 10, empire_economy: 5, swordsmanship: 5, battle_riding: 4, forced_march: 5, discipline: 5, grand_strategy: 5 });
  const b = R.bonuses(d, 'persian');
  assert.ok(Math.abs(b.build - (0.15 + 0.20 + 0.20)) < 1e-9);
  assert.ok(Math.abs(b.research - 0.20) < 1e-9);
  assert.ok(Math.abs(b.move - 0.15) < 1e-9);
  assert.ok(Math.abs(b.atk - (0.10 + 0.15)) < 1e-9);
  assert.ok(Math.abs(b.cls.sword.atk - 0.15) < 1e-9 && Math.abs(b.cls.sword.hp - 0.15) < 1e-9);
  assert.ok(Math.abs(b.cls.cav.speed - 0.12) < 1e-9);
  assert.equal(R.classBonus(b, 'sword', 'atk').toFixed(2), '0.40');
  assert.equal(R.classBonus(b, 'archer', 'atk').toFixed(2), '0.25');
  assert.ok(Math.abs(R.asDefender(withLevels({ city_fortifications: 10 }) && R.bonuses(withLevels({ city_fortifications: 10 }), 'persian')).def - 0.30) < 1e-9);
  // research speed: 20% faster = time / 1.2
  const base = R.researchView(fresh(), 'persian', 15, 1).techs.find((t) => t.id === 'forestry').next.seconds;
  const fast = R.researchView(d, 'persian', 15, 1).techs.find((t) => t.id === 'forestry').next.seconds;
  assert.ok(Math.abs(base / fast - 1.2) < 1e-9);
});

test('economy effects: production, warehouse, safe loot, march capacity', () => {
  const d = withLevels({ farming: 5, mass_production: 10, warehousing: 5, fortified_warehouses: 10, secret_vault: 5, field_command: 5 });
  const bonus = R.bonuses(d, 'persian');
  assert.ok(Math.abs(bonus.food - 0.20) < 1e-9 && Math.abs(bonus.prod - 0.30) < 1e-9);
  const plain = fresh();
  assert.ok(eco.storageOf(d, 'persian') > eco.storageOf(plain, 'persian') * 1.6); // +25% +40%
  assert.equal(eco.marchCapacity(plain, 'persian'), 1000);
  assert.equal(eco.marchCapacity(d, 'persian'), 1250);
});

test('army speed in tiles per second: weighted average of the troops, research on top', () => {
  assert.equal(C.unitStats('cavalry').speed, 3.5);
  assert.equal(C.unitStats('spearman').speed, 2.0);
  assert.equal(C.armySpeed({ spearman: 100, cavalry: 100 }), 2.75);          // (100*2.0 + 100*3.5) / 200
  assert.equal(C.armySpeed({ spearman: 300, cavalry: 100 }), 2.375);         // many slow troops drag the army down
  assert.equal(C.armySpeed({}), C.DEFAULT_SPEED);
  assert.equal(C.armySpeed({ ghost: 5 }), C.DEFAULT_SPEED);
  const b = { move: 0.1, cls: { cav: { speed: 0.2 } } };
  assert.ok(Math.abs(C.armySpeed({ spearman: 100, cavalry: 100 }, b) - (100 * 2.0 * 1.1 + 100 * 3.5 * 1.3) / 200) < 1e-9);
  // a rally passes every donor with their own research
  assert.ok(Math.abs(C.armySpeed([[{ spearman: 100 }, { move: 0.5 }], [{ spearman: 100 }, {}]]) - 2.5) < 1e-9);
  assert.ok(C.publicConfig().stats.cavalry.speed === 3.5);
});

test('battle: a class bonus only helps that class', () => {
  const lay = { formation: 'wedge', slots: { S1: { swordsman: 60 }, S2: {}, S3: {}, S4: {} } };
  const foe = { formation: 'wedge', slots: { S1: { spearman: 400 }, S2: {}, S3: {}, S4: {} } };
  const plain = simulate(lay, foe, { att: {}, def: {} });
  const sword = simulate(lay, foe, { att: { cls: { sword: { atk: 0.5 } } }, def: {} });
  const archer = simulate(lay, foe, { att: { cls: { archer: { atk: 0.5 } } }, def: {} });
  const total = (r) => Object.values(r.defenderLosses).reduce((a, n) => a + n, 0);
  assert.ok(total(sword) > total(plain));
  assert.equal(total(archer), total(plain));
  const tough = simulate(lay, foe, { att: {}, def: { cls: { spear: { def: 0.5, hp: 0.5 } } } });
  assert.ok(total(tough) < total(plain));
});

test('market research: Bargaining narrows the spread and the alliance tax, Great Caravans widens the limits', () => {
  const plain = market.terms(fresh(), 'persian'), d = withLevels({ bargaining: 5, great_caravans: 5 }), t = market.terms(d, 'persian');
  assert.ok(market.MARKET.sellFactor(t) > market.MARKET.sellFactor(plain));
  assert.ok(market.MARKET.buyFactor(t) < market.MARKET.buyFactor(plain));
  assert.ok(Math.abs(market.allyTaxRate(d, 'persian') - 0.15) < 1e-9);
  assert.equal(market.allyTaxRate(fresh(), 'persian'), 0.25);
  assert.equal(market.MARKET.dailyCoinIntake(t), Math.round(market.MARKET.dailyCoinIntake(plain) * 1.25));
  assert.ok(market.allyCap(d, 'persian') > market.allyCap(fresh(), 'persian'));
  // still never a profit: merchant packs cost more than the market pays, at the best possible terms
  const best = { lvl: 15, fee: 0.10, cap: 0 };
  for (let s = 2000; s < 2100; s++) for (const o of market.offersOfSlot(s, 15).filter((x) => x.kind === 'pack')) {
    const [id] = Object.keys(o.reward.items), [res, tier] = id.split('_'), units = { 2: 5000, 3: 20000 }[tier], ev = market.eventOfSlot(s);
    assert.ok(o.cost.coin > units * market.MARKET.basePrice[res] * (ev.mult[res] ?? 1) * market.MARKET.sellFactor(best));
  }
});
