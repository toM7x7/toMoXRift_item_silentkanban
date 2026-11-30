"""design/layout.json と words.json から、三面図と操作盤・表示灯の面の図を SVG で描く。
絵は design/icons/*.png を埋めこむ。
使い方: python scripts/draw-blueprint.py  → design/blueprint-v2.svg
"""
import base64
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
L = json.loads((ROOT / "design" / "layout.json").read_text(encoding="utf-8"))
WD = json.loads((ROOT / "design" / "words.json").read_text(encoding="utf-8"))
C = L["colors"]
KEYS = ["off", "a", "b", "ab", "c"]
ICON = {}
for k in KEYS + ["talk", "inside", "outside"]:
    p = ROOT / "design" / "icons" / f"{k}.png"
    ICON[k] = "data:image/png;base64," + base64.b64encode(p.read_bytes()).decode() if p.exists() else None

out: list[str] = []
FONT = 'font-family="Noto Sans JP, Yu Gothic, sans-serif"'


def rect(x, y, w, h, fill="none", stroke="#222", sw=1.5, rx=0, extra=""):
    out.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>')


def line(x1, y1, x2, y2, stroke="#222", sw=1.2, dash=""):
    d = f'stroke-dasharray="{dash}"' if dash else ""
    out.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" stroke-width="{sw}" {d}/>')


def text(x, y, s, size=13, anchor="middle", fill="#222", weight="normal"):
    out.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size:.1f}" text-anchor="{anchor}" fill="{fill}" font-weight="{weight}" {FONT}>{s}</text>')


def image(k, x, y, size):
    if ICON.get(k):
        out.append(f'<image href="{ICON[k]}" x="{x:.1f}" y="{y:.1f}" width="{size:.1f}" height="{size:.1f}"/>')
    else:
        rect(x, y, size, size, "none", "#fff", 1, 4, 'stroke-dasharray="4 3"')


def poly(pts, fill="none", stroke="#222", sw=1.5):
    p = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    out.append(f'<polygon points="{p}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')


def dim_v(x, y0m, y1m, oy, s, label):
    a, b = oy - y0m * s, oy - y1m * s
    line(x, a, x, b, "#c0392b", 1)
    line(x - 5, a, x + 5, a, "#c0392b", 1)
    line(x - 5, b, x + 5, b, "#c0392b", 1)
    text(x - 8, (a + b) / 2 + 4, label, 11, "end", "#c0392b")


base, pole, con, box, zone = L["base"], L["pole"], L["controlPanel"], L["lightBox"], L["zone"]
tilt = math.radians(con["tiltDeg"])
mk, r2, f = con["modeKeys"], con["row2"], box["face"]
cw, cd = con["size"][0], con["size"][1]
cy, ccz = con["center"][1], con["center"][2]
bx, by = box["size"][0], box["size"][1]
bcy = box["center"][1]


def face(cx, cy_, Q, mode, inside, talk=None):
    """表示灯の面を描く（中心 cx,cy_、1m=Q px）"""
    col = C[mode]
    w = WD["modes"][mode]
    rect(cx - bx / 2 * Q, cy_ - by / 2 * Q, bx * Q, by * Q, C["panel"], col, max(2, Q / 120), Q / 45)
    pg = f["pictogram"]
    image(mode, cx + (pg["u"] - pg["size"] / 2) * Q, cy_ - (pg["v"] + pg["size"] / 2) * Q, pg["size"] * Q)
    h = f["header"]
    text(cx + h["u"] * Q, cy_ - h["v"] * Q + h["height"] * Q * 0.4, h["text"], h["height"] * Q * 0.85, "start", col, "bold")
    n = f["name"]
    text(cx + n["u"] * Q, cy_ - n["v"] * Q + n["height"] * Q * 0.38, w["name"], n["height"] * Q * 0.9, "start", "#fff", "bold")
    if talk:
        t = f["talk"]
        for i, ln in enumerate(talk):
            text(cx + t["u"] * Q, cy_ - t["v"][i] * Q + t["height"] * Q * 0.35, ln, t["height"] * Q * 0.92, "start", "#ffe9a8")
    else:
        sb = f["sub"]
        for i, ln in enumerate(w["sub"]):
            text(cx + sb["u"] * Q, cy_ - sb["v"][i] * Q + sb["height"] * Q * 0.35, ln, sb["height"] * Q * 0.92, "start", "#d7e3ea")
    st = f["strip"]
    on = inside and mode != "off"
    rect(cx - st["width"] / 2 * Q, cy_ - (st["v"] + st["height"] / 2) * Q, st["width"] * Q, st["height"] * Q, col if on else "#1b232b", "none", 0, Q / 80)
    s = w["stripIn"] if inside else w["stripOut"]
    text(cx, cy_ - st["v"] * Q + st["textHeight"] * Q * 0.35, s, st["textHeight"] * Q * 0.92, "middle", "#0b0f13" if on else "#e9edf2", "bold" if on else "normal")


