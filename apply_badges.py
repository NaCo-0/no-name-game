# Run inside the project folder:  python apply_badges.py
# Uses the images in public/ui/mapbadge_*.png for the zoomed-out castle icons.
# Also includes the earlier city-icon edits, so it works whether or not apply_city_icons.py was run. Safe to run twice.
import sys

def edit(path, pairs):
    s = open(path, encoding="utf-8").read()
    for old, new, marker in pairs:
        if marker in s:
            continue
        if s.count(old) != 1:
            print("NOT FOUND in", path, ":", old[:70]); sys.exit(1)
        s = s.replace(old, new)
    open(path, "w", encoding="utf-8", newline="").write(s)

edit("runtime/MapIcons.js", [
    # --- (from apply_city_icons.py) code-drawn fallback symbols
    ("import Phaser from 'phaser';\n",
     "import Phaser from 'phaser';\nimport { drawCityGlyph } from './CityGlyphs.js';\n", "drawCityGlyph"),
    (" * @param {boolean} gold  the player's own castle: gold rim\n",
     " * @param {boolean} gold  the player's own castle: gold rim\n * @param {string} [civId]  civilization id, picks the city symbol (persia, mongol, arab, japan, rome, viking)\n",
     "@param {string} [civId]"),
    ("export function iconTexture(scene, kind, color, gold = false) {\n  const key = `mapicon_${kind}_${color.toString(16)}${gold ? '_gold' : ''}`;",
     "export function iconTexture(scene, kind, color, gold = false, civId = null) {\n  const key = `mapicon_${kind}_${color.toString(16)}${gold ? '_gold' : ''}${civId ? '_' + civId : ''}`;",
     "civId = null"),
    ("  if (kind === 'castle') {\n    // tower with three battlements and a door\n",
     "  if (kind === 'castle' && civId && drawCityGlyph(ctx, civId, hex(color))) {\n    // per-civilization city symbol (CityGlyphs.js)\n  } else if (kind === 'castle') {\n    // tower with three battlements and a door\n",
     "drawCityGlyph(ctx, civId"),
    # --- picture badges (public/ui/mapbadge_<civ>[_gold].png), loaded by CastleLayer
    ("  if (scene.textures.exists(key)) return key;\n",
     "  if (kind === 'castle' && civId) {   // picture badge, if CastleLayer loaded it\n    const badge = `mapbadge_${civId}${gold ? '_gold' : ''}`;\n    if (scene.textures.exists(badge)) return badge;\n  }\n  if (scene.textures.exists(key)) return key;\n",
     "const badge = `mapbadge_"),
])

edit("runtime/CastleLayer.js", [
    ("iconTexture(scene, 'castle', civ.color, !!c.isPlayer)",
     "iconTexture(scene, 'castle', civ.color, !!c.isPlayer, civ.id)", "!!c.isPlayer, civ.id)"),
    ("  /** Loads every civilization's castle image (skips ones already loaded). */\n  loadTextures() {",
     "  static badgeKey(civId, gold) {\n    return `mapbadge_${civId}${gold ? '_gold' : ''}`;\n  }\n\n  /** Loads every civilization's castle image (skips ones already loaded). */\n  loadTextures() {",
     "static badgeKey"),
    ("    if (!todo.length) return Promise.resolve();\n",
     "    // round badges for the zoomed-out map (public/ui/mapbadge_<civ>[_gold].png); if one is missing, MapIcons draws it in code\n"
     "    const badges = [];\n"
     "    for (const c of CIVILIZATIONS) for (const gold of [false, true]) {\n"
     "      const k = CastleLayer.badgeKey(c.id, gold);\n"
     "      if (!scene.textures.exists(k)) badges.push({ key: k, url: `./ui/mapbadge_${c.id}${gold ? '_gold' : ''}.png` });\n"
     "    }\n"
     "    if (!todo.length && !badges.length) return Promise.resolve();\n",
     "const badges = []"),
    ("      const onError = (file) => failed.push(file.key);\n",
     "      const onError = (file) => { if (!String(file.key).startsWith('mapbadge_')) failed.push(file.key); };\n",
     "startsWith('mapbadge_')"),
    ("      for (const c of todo) scene.load.image(CastleLayer.textureKey(c.id), this.assetBase + c.castle);\n",
     "      for (const c of todo) scene.load.image(CastleLayer.textureKey(c.id), this.assetBase + c.castle);\n      for (const b of badges) scene.load.image(b.key, b.url);\n",
     "scene.load.image(b.key, b.url)"),
])
print("done")
