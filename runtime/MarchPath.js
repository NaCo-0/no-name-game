/**
 * MarchPath
 * ---------
 * Where an army walks. Armies never cross mountains: the road goes AROUND every blocked tile of the baked map's
 * collision grid. Pure logic (no Phaser, no DOM) and fully deterministic, so the SERVER (march time) and the
 * CLIENT (the little soldiers on the map) get exactly the same road from the same map.
 *
 *   const router = createRouter({ width, height, blocked });   // blocked: Uint8Array, 1 = mountain (copy it BEFORE
 *                                                              // castle / province footprints are added to it)
 *   const road = router.route({ tileX, tileY }, { tileX, tileY });
 *   road.pts  -> [{ x, y }, ...]  corner points in tile coordinates (first = from, last = to)
 *   road.len  -> length in tiles
 *   router.pointAt(road, f)       -> { x, y, dx, dy } the spot f (0..1) of the way along the road, and the walking direction
 *   null      -> no road leads there (the target is walled in)
 *
 * How: A* on the tile grid (8 directions, no cutting corners), then the staircase is pulled tight into a few
 * straight legs with line-of-sight checks. The blocked tiles are thickened by `margin` tiles so an army does not
 * scrape along a mountain.
 */

const SQRT2 = Math.SQRT2;

