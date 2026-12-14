// Run once from the project root: node tools/apply_update.mjs
// Adds only its own lines to your files (your other changes stay). If any place is not found, nothing is written.
import { readFileSync, writeFileSync } from 'node:fs';

const B = 'backend/src/';
const edits = [
  [B + 'economy.js', 'settleEmbassy(d, culture, now);', 'settleEmbassy(d, culture, now);\n  settlePosts(d, culture, now);'],
  [B + 'economy.js', "import { powerOf }", "import { settlePosts } from './posts.js';\nimport { powerOf }"],
  [B + 'pvp.js', 'Math.floor((defRes[k] || 0) * C.LOOT_SHARE)', 'Math.floor(lootable(def.data, def.culture, defRes[k]) * C.LOOT_SHARE)'],
  [B + 'pvp.js', "import { embassyOf,", "import { lootable } from './loot.js';\nimport { embassyOf,"],
  [B + 'social/rally.js', 'Math.floor((defRes[k] || 0) * C.LOOT_SHARE)', 'Math.floor(lootable(def.data, def.culture, defRes[k]) * C.LOOT_SHARE)'],
  [B + 'social/rally.js', 'loot = win ? camp.loot : {};', 'loot = win ? capLoot(camp.loot, res.attackerSurvivors, att.carry || 0) : {};'],
  [B + 'social/rally.js', "import { embassyOf,", "import { lootable, capLoot } from '../loot.js';\nimport { embassyOf,"],
  [B + 'world.js', 'loot: r.win ? camp.loot : {},', 'loot: r.win ? capLoot(camp.loot, r.attackerSurvivors) : {},'],
  [B + 'world.js', "import { buffsOf }", "import { capLoot } from './loot.js';\nimport { buffsOf }"],
  [B + 'routes/game.js', "  r.post('/game/train'", "  r.get('/game/posts', async (req, res) => res.json(await listPosts(req.player)));\n  r.post('/game/posts/send', async (req, res) => res.json(await sendPost(world, spawner, req.player, req.body || {})));\n  r.post('/game/posts/recall', async (req, res) => res.json(await recallPost(world, req.player, req.body || {})));\n  r.post('/game/train'"],
  [B + 'routes/game.js', "import * as eco from '../economy.js';", "import * as eco from '../economy.js';\nimport { listPosts, sendPost, recallPost } from '../posts.js';"],
  ['game.html', "import { createKingdomUI,", "import { createArmyCamps } from './runtime/ui/ArmyCamps.js';\nimport { createKingdomUI,"],
  ['game.html', 'const KingdomUI = createKingdomUI(', 'const ArmyCamps = createArmyCamps({ React, Icon, troopName, fmtTime });\nconst KingdomUI = createKingdomUI('],
  ['game.html', 'e("button", { className: "march-btn", onClick: dispatchScout }, Icon("sword"), "Dispatch Scout"),',
    'e("button", { className: "march-btn", onClick: dispatchScout }, Icon("sword"), "Dispatch Scout"),\n      e("button", { className: "march-btn", onClick: () => { const t = tapTile(actionPop); window.dispatchEvent(new CustomEvent("kingdoms:camp-here", { detail: { x: t.x, y: t.y } })); setActionPop(null); if (sceneRef.current) sceneRef.current.clearMarker(); } }, Icon("sword"), "Camp troops here"),'],
  ['game.html', '    actionPop && e("div", { className: "action-target-pop"', '    e(ArmyCamps, { sceneRef }),\n    actionPop && e("div", { className: "action-target-pop"'],
  ['game.html', '(building.category === "warehouse" ? fmt(building.effect.now) :', '(building.category === "warehouse" ? fmt(building.effect.now) + " (safe from raids: " + fmt(Math.floor(building.effect.now * 0.2)) + " each)" :'],
];

const files = new Map();
const problems = [];
for (const [file, find, put] of edits) {
  if (!files.has(file)) {
    const raw = readFileSync(file, 'utf8');
    files.set(file, { crlf: raw.includes('\r\n'), text: raw.replace(/\r\n/g, '\n') });
  }
  const f = files.get(file);
  if (f.text.includes(put)) continue; // already applied
  if (!f.text.includes(find)) { problems.push(`${file}: ${find.slice(0, 60)}`); continue; }
  f.text = f.text.split(find).join(put);
}
if (problems.length) { console.error('Nothing was changed. Not found:\n' + problems.join('\n')); process.exit(1); }
for (const [file, f] of files) writeFileSync(file, f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text);
console.log('Done:', [...files.keys()].join(', '));
