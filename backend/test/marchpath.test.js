import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../../runtime/MarchPath.js';

// A 400 x 400 map with a long mountain wall down the middle (x = 196..203) and one gap in it (y = 300..320).
const W = 400, H = 400;
function wallMap() {
  const blocked = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) if (y < 300 || y > 320) for (let x = 196; x < 204; x++) blocked[y * W + x] = 1;
  return blocked;
}
const inWall = (b, p) => !!b[Math.floor(p.y) * W + Math.floor(p.x)];

test('an army walks through the gap, never through the mountain', () => {
  const blocked = wallMap(), r = createRouter({ width: W, height: H, blocked });
  const road = r.route({ tileX: 50, tileY: 50 }, { tileX: 350, tileY: 60 });
  assert.ok(road, 'there is a way round');
  assert.ok(road.len > Math.hypot(300, 10) * 1.5, 'the detour is much longer than the straight line');
  for (let i = 0; i <= 1000; i++) assert.equal(inWall(blocked, r.pointAt(road, i / 1000)), false, 'no step is inside a wall');
});

test('same side of the wall: straight line', () => {
  const r = createRouter({ width: W, height: H, blocked: wallMap() });
  const road = r.route({ tileX: 20, tileY: 20 }, { tileX: 150, tileY: 120 });
  assert.equal(road.pts.length, 2);
  assert.ok(Math.abs(road.len - Math.hypot(130, 100)) < 1e-6);
});

test('a target walled in on every side has no road', () => {
  const blocked = new Uint8Array(W * H);
  for (let y = 100; y <= 120; y++) for (let x = 300; x <= 320; x++) if (y === 100 || y === 120 || x === 300 || x === 320) blocked[y * W + x] = 1;
  const r = createRouter({ width: W, height: H, blocked });
  assert.equal(r.route({ tileX: 20, tileY: 20 }, { tileX: 310, tileY: 110 }), null);
});

test('a castle standing right at a wall is still reachable (its own tiles may be blocked)', () => {
  const r = createRouter({ width: W, height: H, blocked: wallMap() });
  assert.ok(r.route({ tileX: 20, tileY: 20 }, { tileX: 196.5, tileY: 100 }));
});

test('pointAt: 0 is the start, 1 is the end, and the road is deterministic', () => {
  const r1 = createRouter({ width: W, height: H, blocked: wallMap() }), r2 = createRouter({ width: W, height: H, blocked: wallMap() });
  const a = r1.route({ tileX: 50, tileY: 50 }, { tileX: 350, tileY: 60 }), b = r2.route({ tileX: 50, tileY: 50 }, { tileX: 350, tileY: 60 });
  assert.deepEqual(a, b);
  assert.deepEqual([r1.pointAt(a, 0).x, r1.pointAt(a, 0).y], [50, 50]);
  assert.deepEqual([r1.pointAt(a, 1).x, r1.pointAt(a, 1).y], [350, 60]);
});
