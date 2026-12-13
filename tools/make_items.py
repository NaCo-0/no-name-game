# python3 tools/make_items.py <dir-with-the-7-sheets>  -> public/assets/items/<id>.webp
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageChops
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
B = 'Gemini_Generated_Image_ac0di5ac0di5ac0d'
SHEETS = [('__6_', [('shield_1','Shield 2h'),('shield_2','Shield 8h'),('shield_3','Shield 24h'),('shield_4','Shield 3d')]),
 ('__5_', [('tp_province','Province Teleport'),('tp_world','World Teleport'),('boots_1','Speed 25%'),('boots_2','Speed 50%')]),
 ('__4_', [('coin_1','100 Coins'),('coin_2','500 Coins'),('coin_3','2K Coins'),('coin_4','10K Coins')]),
 ('__3_', [('iron_1','1K Iron'),('iron_2','5K Iron'),('iron_3','20K Iron'),('iron_4','100K Iron')]),
 ('__2_', [('stone_1','1K Stone'),('stone_2','5K Stone'),('stone_3','20K Stone'),('stone_4','100K Stone')]),
 ('__1_', [('wood_1','1K Wood'),('wood_2','5K Wood'),('wood_3','20K Wood'),('wood_4','100K Wood')]),
 ('', [('food_1','1K Food'),('food_2','5K Food'),('food_3','20K Food'),('food_4','100K Food')])]
def runs(v, mn):
    out, s = [], None
    for i, x in enumerate(list(v) + [False]):
        if x and s is None: s = i
        if not x and s is not None:
            if i - s > mn: out.append((s, i))
            s = None
    return out
os.makedirs(OUT, exist_ok=True)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 46)
for suffix, cards in SHEETS:
    im = Image.open(f'{SRC}/{B}{suffix}.jpeg').convert('RGB')
    a = np.array(im).astype(int)
    mask = np.abs(a - a[5, 5]).sum(axis=2) > 14
    cols = runs(mask.mean(axis=0) > .25, 300)
    assert len(cols) == 4, (suffix, cols)
    for (x0, x1), (cid, label) in zip(cols, cards):
        y0, y1 = max(runs(mask[:, x0:x1].mean(axis=1) > .6, 300), key=lambda r: r[1]-r[0])
        card = im.crop((x0, y0, x1, y1)).convert('RGBA')
        m = Image.new('L', card.size, 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, card.width-1, card.height-1), radius=52, fill=255)
        card.putalpha(m)
        ImageDraw.Draw(card).text((card.width/2, card.height-78), label, font=font, anchor='mm', fill='#fff', stroke_width=5, stroke_fill='#1d140e')
        card.resize((360, round(card.height*360/card.width)), Image.LANCZOS).save(f'{OUT}/{cid}.webp', quality=88)
