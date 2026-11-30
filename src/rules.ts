/**
 * 看板の規則（React にも three にも依存しない純粋な関数）。
 * scripts/test-rules.ts が node で直接読む。
 */

export type Mode = 'off' | 'a' | 'b' | 'ab' | 'c'
export const MODES: Mode[] = ['off', 'a', 'b', 'ab', 'c']

/**
 * 聞き手（自分）が、話し手（相手）の声を止めるか。
 * A: 中の声は外に届かない（外の聞き手が中の話し手を止める）
 * B: 中では外の声が聞こえない（中の聞き手が外の話し手を止める）
 * AB: 中と外が互いに止める
 * C: 中の話し手はだれにも届かない
 */
export function shouldMute(mode: Mode, listenerInside: boolean, speakerInside: boolean): boolean {
  switch (mode) {
    case 'a':
      return speakerInside && !listenerInside
    case 'b':
      return listenerInside && !speakerInside
    case 'ab':
      return listenerInside !== speakerInside
    case 'c':
      return speakerInside
    default:
      return false
  }
}

export interface ZoneShape {
  x: number
  z: number
  radius: number
  mode: Mode
}

/** 水平距離で中か（高さは見ない） */
export function inside(zone: ZoneShape, x: number, z: number): boolean {
  const dx = x - zone.x
  const dz = z - zone.z
  return dx * dx + dz * dz < zone.radius * zone.radius
}

/** 複数の看板を重ねた判定：どれか 1 台でも止めるなら止める */
export function muteByAny(
  zones: ZoneShape[],
  listener: { x: number; z: number },
  speaker: { x: number; z: number },
): boolean {
  for (const zn of zones) {
    if (zn.mode === 'off') continue
    if (shouldMute(zn.mode, inside(zn, listener.x, listener.z), inside(zn, speaker.x, speaker.z))) return true
  }
  return false
}

/** 範囲の段を 1 つ動かす。段に無い値（v1 の 0.5m 刻み）からは近い段へ寄せる */
export function stepRadius(steps: number[], current: number, dir: 1 | -1): number {
  let i = 0
  let best = Infinity
  steps.forEach((s, k) => {
    const d = Math.abs(s - current)
    if (d < best) {
      best = d
      i = k
    }
  })
  if (best > 1e-6) {
    // 段のあいだにいたら、その向きの隣の段へ
    const next = dir > 0 ? steps.find((s) => s > current) : [...steps].reverse().find((s) => s < current)
    return next ?? steps[i]!
  }
  return steps[Math.min(steps.length - 1, Math.max(0, i + dir))]!
}

/** 筆談の文を整える：空白をまとめ、同じ字が 4 つ以上続いたら 3 つに縮め、上限で切る */
export function cleanTalk(text: string, maxChars: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const squeezed = flat.replace(/(.)\1{3,}/gu, '$1$1$1')
  return Array.from(squeezed).slice(0, maxChars).join('')
}

/** 読み上げの音量：範囲の端までは 1、そこから hearExtra m で 0.15 まで下げ、その先は読まない */
export function talkVolume(distance: number, radius: number, hearExtra: number): number | null {
  if (distance <= radius) return 1
  if (distance > radius + hearExtra) return null
  const t = (distance - radius) / hearExtra
  return 1 - t * 0.85
}
