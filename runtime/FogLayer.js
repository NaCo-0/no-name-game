/**
 * FogLayer
 * --------
 * The inner layers of the world (the middle layer = the ring, and the central ring = gate towers + citadel) are hidden
 * by the same hand-painted clouds the map <-> city transition uses (public/assets/clouds/cloud_0..2.png) until their
 * gates open (see backend/src/social/season.js LAYER_OPENS).
 *
 *   preloadFog(scene)                              // in Scene.preload(): loads the three cloud pictures
 *   const fog = createFogLayer(scene, map, opts)   // after the BakedMap exists
 *   fog.setLayers({ ring: true, center: true })    // true = still hidden. Layers that open dissolve in a drift of clouds.
 *   fog.update()                                   // every frame: culling + a slow drift
 *   fog.isFog(gameObject)                          // is this what a pointer event hit? (taps on clouds do nothing)
 *   fog.hides(tileX, tileY)                        // is this tile under clouds right now?
 *
 * Fog is always one disc around the map centre: radius = the ring's outer edge while the ring is hidden, the
 * centre's edge while only the centre is hidden. The clouds sit on a jittered lattice; a soft pale disc underneath
 * guarantees there is never a gap.
 */
import Phaser from 'phaser';
import { PROVINCE_CONFIG } from './provinces.js';

const KEYS = ['fog_cloud_0', 'fog_cloud_1', 'fog_cloud_2'];
const DEPTH = 150000; // above castles (<= 100000) and province plates (99000), below the march overlay (200000)

export function preloadFog(scene, base = '/assets/clouds/') {
  KEYS.forEach((k, i) => { if (!scene.textures.exists(k)) scene.load.image(k, `${base}cloud_${i}.png`); });
}

