/**
 * ShieldDome: the glass dome drawn over anything that cannot be attacked right now
 * (shielded / protected castles, provinces and towers outside their fight window).
 */
export const DOME_KEY = 'shield_dome';
export const DOME_FILE = '/assets/effects/shield-dome.png';
/** Where the centre of the dome's stone ring is inside the picture (0 = top, 1 = bottom). */
const ORIGIN_Y = 0.68;

/**
 * @param {number} width  normal width of the building under the dome
 * @param {number} height how far the building reaches above its ground point
 * @returns the dome image, or null if the picture could not be loaded
 */
export function addDome(scene, x, y, width, height, depth) {
  if (!scene.textures.exists(DOME_KEY)) return null;
  const src = scene.textures.get(DOME_KEY).getSourceImage();
  // wide enough for the building, and tall enough to cover its roof (the dome rises ~0.5 x its width)
  const w = Math.max(width * 1.3, (height * 1.1) / 0.52);
  return scene.add.image(x, y, DOME_KEY).setOrigin(0.5, ORIGIN_Y).setScale(w / src.width).setDepth(depth);
}
