/**
 * LabelPlate
 * ----------
 * The rounded name plates under castle / camp / province names, as a NineSlice instead of a Graphics.
 *
 * Why: Phaser re-tessellates every Graphics on every frame (each rounded corner is dozens of points), so ~170 plates
 * cost ~19k path commands per frame - a large share of a phone's frame time. Here each plate LOOK (colours, radius,
 * border) is drawn ONCE into a tiny texture, and a NineSlice stretches it to any size: all plates of the same colours
 * share one texture, so they also batch into one draw call.
 *
 *   const plate = addPlate(scene, { w, h, radius: 10, fill: 0x10131a, fillAlpha: 0.78, stripe: civ.color, stripeH: 7 });
 *   scene.add.container(0, 0, [plate, text]);   // origin = bottom-centre of the plate, like the old Graphics at (-w/2, -h)
 */

const PAD = 3; // room for the border stroke (and against bilinear bleed at the edge)

/**
 * @param {Phaser.Scene} scene
 * @param {object} o
 * @param {number} o.w @param {number} o.h  plate size (world px at scale 1)
 * @param {number} o.radius  corner radius
 * @param {number} o.fill @param {number} o.fillAlpha  body colour
 * @param {number} [o.stripe] @param {number} [o.stripeH]  coloured band along the top
 * @param {number} [o.border] @param {number} [o.borderWidth=3]  outline colour (none if omitted)
 * @returns {Phaser.GameObjects.NineSlice}
 */
export function addPlate(scene, o) {
  const r = o.radius;
  const stripeH = o.stripe != null ? o.stripeH || 0 : 0;
  const bw = o.border != null ? o.borderWidth ?? 3 : 0;
  const top = Math.max(r, stripeH) + PAD + 1; // the stripe lives entirely in the top slice: it is never stretched vertically
  const side = r + PAD + 1;
  const tw = side * 2 + 4;
  const th = top + side + 4;
  const key = `plate9_${r}_${o.fill}_${o.fillAlpha}_${stripeH ? o.stripe : '-'}_${stripeH}_${bw ? o.border : '-'}_${bw}`;
  if (!scene.textures.exists(key)) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    const bodyW = tw - PAD * 2, bodyH = th - PAD * 2;
    g.fillStyle(o.fill, o.fillAlpha);
    g.fillRoundedRect(PAD, PAD, bodyW, bodyH, r);
    if (stripeH) {
      g.fillStyle(o.stripe, 1);
      g.fillRoundedRect(PAD, PAD, bodyW, stripeH, { tl: r, tr: r, bl: 0, br: 0 });
    }
    if (bw) {
      g.lineStyle(bw, o.border, 1);
      g.strokeRoundedRect(PAD, PAD, bodyW, bodyH, r);
    }
    g.generateTexture(key, tw, th);
    g.destroy();
  }
  const w = o.w + PAD * 2, h = o.h + PAD * 2;
  const plate = scene.add.nineslice(0, 0, key, undefined, w, Math.max(h, top + side), side, side, top, side);
  // bottom-centre of the plate body (not of the padded texture) sits at (0, 0)
  return plate.setOrigin(0.5, (o.h + PAD) / plate.height);
}
