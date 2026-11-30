/**
 * 看板の面に描く文字と絵（CanvasTexture）。
 * 文字は同梱の Noto Sans JP（public/sk-font.woff2、看板の言葉だけに削ったもの）。
 * 筆談の文に無い字が来たら、端末のフォントで補う（FONT_STACK）。
 */
import { CanvasTexture, SRGBColorSpace, type Texture } from 'three'
import { COLORS, FACE, LIGHT_BOX, WORDS } from './data'
import type { Mode } from './rules'

const FONT_NAME = 'SilenceKanbanJP'
export const FONT_STACK = `"${FONT_NAME}", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif`

let fontLoading: Promise<void> | null = null
/** フォントを読み込む。失敗しても端末のフォントで描くので、エラーにはしない */
export function loadFont(url: string): Promise<void> {
  fontLoading ??= (async () => {
    try {
      const face = new FontFace(FONT_NAME, `url(${url})`, { weight: '700' })
      await face.load()
      document.fonts.add(face)
    } catch {
      // 端末のフォントで描く
    }
  })()
  return fontLoading
}

/** 絵のまとめ（public/sk-icons.png、4x2）の中の位置 */
export const ICON_CELLS: Record<string, number> = { off: 0, a: 1, b: 2, ab: 3, c: 4, talk: 5, inside: 6, outside: 7 }

function drawIcon(ctx: CanvasRenderingContext2D, atlas: CanvasImageSource | null, key: string, x: number, y: number, size: number) {
  if (!atlas) return
  const i = ICON_CELLS[key] ?? 0
  ctx.drawImage(atlas, (i % 4) * 256, Math.floor(i / 4) * 256, 256, 256, x, y, size, size)
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2d context unavailable')
  return { c, ctx }
}