function rng(seed) { // mulberry32: the same clouds on every device
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function createFogLayer(scene, map, opts = {}) {
  const grid = map.manifest.grid, tile = map.manifest.tile;
  const cx = grid.width / 2, cy = grid.height / 2;
  const ringR = (PROVINCE_CONFIG.innerRadiusTiles || 150) + 2;                       // the ring's outer edge (the last mountain wall)
  const centerR = ((PROVINCE_CONFIG.center && PROVINCE_CONFIG.center.radiusTiles) || 55) + 2; // the centre's edge (the inner mountain ring)
  const have = KEYS.every((k) => scene.textures.exists(k));
  const rand = rng(20261213);
  const toWorld = (tx, ty) => map.tileToWorld(tx, ty);

  const state = { ring: true, center: true };
  let radius = ringR;                      // current fog radius in tiles (0 = no fog)
  const sprites = [];                      // { s, bx, by, dist, phase, on }
  const bases = [];                        // pale discs [{ g, r }]

  // ---- a pale disc under the clouds (no gaps, ever) ------------------------------------------------------------
  const makeBase = (r) => {
    const g = scene.add.graphics().setDepth(DEPTH - 1);
    g.fillStyle(0xe9dcc6, 1);
    const pts = [];
    const inner = r * 0.9; // inside the cloud area: its edge never shows
    for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2; pts.push(toWorld(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner)); }
    g.fillPoints(pts, true);
    g.setAlpha(0.96);
    bases.push({ g, r });
  };

  // ---- the clouds -------------------------------------------------------------------------------------------------
  const build = () => {
    const unit = tile.width / 2;                                // world px of one tile along an iso axis
    const baseW = Math.max(1800, ringR * unit * 0.24);          // big clouds: about a quarter of the ring's radius wide
    const stepX = baseW * 0.5, stepY = baseW * 0.2;             // lattice in WORLD pixels (the iso map is flat on screen)
    const c = toWorld(cx, cy);
    // a disc of radius R tiles is an ellipse on screen: R*sqrt2 tile-halves wide, and half as tall
    const hx = ringR * unit * Math.SQRT2 * 1.03, hy = ringR * (tile.height / 2) * Math.SQRT2 * 1.03;
    let row = 0;
    for (let y = c.y - hy; y <= c.y + hy; y += stepY, row++) {
      for (let x = c.x - hx + (row % 2) * stepX * 0.5; x <= c.x + hx; x += stepX) {
        const bx = x + (rand() - 0.5) * stepX * 0.7, by = y + (rand() - 0.5) * stepY * 0.9;
        const t = map.worldToTile(bx, by);
        const dist = Math.hypot(t.x - cx, t.y - cy);
        if (dist > ringR) continue;
        const key = KEYS[rand() < 0.45 ? 0 : rand() < 0.7 ? 1 : 2];
        const tex = scene.textures.get(key).getSourceImage();
        const w = baseW * (key === KEYS[2] ? 0.6 : 0.95 + rand() * 0.5);
        const s = scene.add.image(bx, by, key).setDepth(DEPTH + (by - c.y) * 1e-6);
        s.setScale(w / tex.width).setFlipX(rand() < 0.5).setData('fog', true);
        s.setInteractive();                                    // a tap on clouds hits THEM, not the castle underneath
        sprites.push({ s, bx, by, dist, phase: rand() * 6.28, on: true });
      }
    }
    // draw lower clouds in front of higher ones
    sprites.sort((a, b) => a.by - b.by).forEach((o, i) => o.s.setDepth(DEPTH + i * 0.001));
    makeBase(ringR); makeBase(centerR);
  };
  if (have) build();

  // ---- opening ------------------------------------------------------------------------------------------------------
  const dissolve = (o, instant) => {
    o.on = false;
    o.s.disableInteractive();
    if (instant) { o.s.setVisible(false); return; }
    scene.tweens.add({ targets: o.s, alpha: 0, scale: o.s.scale * 1.18, x: o.bx + (o.bx - map.tileToWorld(cx, cy).x) * 0.04, duration: 2200, delay: Math.random() * 900, ease: 'Sine.easeIn', onComplete: () => o.s.setVisible(false) });
  };
  const setRadius = (r, instant) => {
    for (const o of sprites) if (o.on && o.dist > r) dissolve(o, instant);
    for (const b of bases) {
      const show = r > 0 && b.r >= r - 0.01 && b.r <= r + 0.01; // exactly the disc that matches the current radius
      if (!show && b.g.visible) {
        if (instant) b.g.setVisible(false);
        else scene.tweens.add({ targets: b.g, alpha: 0, duration: 2200, onComplete: () => b.g.setVisible(false) });
      }
      if (show) b.g.setVisible(true).setAlpha(0.96);
    }
    radius = r;
  };
  setRadius(ringR, true);

  let first = true;
  return {
    /** locked = { ring: bool, center: bool }; true = still hidden. The first call places the fog instantly, later ones dissolve it. */
    setLayers(locked) {
      state.ring = !!locked.ring; state.center = !!locked.center;
      const r = state.ring ? ringR : state.center ? centerR : 0;
      if (r === radius && !first) return;
      if (r > radius) return; // clouds never come back
      setRadius(r, first);
      first = false;
    },
    update() {
      if (!have || radius === 0) return;
      const view = scene.cameras.main.worldView, m = 900, t = scene.time.now / 1000;
      for (const o of sprites) {
        if (!o.on) continue;
        const vis = o.bx > view.x - m && o.bx < view.right + m && o.by > view.y - m && o.by < view.bottom + m;
        if (o.s.visible !== vis) o.s.setVisible(vis);
        if (vis) o.s.x = o.bx + Math.sin(t * 0.12 + o.phase) * 36;
      }
    },
    isFog: (obj) => !!(obj && obj.getData && obj.getData('fog')),
    hides(tx, ty) { return radius > 0 && Math.hypot(tx - cx, ty - cy) <= radius; },
    get active() { return radius > 0; },
    destroy() { sprites.forEach((o) => o.s.destroy()); bases.forEach((b) => b.g.destroy()); sprites.length = 0; bases.length = 0; },
  };
}
