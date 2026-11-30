"""Codex の生成画像を、白い絵＋透明の背景にそろえる。
- もともと透明ならアルファをそのまま使う
- 背景が不透明なら、明るさからアルファを作る（白い絵・暗い/マゼンタの背景を想定）
出力は 256x256、絵を正方形の中央にそろえる。
使い方: python scripts/icon-cutout.py in.png out.png
"""
import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA")
w, h = im.size
px = im.load()
corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
opaque_bg = all(c[3] > 200 for c in corners)

out = Image.new("RGBA", (w, h), (255, 255, 255, 0))
op = out.load()
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        if opaque_bg:
            # 白さ＝min(r,g,b)。マゼンタ(255,0,255)は g が 0 なので透明に寄る
            white = min(r, g, b)
            alpha = max(0, min(255, int((white - 60) * 255 / 170)))
        else:
            alpha = a if min(r, g, b) > 150 else 0
        op[x, y] = (255, 255, 255, alpha)

bbox = out.getbbox()
if bbox:
    out = out.crop(bbox)
side = int(max(out.size) / 0.86)
canvas = Image.new("RGBA", (side, side), (255, 255, 255, 0))
canvas.paste(out, ((side - out.size[0]) // 2, (side - out.size[1]) // 2))
canvas = canvas.resize((256, 256), Image.LANCZOS)
canvas.save(dst)
print(dst, "opaque_bg" if opaque_bg else "alpha", bbox)
