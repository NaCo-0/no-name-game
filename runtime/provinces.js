/**
 * provinces.js
 * ------------
 * Pure data: how the OUTER band of every civilization is divided into
 * provinces (ایالت), and what each province is called.
 *
 * The outer band is the area beyond the last mountain ring (ring 2, r = 150)
 * up to the end of the mountain walls (r = 290). Each civilization's band is a
 * 60-degree wedge that is split into PROVINCES_PER_CIV provinces. The split is
 * NOT into equal slices: it is an irregular, roughly equal-sized mosaic (see
 * ProvinceMap.js). Names are listed in the order of the provinces' index
 * (province 0 = innermost-left ... province 14 = outermost-right).
 */

export const PROVINCES_PER_CIV = 15;

export const PROVINCE_CONFIG = {
  /** Band limits in tiles from the map centre (ring 2 sits at r = 150). */
  innerRadiusTiles: 150,
  outerRadiusTiles: 290,
  /** Seed for the layout. Change it to get a different mosaic. */
  seed: 20261014,
  /** Seed lattice inside one wedge: radial rows x angular columns (rows*cols = PROVINCES_PER_CIV). */
  rows: 3,
  cols: 5,
  /** 0 = regular lattice, 1 = fully random positions inside their cells. */
  jitter: 0.8,
  /** Province sizes differ by up to +-sizeVariation of the average (0.2 = about 1.5x between smallest and biggest). */
  sizeVariation: 0.2,
  balanceIterations: 40,
  /** Lloyd relaxation passes before balancing (nicer seed positions). */
  relaxIterations: 1,
  /** How far (tiles) the borders wobble, and how large (tiles) the wobble waves are. */
  warpAmplitude: 5,
  warpScale: 22,
  /** Capital buildings: how wide they are drawn at zoom 1, and the tiles they block. */
  capitalDisplayWidth: 300,
  capitalFootprintRadiusTiles: 1.8,
  /**
   * LAYER 2 ("the ring"): the donut between the inner mountain ring (r = 50) and the last ring (r = 150).
   * Every civilization's wedge of it is split into `perCiv` provinces (6 civilizations x 3 = 18). Their building is LAYER_BUILDINGS.ring.
   */
  ring: { innerRadiusTiles: 55, outerRadiusTiles: 150, perCiv: 3, rows: 1, cols: 3, seedSalt: 0x5bd1e995 },
  /**
   * LAYER 3 ("the centre"): the neutral disc inside the inner ring. One GATE TOWER on each of the 6 entrances of the inner ring
   * (they sit at the centres of the civilization wedges) and one CITADEL in the middle.
   * The disc is cut into 6 sectors (one per entrance, each holds its tower) around a round middle province.
   */
  center: { radiusTiles: 55, citadelRadiusTiles: 20, towerCount: 6, firstTowerAngleDeg: 30, towerRadiusTiles: 38 },
  /** Faint outline. */
  lineColor: 0xffffff,
  lineAlpha: 0.3,
  lineWidth: 2.5,
};

/**
 * The central building of a province, one image per civilization
 * (public/assets/provinces/<file>, 600 px wide). `anchorY` = where the centre of
 * the building's ground sits inside the image (0 = top, 1 = bottom).
 */
export const PROVINCE_BUILDINGS = {
  persia: { file: 'persia.png', anchorY: 0.758 },
  mongol: { file: 'mongol.png', anchorY: 0.754 },
  arab: { file: 'arab.png', anchorY: 0.754 },
  japan: { file: 'japan.png', anchorY: 0.759 },
  rome: { file: 'rome.png', anchorY: 0.707 },
  viking: { file: 'viking.png', anchorY: 0.758 },
};

/**
 * Buildings of the two inner layers (public/assets/provinces/<file>). displayWidth = how wide the picture is drawn at zoom 1,
 * anchorY = where the centre of the ground sits inside the picture (0 = top, 1 = bottom), footprint = tiles that get blocked.
 */
