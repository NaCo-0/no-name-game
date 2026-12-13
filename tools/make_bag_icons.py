# python3 tools/make_bag_icons.py <chest sheet>  -> public/ui/<set>_bag.png
import sys
from PIL import Image, ImageDraw, ImageChops
src = Image.open(sys.argv[1]).convert('RGB')
W, H = src.size
# sheet order: top = persian, mongol, arabian; bottom = japanese, roman, viking
for i, name in enumerate(['persia', 'steppe', 'sultanate', 'edo', 'rome', 'frost']):
    cell = src.crop(((i % 3) * W // 3, (i // 3) * H // 2, (i % 3 + 1) * W // 3, (i // 3 + 1) * H // 2))
    flood = cell.copy()
    ImageDraw.floodfill(flood, (0, 0), (255, 0, 255), thresh=24)
    diff = ImageChops.difference(flood, Image.new('RGB', cell.size, (255, 0, 255))).convert('L')
    alpha = diff.point(lambda v: 255 if v else 0)
    art = cell.convert('RGBA'); art.putalpha(alpha)
    art = art.crop(alpha.getbbox())
    side = round(max(art.size) * 1.06)
    out = Image.new('RGBA', (side, side))
    out.paste(art, ((side - art.width) // 2, (side - art.height) // 2))
    out.resize((192, 192), Image.LANCZOS).save(f'public/ui/{name}_bag.png', optimize=True)
