"""看板の文字用の同梱フォントを作る。
元は Windows に入っている Noto Sans JP（可変フォント、SIL Open Font License 1.1）。
太さを 700 に固定し、design/words.json と src/ で使う字＋英数字・記号だけに削って public/sk-font.woff2 に書く。
筆談の文はだれが何を打つか分からないので、ここに無い字は端末のフォントで補う（src/text.ts の FONT_STACK）。
言葉を変えたら、もう一度これを回す。
使い方: python scripts/make-font.py [元フォントのパス]
"""
import glob
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = sys.argv[1] if len(sys.argv) > 1 else r"C:\Windows\Fonts\NotoSansJP-VF.ttf"

chars = set(chr(c) for c in range(0x20, 0x7F))
chars |= set("、。「」・〜（）！？：％→←↑↓●○◆★×—…｜＋−")
chars |= set("０１２３４５６７８９")
# よく打たれるかなは全部入れておく（筆談の見た目がそろう）
chars |= set(chr(c) for c in range(0x3041, 0x3097))
chars |= set(chr(c) for c in range(0x30A1, 0x30FB))
chars.add("ー")
files = [os.path.join(ROOT, "design", "words.json")]
files += glob.glob(os.path.join(ROOT, "src", "**", "*.ts*"), recursive=True)
for path in files:
    for ch in open(path, encoding="utf-8").read():
        if ord(ch) > 0x2FFF:
            chars.add(ch)

font = TTFont(SRC)
font = instancer.instantiateVariableFont(font, {"wght": 700})
opts = subset.Options()
opts.flavor = "woff2"
opts.layout_features = ["kern", "palt", "liga"]
opts.name_IDs = [1, 2, 13, 14]  # 名前とライセンスの記載を残す
opts.notdef_outline = True
sub = subset.Subsetter(opts)
sub.populate(unicodes=[ord(c) for c in chars])
sub.subset(font)
out = os.path.join(ROOT, "public", "sk-font.woff2")
font.flavor = "woff2"
font.save(out)
print(f"{len(chars)} chars -> {os.path.getsize(out) / 1024:.0f} KB  {out}")
