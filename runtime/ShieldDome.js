/**
 * ShieldDome: the glass dome drawn over anything that cannot be attacked right now
 * (shielded / protected castles, provinces and towers outside their fight window).
 *
 * The dome picture is drawn in TWO layers so it sits correctly around the building:
 *   - BACK  : the whole picture, drawn BEHIND the building. This holds everything that is on the far
 *             side of the building: the inner fence band, the back of the glass, the highlight.
 *   - FRONT : only the lower part of the same picture, drawn IN FRONT of the building. This holds
 *             the near side: the front of the stone ring and the front glass edge.
 * Before, the whole picture was one layer in front of the building, so the far side of the fence band
 * was painted on top of the castle's roofs.
 */
export const DOME_KEY = 'shield_dome';
export const DOME_FILE = '/assets/effects/shield-dome.png';
/** Where the centre of the dome's stone ring is inside the picture (0 = top, 1 = bottom). */
const ORIGIN_Y = 0.68;
/**
 * Where the FRONT layer starts (0 = top of the picture, 1 = bottom). Everything above this line is only
 * drawn behind the building. Measured on the in-game picture: the far side of the fence band ends
 * at about 0.43 of the picture's height. If a new dome picture is made, move this line so that it
 * is just below the far side of the fence band.
 */
const FRONT_FROM = 0.43;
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
  const front = make(depth);
  // keep only the lower part; a cropped image stays exactly where the whole picture would be
  const cut = Math.round(src.height * FRONT_FROM);
  front.setCrop(0, cut, src.width, src.height - cut);

  const layers = [back, front];
  const dome = {
    layers,
    setVisible(v) { for (const l of layers) l.setVisible(v); return dome; },
    setAlpha(a) { for (const l of layers) l.setAlpha(a); return dome; },
    setPosition(px, py) { for (const l of layers) l.setPosition(px, py); return dome; },
    destroy() { for (const l of layers) l.destroy(); },
  };
  return dome;
}