export function createRouter({ width, height, blocked, margin = 1, cacheSize = 300 }) {
  const W = width, H = height, N = W * H;

  // ---- the walls, thickened by `margin` tiles (two passes of a 1-tile growth) -------------------------------------
  let solid = new Uint8Array(N);
  for (let i = 0; i < N; i++) solid[i] = blocked[i] ? 1 : 0;
  for (let pass = 0; pass < margin; pass++) {
    const next = solid.slice();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!solid[y * W + x]) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H) next[ny * W + nx] = 1;
        }
      }
    }
    solid = next;
  }
  const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !solid[y * W + x];

  /** The free tile nearest to (x, y) (castles, camps and province capitals can stand right at a wall). */
  function nearestFree(x, y, maxR = 14) {
    if (free(x, y)) return [x, y];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (!free(x + dx, y + dy)) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = [x + dx, y + dy]; }
      }
      if (best) return best;
    }
    return null;
  }

  /** Is the straight line between two tiles free of walls? (every tile the line touches is checked) */
  function clear(ax, ay, bx, by) {
    let x = ax, y = ay;
    const dx = Math.abs(bx - ax), dy = Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      if (!free(x, y)) return false;
      if (x === bx && y === by) return true;
      const e2 = 2 * err;
      let mx = false, my = false;
      if (e2 > -dy) { err -= dy; x += sx; mx = true; }
      if (e2 < dx) { err += dx; y += sy; my = true; }
      // a diagonal step must not squeeze between two wall tiles
      if (mx && my && (!free(x - sx, y) || !free(x, y - sy))) return false;
    }
  }

  // ---- A* ---------------------------------------------------------------------------------------------------------
  const gScore = new Float32Array(N);
  const parent = new Int32Array(N);
  const stamp = new Uint32Array(N);       // stamp[i] === gen -> gScore / parent of i belong to the current search
  const closed = new Uint32Array(N);
  let gen = 0;
  // binary heap of node indices ordered by f (kept in two parallel arrays)
  let heapI = new Int32Array(4096), heapF = new Float32Array(4096), heapN = 0;
  const hPush = (i, f) => {
    if (heapN === heapI.length) {
      const ni = new Int32Array(heapN * 2); ni.set(heapI); heapI = ni;
      const nf = new Float32Array(heapN * 2); nf.set(heapF); heapF = nf;
    }
    let k = heapN++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p] <= f) break;
      heapI[k] = heapI[p]; heapF[k] = heapF[p]; k = p;
    }
    heapI[k] = i; heapF[k] = f;
  };
  const hPop = () => {
    const top = heapI[0];
    heapN--;
    if (heapN > 0) {
      const i = heapI[heapN], f = heapF[heapN];
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= heapN) break;
        if (c + 1 < heapN && heapF[c + 1] < heapF[c]) c++;
        if (heapF[c] >= f) break;
        heapI[k] = heapI[c]; heapF[k] = heapF[c]; k = c;
      }
      heapI[k] = i; heapF[k] = f;
    }
    return top;
  };
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2]];

  /** Tile path (array of [x, y]) from s to g, or null when g can not be reached. */
  function search(sx, sy, gx, gy) {
    gen++;
    heapN = 0;
    const s = sy * W + sx, g = gy * W + gx;
    const h = (x, y) => { const dx = Math.abs(x - gx), dy = Math.abs(y - gy); return dx + dy + (SQRT2 - 2) * Math.min(dx, dy); };
    gScore[s] = 0; parent[s] = -1; stamp[s] = gen;
    hPush(s, h(sx, sy));
    while (heapN > 0) {
      const cur = hPop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      if (cur === g) {
        const out = [];
        for (let i = g; i !== -1; i = parent[i]) out.push([i % W, (i / W) | 0]);
        return out.reverse();
      }
      const cx = cur % W, cy = (cur / W) | 0, cg = gScore[cur];
      for (let k = 0; k < 8; k++) {
        const nx = cx + NB[k][0], ny = cy + NB[k][1];
        if (!free(nx, ny)) continue;
        if (k >= 4 && (!free(cx + NB[k][0], cy) || !free(cx, cy + NB[k][1]))) continue; // no cutting corners
        const ni = ny * W + nx;
        if (closed[ni] === gen) continue;
        const ng = cg + NB[k][2];
        if (stamp[ni] === gen && ng >= gScore[ni]) continue;
        stamp[ni] = gen; gScore[ni] = ng; parent[ni] = cur;
        hPush(ni, ng + h(nx, ny));
      }
    }
    return null;
  }

  /** Pulls a staircase tight: from every corner jump to the farthest corner that can still be seen. */
  function pull(path) {
    if (path.length <= 2) return path;
    const out = [path[0]];
    let a = 0;
    while (a < path.length - 1) {
      let b = path.length - 1;
      while (b > a + 1 && !clear(path[a][0], path[a][1], path[b][0], path[b][1])) b--;
      out.push(path[b]);
      a = b;
    }
    return out;
  }

  const lenOf = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return l; };

  const cache = new Map();
  function route(from, to) {
    const fx = from.tileX, fy = from.tileY, tx = to.tileX, ty = to.tileY;
    const key = `${Math.round(fx * 4)},${Math.round(fy * 4)}|${Math.round(tx * 4)},${Math.round(ty * 4)}`;
    if (cache.has(key)) { const r = cache.get(key); cache.delete(key); cache.set(key, r); return r; } // LRU: newest last
    const s = nearestFree(Math.floor(fx), Math.floor(fy)), g = nearestFree(Math.floor(tx), Math.floor(ty));
    let result = null;
    if (s && g) {
      let mid;
      if (s[0] === g[0] && s[1] === g[1]) mid = [];
      else if (clear(s[0], s[1], g[0], g[1])) mid = [];
      else {
        const found = search(s[0], s[1], g[0], g[1]);
        mid = found ? pull(found).slice(1, -1) : null;
      }
      if (mid) {
        const pts = [{ x: fx, y: fy }, ...mid.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 })), { x: tx, y: ty }];
        result = { pts, len: lenOf(pts) };
      }
    }
    cache.set(key, result);
    if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
    return result;
  }

  /** The spot `f` (0..1) of the way along a road, and the direction of the leg it is on. */
  function pointAt(road, f) {
    const pts = road.pts;
    let want = Math.max(0, Math.min(1, f)) * road.len;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y, l = Math.hypot(dx, dy);
      if (want <= l || i === pts.length - 1) {
        const t = l > 0 ? Math.min(1, want / l) : 0;
        return { x: pts[i - 1].x + dx * t, y: pts[i - 1].y + dy * t, dx: l > 0 ? dx / l : 1, dy: l > 0 ? dy / l : 0 };
      }
      want -= l;
    }
    const last = pts[pts.length - 1];
    return { x: last.x, y: last.y, dx: 1, dy: 0 };
  }

  return { route, pointAt, isFree: free, width: W, height: H };
}

/** Walking distance in tiles, or the straight-line distance when there is no router / no road (callers decide what a missing road means). */
export function roadLength(router, a, b) {
  const r = router ? router.route(a, b) : null;
  return r ? r.len : Math.hypot(a.tileX - b.tileX, a.tileY - b.tileY);
}