export const LAYER_BUILDINGS = {
  ring: { file: 'ring_castle.png', anchorY: 0.68, displayWidth: 380, footprint: 2.4 },
  tower: { file: 'gate_tower.png', anchorY: 0.8, displayWidth: 190, footprint: 1.8 },
  center: { file: 'central_citadel.png', anchorY: 0.68, displayWidth: 600, footprint: 4.5 },
};

/** The 3 provinces of every civilization's ring wedge, from the left (clockwise) to the right. Exactly 3 each. */
export const RING_NAMES = {
  persia: ['Ecbatana', 'Persepolis', 'Pasargadae'],
  mongol: ['Karakorum', 'Avarga', 'Shangdu'],
  arab: ['Mecca', 'Medina', 'Sana'],
  japan: ['Kyoto', 'Nara', 'Edo'],
  rome: ['Roma', 'Ravenna', 'Mediolanum'],
  viking: ['Uppsala', 'Hedeby', 'Nidaros'],
};
/** The six gate towers, in the order of the inner-ring entrances (the first one stands on the Persian wedge's entrance), and the citadel. */
export const TOWER_NAMES = ['Gate of Persia', 'Gate of the Steppe', 'Gate of Arabia', 'Gate of Japan', 'Gate of Rome', 'Gate of the North'];
export const CITADEL_NAME = 'The Grand Citadel';

/** Province names per civilization id (see civilizations.js). Exactly 15 each. */
export const PROVINCE_NAMES = {
  persia: ['Pars', 'Media', 'Elam', 'Parthia', 'Khorasan', 'Sogdiana', 'Bactria', 'Hyrcania', 'Carmania', 'Gedrosia', 'Arachosia', 'Susiana', 'Azerbaijan', 'Isfahan', 'Tabaristan'],
  mongol: ['Khentii', 'Onon', 'Kherlen', 'Orkhon', 'Selenge', 'Tuul', 'Khangai', 'Altai', 'Gobi', 'Khovsgol', 'Kharkhorin', 'Burkhan Khaldun', 'Naiman', 'Kereit', 'Merkit'],
  arab: ['Hejaz', 'Najd', 'Asir', 'Yemen', 'Hadramawt', 'Oman', 'Bahrain', 'Al-Ahsa', 'Tihama', 'Hail', 'Jawf', 'Tabuk', 'Najran', 'Mahra', 'Dhofar'],
  japan: ['Yamato', 'Yamashiro', 'Settsu', 'Owari', 'Mikawa', 'Echigo', 'Kai', 'Shinano', 'Musashi', 'Sagami', 'Tosa', 'Satsuma', 'Aki', 'Dewa', 'Izumo'],
  rome: ['Latium', 'Etruria', 'Campania', 'Umbria', 'Apulia', 'Sicilia', 'Sardinia', 'Liguria', 'Gallia', 'Hispania', 'Britannia', 'Dacia', 'Macedonia', 'Aegyptus', 'Africa'],
  viking: ['Jutland', 'Zealand', 'Skåne', 'Götaland', 'Svealand', 'Uppland', 'Gotland', 'Vestfold', 'Rogaland', 'Hordaland', 'Trøndelag', 'Hålogaland', 'Orkney', 'Danelaw', 'Vinland'],
};

/**
 * What a province from buildProvinces() is called and which building / strength it has (pure: the server and the client agree).
 * civId is 'center' for the gate towers and the citadel; tier decides how strong the NPC garrison is (see conquest.js garrisonFor).
 */
export function describeProvince(p, civs) {
  if (p.layer === 'tower') return { civId: 'center', name: TOWER_NAMES[p.local] ?? `Gate ${p.local + 1}`, tier: 22, building: 'tower' };
  if (p.layer === 'center') return { civId: 'center', name: CITADEL_NAME, tier: 30, building: 'center' };
  const civ = civs[p.civIndex];
  if (p.layer === 'ring') return { civId: civ.id, name: RING_NAMES[civ.id]?.[p.local] ?? `${civ.name} Heartland ${p.local + 1}`, tier: 16 + p.local * 2, building: 'ring' };
  return { civId: civ.id, name: PROVINCE_NAMES[civ.id]?.[p.local] ?? `${civ.name} ${p.local + 1}`, tier: p.local, building: null };
}