# ---------- 正面図 ----------
S = 200
ox, oy = 240, 560
text(ox, 46, "正面図（+z から見る）", 16, weight="bold")
line(ox - 230, oy, ox + 250, oy, "#777", 1)
hx = ox + 200
out.append(f'<circle cx="{hx}" cy="{oy - 1.48 * S:.1f}" r="{0.11 * S:.1f}" fill="#eee" stroke="#aaa"/>')
rect(hx - 0.17 * S, oy - 1.36 * S, 0.34 * S, 0.62 * S, "#eee", "#aaa", 1, 18)
rect(hx - 0.13 * S, oy - 0.76 * S, 0.26 * S, 0.76 * S, "#eee", "#aaa", 1, 10)
text(hx, oy + 18, "人 1.6m", 11, fill="#888")
rect(ox - base["radius"] * S, oy - base["height"] * S, base["radius"] * 2 * S, base["height"] * S, C["body"], "#000")
line(ox - base["radius"] * S, oy - base["edgeLight"]["y"] * S, ox + base["radius"] * S, oy - base["edgeLight"]["y"] * S, C["b"], 3)
rect(ox - pole["radius"] * S, oy - pole["y1"] * S, pole["radius"] * 2 * S, (pole["y1"] - pole["y0"]) * S, C["bodyLight"], "#000")
half_h = cd / 2 * math.sin(tilt) + con["size"][2] / 2 * math.cos(tilt)
rect(ox - cw / 2 * S, oy - (cy + half_h) * S, cw * S, half_h * 2 * S, C["panel"], "#000", rx=4)
for i, u in enumerate(mk["u"]):
    k = KEYS[i]
    kv = cy + mk["v"] * math.sin(tilt)
    kh = mk["size"] * math.sin(tilt)
    rect(ox + (u - mk["size"] / 2) * S, oy - (kv + kh / 2) * S, mk["size"] * S, kh * S, C[k] if k == "b" else "#3a434e", "#000", 1, 2)
face(ox, oy - bcy * S, S, "b", True)
br = box["bracket"]
rect(ox - br["size"][0] / 2 * S, oy - br["y1"] * S, br["size"][0] * S, (br["y1"] - br["y0"]) * S, C["bodyLight"], "#000", 1)
dim_v(ox - 205, 0, bcy + by / 2, oy, S, f"{bcy + by / 2:.2f}m")
dim_v(ox - 165, 0, cy, oy, S, f"{cy:.2f}m")
dim_v(ox - 125, bcy - by / 2, bcy + by / 2, oy, S, f"{by:.2f}")

# ---------- 側面図 ----------
sx, sy = 640, 560
text(sx + 40, 46, "側面図（+x から見る・右が正面）", 16, weight="bold")
line(sx - 140, sy, sx + 260, sy, "#777", 1)
rect(sx - base["radius"] * S, sy - base["height"] * S, base["radius"] * 2 * S, base["height"] * S, C["body"], "#000")
rect(sx + (pole["z"] - pole["radius"]) * S, sy - pole["y1"] * S, pole["radius"] * 2 * S, (pole["y1"] - pole["y0"]) * S, C["bodyLight"], "#000")
hd, ht = cd / 2, con["size"][2] / 2
pts = []
for dz, dy in [(-hd, -ht), (hd, -ht), (hd, ht), (-hd, ht)]:
    # 奥（-z）を持ち上げ、上の面が手前上を向くように傾ける
    z = dz * math.cos(tilt) + dy * math.sin(tilt)
    y = dy * math.cos(tilt) - dz * math.sin(tilt)
    pts.append((sx + (ccz + z) * S, sy - (cy + y) * S))
poly(pts, C["panel"])
arm = con["arm"]
rect(sx + arm["from"][2] * S, sy - (arm["from"][1] + arm["size"][1] / 2) * S, (arm["to"][2] - arm["from"][2]) * S, arm["size"][1] * S, C["bodyLight"], "#000", 1)
text(sx + (ccz + 0.14) * S, sy - (cy + 0.1) * S, f"水平から {con['tiltDeg']}°", 12, "start", "#c0392b")
bz, bd = box["center"][2], box["size"][2]
rect(sx + (bz - bd / 2) * S, sy - (bcy + by / 2) * S, bd * S, by * S, C["b"], C["b"], 3, 4)
text(sx + (bz + bd / 2) * S + 8, sy - bcy * S, "両面＋側面も光る表示灯", 12, "start", "#333")
eye = (sx + (ccz + 1.84) * S, sy - 1.5 * S)
line(eye[0], eye[1], sx + ccz * S, sy - cy * S, "#999", 1, "5 4")
text(eye[0], eye[1] - 8, "PC の目線 1.5m（2m 手前・俯角 15°）", 11, "end", "#888")
text(sx + 1.2 * S, sy - 0.12 * S, "範囲の端：幅 9cm の輪＋高さ 8cm の光", 11, "start", "#666")