function texture(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** 幅に収まるよう 1 行の文字の大きさを縮める */
function fitText(ctx: CanvasRenderingContext2D, s: string, size: number, maxWidth: number) {
  let px = size
  ctx.font = `700 ${px}px ${FONT_STACK}`
  const w = ctx.measureText(s).width
  if (w > maxWidth) {
    px = Math.max(8, Math.floor((px * maxWidth) / w))
    ctx.font = `700 ${px}px ${FONT_STACK}`
  }
  return px
}

/** 文を幅で折り返す（日本語は 1 字ずつ、行数を超えたら最後を … にする） */
function wrap(ctx: CanvasRenderingContext2D, s: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = []
  let cur = ''
  for (const ch of Array.from(s)) {
    if (ctx.measureText(cur + ch).width > maxWidth && cur) {
      lines.push(cur)
      cur = ch
      if (lines.length === maxLines) break
    } else cur += ch
  }
  if (lines.length < maxLines && cur) lines.push(cur)
  else if (lines.length === maxLines && cur) {
    const last = lines[maxLines - 1]!
    lines[maxLines - 1] = Array.from(last).slice(0, -1).join('') + '…'
  }
  return lines
}

// ---------------------------------------------------------------- 表示灯の面

/** 面の 1m あたりの画素 */
const LB_PX = 1000

export interface FaceState {
  mode: Mode
  /** 自分（この端末の人）が中にいるか。null は位置が分からない */
  inside: boolean | null
  talk: { name: string; text: string } | null
}

export class LightBoxFace {
  readonly tex: CanvasTexture
  private c: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  constructor() {
    const { c, ctx } = makeCanvas(Math.round(LIGHT_BOX.size[0] * LB_PX), Math.round(LIGHT_BOX.size[1] * LB_PX))
    this.c = c
    this.ctx = ctx
    this.tex = texture(c)
  }

  draw(s: FaceState, atlas: CanvasImageSource | null) {
    const { ctx, c } = this
    const W = c.width
    const H = c.height
    const col = COLORS[s.mode]
    const w = WORDS.modes[s.mode]
    // 面の u/v（中心から右・上、m）を画素へ
    const X = (u: number) => W / 2 + u * LB_PX
    const Y = (v: number) => H / 2 - v * LB_PX
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = COLORS.panel
    ctx.fillRect(0, 0, W, H)
    // 縁（モードの色）
    ctx.lineWidth = 14
    ctx.strokeStyle = s.mode === 'off' ? '#4b545e' : col
    ctx.strokeRect(7, 7, W - 14, H - 14)

    const pg = FACE.pictogram
    const ps = pg.size * LB_PX
    ctx.globalAlpha = s.mode === 'off' ? 0.55 : 1
    drawIcon(ctx, atlas, s.mode, X(pg.u) - ps / 2, Y(pg.v) - ps / 2, ps)
    ctx.globalAlpha = 1

    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    const tw = W - X(FACE.name.u) - 30
    ctx.fillStyle = s.mode === 'off' ? '#9aa3ad' : col
    fitText(ctx, FACE.header.text, FACE.header.height * LB_PX, tw)
    ctx.fillText(FACE.header.text, X(FACE.header.u), Y(FACE.header.v))
    ctx.fillStyle = '#ffffff'
    fitText(ctx, w.name, FACE.name.height * LB_PX, tw)
    ctx.fillText(w.name, X(FACE.name.u), Y(FACE.name.v))

    if (s.talk) {
      const t = FACE.talk
      ctx.fillStyle = '#ffe9a8'
      ctx.font = `700 ${t.height * LB_PX}px ${FONT_STACK}`
      const lines = wrap(ctx, `${s.talk.name}：${s.talk.text}`, tw, t.v.length)
      lines.forEach((ln, i) => ctx.fillText(ln, X(t.u), Y(t.v[i]!)))
    } else {
      ctx.fillStyle = '#d7e3ea'
      w.sub.forEach((ln, i) => {
        fitText(ctx, ln, FACE.sub.height * LB_PX, tw)
        ctx.fillText(ln, X(FACE.sub.u), Y(FACE.sub.v[i]!))
      })
    }

    // 下の帯（見る人ごとに変わる）
    const st = FACE.strip
    const on = s.inside === true && s.mode !== 'off'
    const sw = st.width * LB_PX
    const sh = st.height * LB_PX
    ctx.fillStyle = on ? col : '#1b232b'
    roundRect(ctx, W / 2 - sw / 2, Y(st.v) - sh / 2, sw, sh, 10)
    ctx.fill()
    const label = s.inside === null ? '' : s.inside ? w.stripIn : w.stripOut
    ctx.fillStyle = on ? '#0b0f13' : '#e9edf2'
    ctx.textAlign = 'center'
    fitText(ctx, label, st.textHeight * LB_PX, sw - 40)
    ctx.fillText(label, W / 2, Y(st.v) + 2)
    this.tex.needsUpdate = true
  }

  dispose() {
    this.tex.dispose()
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// ---------------------------------------------------------------- 小さな面（キーや表示）

/** 幅 w・高さ h（m）の面に、1 行か 2 行の文字を描くテクスチャ */
export class SmallFace {
  readonly tex: CanvasTexture
  private c: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  constructor(
    readonly wM: number,
    readonly hM: number,
    readonly pxPerM = 1600,
  ) {
    const { c, ctx } = makeCanvas(Math.round(wM * pxPerM), Math.round(hM * pxPerM))
    this.c = c
    this.ctx = ctx
    this.tex = texture(c)
  }

  /** 背景色・文字・絵 */
  draw(opts: { bg: string | null; fg: string; text: string; size: number; icon?: string; atlas?: CanvasImageSource | null; border?: string }) {
    const { ctx, c } = this
    const W = c.width
    const H = c.height
    ctx.clearRect(0, 0, W, H)
    if (opts.bg) {
      ctx.fillStyle = opts.bg
      roundRect(ctx, 0, 0, W, H, Math.min(W, H) * 0.16)
      ctx.fill()
    }
    if (opts.border) {
      ctx.lineWidth = Math.max(3, H * 0.05)
      ctx.strokeStyle = opts.border
      roundRect(ctx, ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth, Math.min(W, H) * 0.14)
      ctx.stroke()
    }
    let x = W / 2
    ctx.textAlign = 'center'
    if (opts.icon && opts.atlas) {
      const is = H * 0.72
      const ix = H * 0.14
      // 白い絵を文字の色に染める（別の小さなキャンバスで染めてから重ねる）
      const tint = makeCanvas(Math.ceil(is), Math.ceil(is))
      drawIcon(tint.ctx, opts.atlas, opts.icon, 0, 0, is)
      tint.ctx.globalCompositeOperation = 'source-in'
      tint.ctx.fillStyle = opts.fg
      tint.ctx.fillRect(0, 0, is, is)
      ctx.drawImage(tint.c, ix, (H - is) / 2)
      x = ix + is + (W - ix - is) / 2
    }
    ctx.textBaseline = 'middle'
    ctx.fillStyle = opts.fg
    const maxW = opts.icon ? W - H * 1.0 : W * 0.9
    fitText(ctx, opts.text, opts.size * this.pxPerM, maxW)
    ctx.fillText(opts.text, x, H / 2 + 2)
    this.tex.needsUpdate = true
  }

  dispose() {
    this.tex.dispose()
  }
}

/** 操作盤の面に印刷する文字（キーの下の名前） */
export function drawConsolePrint(face: SmallFace, labels: { u: number; v: number; text: string; color: string }[], height: number, frame: string) {
  const ctx = (face as unknown as { ctx: CanvasRenderingContext2D }).ctx
  const c = (face as unknown as { c: HTMLCanvasElement }).c
  const k = face.pxPerM
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.fillStyle = COLORS.panel
  roundRect(ctx, 0, 0, c.width, c.height, 26)
  ctx.fill()
  ctx.lineWidth = 10
  ctx.strokeStyle = frame
  roundRect(ctx, 5, 5, c.width - 10, c.height - 10, 22)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const l of labels) {
    ctx.fillStyle = l.color
    fitText(ctx, l.text, height * k, 0.14 * k)
    ctx.fillText(l.text, c.width / 2 + l.u * k, c.height / 2 - l.v * k)
  }
  face.tex.needsUpdate = true
}

export type { Texture }
