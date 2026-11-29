/**
 * CastShadow
 * ----------
 * The same ground shadow the map editor bakes for trees and mountains (the sprite's own silhouette projected onto the ground
 * by the map's light), but made at runtime, so castles, NPC camps and the province buildings get a shadow that matches
 * the baked objects: same direction, same softness. Every pixel at height h above the sprite's base point lands at
 * base + h * (dx, dy), an affine transform, so the whole shadow is ONE drawImage with a matrix.
 *
 * The silhouette is drawn at reduced size (the longest side is at most MAX_SIDE pixels): a blurred shadow does not need
 * more, and it keeps video memory small on phones. Results are cached per texture / anchor / light.
 */
export const DEFAULT_LIGHT = { dx: -0.4, dy: -0.6, blur: 2 }; // the editor's default light (EditorController.light)
const MAX_SIDE = 384;
const cache = new Map(); // id -> { key, originX, originY, k }

/**
 * @returns {{key:string, originX:number, originY:number, k:number}} texture key of the shadow, the origin (0..1) of the
 *   sprite's base point inside it, and k = how much bigger the shadow must be drawn than the sprite scale (1 / reduction).
 */
export function getCastShadow(scene, textureKey, anchorX, anchorY, light = DEFAULT_LIGHT, lift = 0.1, flipX = false) {
  const id = `${textureKey}|${anchorX.toFixed(3)}|${anchorY.toFixed(3)}|${flipX ? 1 : 0}|${lift.toFixed(3)}|${light.dx}|${light.dy}|${light.blur}`;
  const hit = cache.get(id);
  if (hit && scene.textures.exists(hit.key)) return hit;

  const src = scene.textures.get(textureKey).getSourceImage();
  const q = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
  const W = Math.max(1, Math.round(src.width * q)), H = Math.max(1, Math.round(src.height * q));
  const bx = (flipX ? 1 - anchorX : anchorX) * W, by = anchorY * H;
  const { dx, dy } = light;
  const gy = by - lift * H; // the line the shadow grows from (inside the footprint, not at the front corner)

  const sil = document.createElement('canvas');
  sil.width = W; sil.height = H;
  const sctx = sil.getContext('2d');
  if (flipX) { sctx.translate(W, 0); sctx.scale(-1, 1); }
  sctx.drawImage(src, 0, 0, W, H);
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.globalCompositeOperation = 'source-in';
  sctx.fillStyle = 'rgb(20,20,15)';
  sctx.fillRect(0, 0, W, H);

  const blur = light.blur * q;
  const e = dx * gy, f = gy + dy * gy;
  const pts = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => [x - dx * y + e, -dy * y + f]);
  const pad = Math.ceil(blur * 3) + 2;
  const minX = Math.min(...pts.map((p) => p[0])) - pad, maxX = Math.max(...pts.map((p) => p[0])) + pad;
  const minY = Math.min(...pts.map((p) => p[1])) - pad, maxY = Math.max(...pts.map((p) => p[1])) + pad;

  const out = document.createElement('canvas');
  out.width = Math.ceil(maxX - minX);
  out.height = Math.ceil(maxY - minY);
  const octx = out.getContext('2d');
  if (blur > 0) octx.filter = `blur(${blur}px)`;
  octx.setTransform(1, 0, -dx, -dy, e - minX, f - minY);
  octx.drawImage(sil, 0, 0);

  const key = `rt_cast_${cache.size}_${Math.random().toString(36).slice(2, 7)}`;
  scene.textures.addCanvas(key, out);
  const rec = { key, originX: (bx - minX) / out.width, originY: (by - minY) / out.height, k: 1 / q };
  cache.set(id, rec);
  return rec;
}
