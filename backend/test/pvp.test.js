import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './helpers.js';

test('castle march, survivor power, rollback and exactly one successful payout', async t => {
  const api = await boot();
  t.after(() => api.close());
  const { GameSave, Expedition } = await import('../src/models.js');
  const { powerOfSave } = await import('../src/economy.js');
  const { invalidate, ranking } = await import('../src/social/rankings.js');
  const attacker = await api.player('RiverKnight');
  const defender = await api.player('CastleLord');
  const save = player => GameSave.findOne({ where: { playerId: player.id } });
  async function seed(player, troops) {
    const row = await save(player);
    await row.update({ revision: 10, data: {
      ...row.data, army: { troops: { persian: troops }, queue: {} },
      resources: { persian: { food: 50000, wood: 50000, iron: 0, coin: 0, stone: 0 } },
    } });
  }
  await seed(attacker, { guard: 300 });
  await seed(defender, { spearman: 90 });
  const post = (path, body) => api.call('POST', '/api/game/' + path, { token: attacker.token, body });
  const sent = await post('attack-castle', { castleId: 'u_' + defender.id, troops: { guard: 300 }, baseVersion: 10 });
  assert.equal(sent.status, 201, JSON.stringify(sent.json));
  const march = await Expedition.findByPk(sent.json.expedition.id);
  const before = await save(attacker);
  assert.equal(before.data.army.troops.persian.guard ?? 0, 0);
  const initial = (await ranking(attacker)).mine.power;
  await march.update({ arriveAt: Date.now() - 2, returnAt: Date.now() - 1 });
  await api.world.resolveDue();
  await march.reload();
  const report = march.report;
  assert.equal(report.gone, false);
  assert.ok(report.loot.food > 0);
  assert.ok(report.losses.guard > 0);
  const defended = await save(defender);
  assert.ok((defended.data.army.troops.persian.spearman ?? 0) < 90);
  const expected = powerOfSave(before.data, before.culture, report.survivors).total;
  assert.ok(expected < initial);
  assert.equal((await ranking(attacker)).mine.power, expected);

  Expedition.addHook('afterBulkUpdate', 'simulateFailure', () => { throw Error('failed payout'); });
  try {
    await assert.rejects(api.world.claim(attacker), /failed payout/);
  } finally {
    Expedition.removeHook('afterBulkUpdate', 'simulateFailure');
  }
  assert.equal((await march.reload()).claimed, false);
  assert.deepEqual((await save(attacker)).data, before.data);
  assert.equal((await save(attacker)).revision, before.revision);
  const claims = await Promise.all([post('expeditions/claim', {}), post('expeditions/claim', {})]);
  assert.deepEqual(claims.map(r => r.status), [200, 200]);
  assert.equal(claims.flatMap(r => r.json.reports).length, 1);
  const after = await save(attacker);
  assert.equal(after.revision, before.revision + 1);
  assert.equal(after.data.army.troops.persian.guard, report.survivors.guard);
  assert.equal(after.data.resources.persian.food, before.data.resources.persian.food + report.loot.food);
  assert.equal((await ranking(attacker)).mine.power, expected);

  let fullReads = 0, scans = 0;
  GameSave.addHook('beforeFind', 'measurePowerReads', options => {
    scans++;
    if (options.attributes.includes('data')) fullReads++;
  });
  try {
    invalidate();
    await Promise.all([ranking(attacker), ranking(defender)]);
    assert.equal(scans, 1);
    assert.equal(fullReads, 0);
  } finally {
    GameSave.removeHook('beforeFind', 'measurePowerReads');
  }
});
