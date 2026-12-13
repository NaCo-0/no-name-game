# Run this inside the project folder (next to game.html):  python apply_fix.py
import sys

p = "game.html"
s = open(p, encoding="utf-8").read()

edits = [
    (
        'const plate = { left: b.plateX + "%", top: b.plateY + "%",',
        'const plate = { left: b.plateX + "%", top: "max(" + b.plateY + "%, calc(var(--top-dock-h, 0px) - 12px + var(--u) * 2))",',
    ),
    (
        'e("div", { className: "plate-icon" }, Icon(CAT_ICON[b.category] || "hall")),',
        'e("div", { className: "plate-icon" + (PLATE_RES_IMG[b.produces] ? " res" : "") }, PLATE_RES_IMG[b.produces] ? e("img", { src: PLATE_RES_IMG[b.produces], alt: "", draggable: false }) : Icon(CAT_ICON[b.category] || "hall")),',
    ),
    (
        'const RES_ICON = {',
        'const PLATE_RES_IMG = { food: "./ui/top_food.png", wood: "./ui/top_wood.png", stone: "./ui/top_stone.png", iron: "./ui/top_iron.png" };\nconst RES_ICON = {',
    ),
    (
        '  .plate-icon .icon { width: 100%; height: 100%; }',
        '  .plate-icon .icon { width: 100%; height: 100%; }\n'
        '  .plate-icon.res { width: calc(var(--u) * 2.6); height: calc(var(--u) * 2.6); }\n'
        '  .plate-icon.res img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; filter: drop-shadow(0 1px 0 rgba(0,0,0,.3)); }',
    ),
]

for old, new in edits:
    if new in s:
        print("already applied:", old[:40])
        continue
    if s.count(old) != 1:
        print("NOT FOUND (file changed?):", old[:60])
        sys.exit(1)
    s = s.replace(old, new)

open(p, "w", encoding="utf-8", newline="").write(s)
print("done")
