#!/usr/bin/env node
/**
 * optimize-assets.mjs  -  makes the game lighter for phones. Safe to run again (it skips what is already done).
 *
 *   node tools/optimize-assets.mjs
 *
 * 1. Baked map pictures (terrain tiles, object sprites, their shadows) PNG -> WebP (public/ and dist/). A 1024x1024 RGBA tile goes from ~1.6 MB to a few hundred KB;
 *    map.json is rewritten to the new (content-hashed) names. The PNGs are MOVED to .terrain-png-backup/ (outside the
 *    served folders), not deleted. Better still: pick "Terrain format: WebP" in the editor before baking.
 * 2. Castle sprites: assets/objects/castles/<civ>.png (840 px wide, ~0.9 MB) -> public/assets/objects/castles/<civ>.webp,
 *    512 px wide. On the map a castle is 170 world px wide, so even at max zoom on a 2x phone 512 px is plenty,
 *    and each one uses ~1 MB of GPU memory instead of ~3 MB. (They also were not in public/, so `vite build` left them out.)
 * 3. City backgrounds: public/kingdom_art/<culture>.jpg (~3.5 MB each) -> .webp (same size, ~5x smaller).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const BACKUP = path.join(ROOT, '.terrain-png-backup');
const kb = (n) => `${Math.round(n / 1024)} KB`;
const hash8 = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);

// ---- 1. terrain ---------------------------------------------------------------------------------------------
const converted = new Map(); // old relative file -> { file, buf } (dist/ reuses what public/ produced)

async function convertTerrain(dir) {
  const manifestPath = path.join(dir, 'map.json');
  if (!fs.existsSync(manifestPath)) return;
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const m = JSON.parse(raw);
  const t = m.terrain;
  // every baked picture the manifest points at: [holder object, property, webp quality]
  const refs = [];
  for (const tile of t.tiles) refs.push([tile, 'file', 86]);
  for (const l of t.lods || []) for (const tile of l.tiles) refs.push([tile, 'file', 82]);
  for (const o of m.objectTypes || []) {
    refs.push([o, 'image', 90]); // trees / mountains: keep them crisp
    for (const v of ['plain', 'flip']) if (o.castShadow && o.castShadow[v]) refs.push([o.castShadow[v], 'image', 80]);
  }
  if (m.shadowTexture) refs.push([m, 'shadowTexture', 85]);
  let before = 0, after = 0, n = 0;
  for (const [holder, prop, q] of refs) {
    {
      const tile = { get file() { return holder[prop]; }, set file(v) { holder[prop] = v; } };
      if (!tile.file.endsWith('.png')) continue;
      const src = path.join(dir, tile.file);
      let out = converted.get(tile.file);
      if (!out) {
        if (!fs.existsSync(src)) { console.warn(`  missing ${tile.file} - skipped`); continue; }
        const buf = await sharp(src).webp({ quality: q, alphaQuality: 90, effort: 5 }).toBuffer();
        const file = tile.file.replace(/(\.[0-9a-f]{8})?\.png$/, `.${hash8(buf)}.webp`);
        out = { file, buf };
        converted.set(tile.file, out);
      }
      if (fs.existsSync(src)) {
        before += fs.statSync(src).size;
        const bak = path.join(BACKUP, path.basename(dir), tile.file);
        fs.mkdirSync(path.dirname(bak), { recursive: true });
        fs.renameSync(src, bak);
      }
      fs.writeFileSync(path.join(dir, out.file), out.buf);
      after += out.buf.length;
      tile.file = out.file;
      n++;
    }
  }
  if (!n) { console.log(`baked map (${path.basename(dir)}/): already WebP`); return; }
  if ('format' in t) t.format = 'webp';
  const indent = raw.startsWith('{\n ') ? (raw.startsWith('{\n  ') ? 2 : 1) : 0;
  fs.writeFileSync(manifestPath, JSON.stringify(m, null, indent));
  console.log(`baked map (${path.basename(dir)}/): ${n} files, ${kb(before)} -> ${kb(after)}  (PNGs moved to .terrain-png-backup/)`);
}

// ---- 2. castles -------------------------------------------------------------------------------------------------
async function castles() {
  const srcDir = path.join(ROOT, 'assets/objects/castles');
  const outDir = path.join(ROOT, 'public/assets/objects/castles');
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(outDir, { recursive: true });
  let before = 0, after = 0;
  for (const f of fs.readdirSync(srcDir).filter((f) => f.endsWith('.png'))) {
    const buf = await sharp(path.join(srcDir, f)).resize({ width: 512, withoutEnlargement: true }).webp({ quality: 90, alphaQuality: 95, effort: 5 }).toBuffer();
    fs.writeFileSync(path.join(outDir, f.replace(/\.png$/, '.webp')), buf);
    before += fs.statSync(path.join(srcDir, f)).size;
    after += buf.length;
  }
  console.log(`castles: ${kb(before)} -> ${kb(after)}  (public/assets/objects/castles/*.webp, 512 px wide)`);
}

// ---- 3. city backgrounds -----------------------------------------------------------------------------------------
async function cityArt() {
  const dir = path.join(ROOT, 'public/kingdom_art');
  if (!fs.existsSync(dir)) return;
  let before = 0, after = 0;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.jpg'))) {
    const buf = await sharp(path.join(dir, f)).webp({ quality: 80, effort: 5 }).toBuffer();
    fs.writeFileSync(path.join(dir, f.replace(/\.jpg$/, '.webp')), buf);
    before += fs.statSync(path.join(dir, f)).size;
    after += buf.length;
  }
  console.log(`city art: ${kb(before)} -> ${kb(after)}  (public/kingdom_art/*.webp)`);
}

await convertTerrain(path.join(ROOT, 'public'));
await convertTerrain(path.join(ROOT, 'dist'));
await castles();
await cityArt();
