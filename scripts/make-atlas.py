"""design/icons/*.png（256 角）を 4x2 の 1 枚にまとめて public/sk-icons.png に書く。
並びは src/text.ts の ICON_CELLS と同じ。使い方: python scripts/make-atlas.py"""
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
KEYS = ["off", "a", "b", "ab", "c", "talk", "inside", "outside"]
at = Image.new("RGBA", (1024, 512), (255, 255, 255, 0))
for i, k in enumerate(KEYS):
    ic = Image.open(os.path.join(ROOT, "design", "icons", f"{k}.png")).convert("RGBA")
    at.alpha_composite(ic, ((i % 4) * 256, (i // 4) * 256))
out = os.path.join(ROOT, "public", "sk-icons.png")
at.save(out, optimize=True)
print(out, os.path.getsize(out) // 1024, "KB")
