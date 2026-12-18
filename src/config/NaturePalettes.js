// Territory, sprite family, editor label, target width in world pixels, relative frequency.
const families = [
  ['persia', 'limestone', 'Limestone', 86, 4],
  ['persia', 'scrub', 'Dry scrub', 61, 4],
  ['persia', 'wheat', 'Wheat field', 146, 1, [3]],
  ['japan', 'bamboo', 'Bamboo', 90, 4],
  ['japan', 'moss', 'Mossy stones', 83, 4],
  ['japan', 'blossoms', 'Flowering bush', 68, 4],
  ['mongol', 'grass', 'Tall grass', 62, 4],
  ['mongol', 'boulders', 'Steppe rocks', 93, 4],
  ['mongol', 'sage', 'Steppe shrub', 57, 4],
  ['arab', 'dunes', 'Sand dunes', 118, 4],
  ['arab', 'oasis', 'Oasis', 177, 1],
  ['arab', 'sandstone', 'Sandstone', 87, 4],
  ['rome', 'vines', 'Grapevines', 134, 1],
  ['rome', 'farm', 'Farm plot', 142, 1],
  ['rome', 'myrtle', 'Mediterranean shrub', 66, 4],
  ['viking', 'snowstone', 'Snowy rocks', 93, 4],
  ['viking', 'log', 'Fallen log', 103, 4],
  ['viking', 'frost', 'Frozen shrubs', 66, 4],
];

export const natureAssets = families.flatMap(([civ, family, label, width, weight, variants = [1, 2, 3]]) =>
  variants.map(variant => ({
    key: `${civ}-${family}-${variant}`, civ, width, weight,
    name: `${label} ${variant}`,
  }))
);

export function naturePalette(civ, register) {
  const choices = natureAssets.filter(a => a.civ === civ).flatMap(asset =>
    Array(asset.weight).fill(register(asset))
  );
  return pick => choices[Math.floor(pick * choices.length)];
}