# ---------- 上面図 ----------
tx, ty = 1180, 300
text(tx, 46, "上面図（地面の範囲 4m を 1/10 で）", 16, weight="bold")
R = zone["defaultRadius"] * S / 10
out.append(f'<circle cx="{tx}" cy="{ty}" r="{R:.1f}" fill="{C["b"]}" fill-opacity="0.08" stroke="{C["b"]}" stroke-width="5"/>')
out.append(f'<circle cx="{tx}" cy="{ty}" r="{base["radius"] * S / 10:.1f}" fill="{C["body"]}"/>')
text(tx, ty + R + 26, "段 " + "・".join(str(s) for s in zone["radiusSteps"]) + " m（判定は水平距離）", 12)
text(tx, ty + R + 44, "中にいる間は輪・台座の縁・操作盤の枠が明るくなる", 12)
line(tx, ty, tx, ty + 18, "#c0392b", 2)
text(tx + 6, ty + 30, "+z 正面", 11, "start", "#c0392b")

# ---------- 操作盤の面 ----------
P = 820
px, py = 360, 920
text(px, py - 200, "操作盤の面（盤に正対して見る・1m=820px）", 16, weight="bold")
rect(px - cw / 2 * P, py - cd / 2 * P, cw * P, cd * P, C["panel"], C["b"], 3, 12)
for i, u in enumerate(mk["u"]):
    k = KEYS[i]
    on = k == "b"
    x0, y0 = px + (u - mk["size"] / 2) * P, py - (mk["v"] + mk["size"] / 2) * P
    rect(x0, y0, mk["size"] * P, mk["size"] * P, C[k] if on else "#3a434e", "#fff" if on else "#000", 3 if on else 1, 10)
    isz = mk["icon"] * P
    image(k, px + u * P - isz / 2, py - mk["v"] * P - isz / 2, isz)
    lh = mk["label"]["height"] * P
    text(px + u * P, py - mk["label"]["v"] * P + lh * 0.38, WD["modes"][k]["key"], lh * 0.9, fill=C["print"], weight="bold")
v2 = py - r2["v"] * P
for key, lab in [("minus", "−"), ("plus", "＋")]:
    e = r2[key]
    rect(px + (e["u"] - e["size"] / 2) * P, v2 - e["size"] / 2 * P, e["size"] * P, e["size"] * P, "#3a434e", "#000", 1, 10)
    text(px + e["u"] * P, v2 + 15, lab, 44, fill="#fff", weight="bold")
d = r2["display"]
rect(px + (d["u"] - d["size"][0] / 2) * P, v2 - d["size"][1] / 2 * P, d["size"][0] * P, d["size"][1] * P, "#061015", C["b"], 2, 8)
text(px + d["u"] * P, v2 + 15, "4.0 m", 40, fill=C["b"], weight="bold")
t = r2["talk"]
tx0 = px + (t["u"] - t["size"][0] / 2) * P
rect(tx0, v2 - t["size"][1] / 2 * P, t["size"][0] * P, t["size"][1] * P, "#e9edf2", "#000", 1, 10)
out.append('<g style="filter:invert(1)">')
image("talk", tx0 + 10, v2 - 22, 44)
out.append("</g>")
text(tx0 + 62, v2 + 8, WD["talk"]["key"], 22, "start", "#11161c", "bold")
lk = con["lock"]
rect(px + (lk["u"] - lk["size"] / 2) * P, py - (lk["v"] + lk["size"] / 2) * P, lk["size"] * P, lk["size"] * P, "#3a434e", "#000", 1, 6)
text(px + lk["u"] * P, py - lk["v"] * P + 7, "鍵", 20, fill="#fff")
text(px, py + cd / 2 * P + 26, "キーの間 3cm・当たり判定は盤の手前 9cm まで・鍵は置いた人だけが掛けられる", 12, fill="#555")

# ---------- 表示灯の面（2 つの見え方） ----------
Q = 400
text(1110, 640, "表示灯の面（両面同じ・1m=400px）", 16, weight="bold")
face(1110, 790, Q, "b", True)
text(1110, 790 + by / 2 * Q + 18, "耳せん・自分が中にいるとき（帯がモードの色で光る）", 12, fill="#555")
face(1110, 1060, Q, "c", False, ["ゆき：ちょっと休憩", "します。10分で戻り", "ます"])
text(1110, 1060 + by / 2 * Q + 18, "おしずかに・外にいる人・筆談が届いたとき（6 秒）", 12, fill="#555")

W, H = 1480, 1210
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
       f'<rect width="{W}" height="{H}" fill="#fbfaf6"/>',
       f'<text x="20" y="22" font-size="13" fill="#888" {FONT}>沈黙の立て看板 v2 設計図（design/layout.json・words.json から生成）</text>']
svg += out
svg.append("</svg>")
(ROOT / "design" / "blueprint-v2.svg").write_text("\n".join(svg), encoding="utf-8")
print("wrote", ROOT / "design" / "blueprint-v2.svg")
