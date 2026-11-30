/** 寸法と言葉の正本（design/layout.json・design/words.json）を型つきで出す */
import layout from '../design/layout.json'
import words from '../design/words.json'
import type { Mode } from './rules'

export const L = layout
export const BASE = layout.base
export const POLE = layout.pole
export const CONSOLE = layout.controlPanel
export const LIGHT_BOX = layout.lightBox
export const FACE = layout.lightBox.face
export const ZONE = layout.zone
export const TALK = layout.talk
export const COLORS = layout.colors as Record<Mode | 'body' | 'bodyLight' | 'panel' | 'print', string>

export interface ModeWords {
  key: string
  name: string
  sub: string[]
  stripIn: string
  stripOut: string
  hint: string
}
export const WORDS = words as unknown as {
  modes: Record<Mode, ModeWords>
  talk: { key: string; hint: string; cooldown: string; placeholder: string }
  radius: { minus: string; plus: string }
  lock: { open: string; closed: string; locked: string }
}

export const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''))
