# Run inside the project folder (next to game.html):  python apply_res_icons.py
# Replaces the old outline resource icons (upgrade cost, training cost, storage, collect badge, +N pop-up)
# with the same pictures as the top bar. Safe to run twice.
import sys

p = "game.html"
s = open(p, encoding="utf-8").read()

HELPER = '''
// Resource icon: same pictures as the top bar (coin = the civilization's own coin picture)
function ResIcon(r, culture) {
  if (!RES_ICON[r]) return Icon(RES_ICON[r]);
  const src = r === "coin" ? "./ui/" + (NAV_ICON_SET[culture] || "persia") + "_coin.png" : "./ui/top_" + r + ".png";
  return e("img", { className: "icon res-img", src, alt: "", draggable: false });
}
'''
RES_LINE = 'const RES_ICON = { food: "wheat", wood: "wood", stone: "stone", iron: "iron", coin: "coin" };\n'

CSS_ANCHOR = '  .float-pop .icon { width: 1em; height: 1em; }'
CSS_NEW = CSS_ANCHOR + '''
  img.icon.res-img { object-fit: contain; flex: none; display: inline-block; vertical-align: middle; pointer-events: none; }
  .cost-chip .icon.res-img { width: 22px; height: 22px; }
  .prod-row .prod-info .icon.res-img { width: 24px; height: 24px; }
  .collect-badge .res .icon.res-img { width: 82%; height: 82%; }
  .float-pop .icon.res-img { width: 1.25em; height: 1.25em; }'''

pairs = [
    ('e("div", { className: "res" }, Icon(RES_ICON[b.produces])))',
     'e("div", { className: "res" }, ResIcon(b.produces, theme.image)))'),
    ('e("div", { className: "prod-info" }, Icon(RES_ICON[building.produces]),',
     'e("div", { className: "prod-info" }, ResIcon(building.produces, theme.image),'),
    ('}, Icon(RES_ICON[r]), fmt(cost[r])))),',
     '}, ResIcon(r, theme.image), fmt(cost[r])))),'),
    ('}, Icon(RES_ICON[r]), fmt(v * q))),',
     '}, ResIcon(r, culture), fmt(v * q))),'),
    ('e("div", { className: "prod-info" }, Icon(RES_ICON[r]), theme.resourceNames[r]',
     'e("div", { className: "prod-info" }, ResIcon(r, theme.image), theme.resourceNames[r]'),
    ('spawnPop(building.id, "+" + fmt(amount), RES_ICON[building.produces]);',
     'spawnPop(building.id, "+" + fmt(amount), building.produces);'),
    ('}, Icon(p.icon), p.text);',
     '}, ResIcon(p.icon, culture), p.text);'),
]

def once(s, old, new, what):
    if s.count(old) != 1:
        print("NOT FOUND (file changed?):", what); sys.exit(1)
    return s.replace(old, new)

if "function ResIcon" not in s:
    s = once(s, RES_LINE, RES_LINE + HELPER, "RES_ICON line")
for old, new in pairs:
    if new in s: continue
    s = once(s, old, new, old[:60])
if ".icon.res-img" not in s:
    s = once(s, CSS_ANCHOR, CSS_NEW, "css")

open(p, "w", encoding="utf-8", newline="").write(s)
print("done")
