/**
 * ShieldDome: the glass dome drawn over anything that cannot be attacked right now
 * (shielded / protected castles, provinces and towers outside their fight window).
 *
 * The dome picture is drawn in TWO layers so it sits correctly around the building:
 *   - BACK  : the whole picture, drawn BEHIND the building. This holds everything that is on the far
 *             side of the building: the inner fence band, the back of the glass, the highlight.
 *   - FRONT : the same picture with the strip of the fence band rubbed out (softly), drawn IN FRONT of the building:
 *             the glass over the roofs and the near side (front of the stone ring, front glass edge).
 * Before, the whole picture was one layer in front of the building, so the far side of the fence band
 * was painted on top of the castle's roofs.
 */
export const DOME_KEY = 'shield_dome';
export const DOME_FILE = '/assets/effects/shield-dome.png';
/** Where the centre of the dome's stone ring is inside the picture (0 = top, 1 = bottom). */
const ORIGIN_Y = 0.68;
/**
 * The fence band's far side lies in a narrow strip of the picture (0 = top, 1 = bottom). The FRONT picture is the same
 * dome with that strip rubbed out, and the rub fades in and out smoothly over BAND_FEATHER, so there is no hard edge
 * anywhere: the glass over the building just gets a little lighter around the strip. Measured on the in-game picture;
 * if a new dome picture is made, move BAND_TOP / BAND_BOTTOM to the top and bottom of the far side of the fence band.
 */
const BAND_TOP = 0.36;
const BAND_BOTTOM = 0.43;
const BAND_FEATHER = 0.05;
const FRONT_KEY = 'shield_dome_front';
/** How far behind the building's own depth the BACK layer is drawn (the selection ring is at -0.3, so it stays above). */
const BACK_OFFSET = 0.8;

/**
 * @param {number} width  normal width of the building under the dome
 * @param {number} height how far the building reaches above its ground point
 * @param {number} depth  depth of the FRONT layer (the building's depth + 0.4)
 * @returns an object with setVisible / setAlpha / destroy (same as one image), or null if the picture could not be loaded
 */
export function addDome(scene, x, y, width, height, depth) {
  if (!scene.textures.exists(DOME_KEY)) return null;
  const src = scene.textures.get(DOME_KEY).getSourceImage();
  // wide enough for the building, and tall enough to cover its roof (the dome rises ~0.5 x its width)
  const w = Math.max(width * 1.3, (height * 1.1) / 0.52);
  const make = (d) => scene.add.image(x, y, DOME_KEY).setOrigin(0.5, ORIGIN_Y).setScale(w / src.width).setDepth(d);

  const back = make(depth - BACK_OFFSET);
  if (!scene.textures.exists(FRONT_KEY)) {
    const tex = scene.textures.createCanvas(FRONT_KEY, src.width, src.height);
    const ctx = tex.getContext();
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'destination-out'; // rub out the strip, softly
    const g = ctx.createLinearGradient(0, 0, 0, src.height);
    const stop = (f, alpha) => g.addColorStop(Math.min(1, Math.max(0, f)), `rgba(0,0,0,${alpha})`);
    stop(0, 0); stop(BAND_TOP - BAND_FEATHER, 0); stop(BAND_TOP, 1); stop(BAND_BOTTOM, 1); stop(BAND_BOTTOM + BAND_FEATHER, 0); stop(1, 0);
    ctx.fillStyle = g; ctx.fillRect(0, 0, src.width, src.height);
    tex.refresh();
  }
  const front = scene.add.image(x, y, FRONT_KEY).setOrigin(0.5, ORIGIN_Y).setScale(w / src.width).setDepth(depth);

  const layers = [back, front];
  const dome = {
    layers,
    setVisible(v) { for (const l of layers) l.setVisible(v); return dome; },
    setAlpha(a) { for (const l of layers) l.setAlpha(a); return dome; },
    destroy() { for (const l of layers) l.destroy(); },
  };
  return dome;
}
