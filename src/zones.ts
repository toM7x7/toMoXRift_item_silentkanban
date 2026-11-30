/**
 * 看板どうしのまとめ役。
 *
 * 声の上書きは人ごとに 1 つの値しか無いので、看板がそれぞれ setOverride / clearOverride すると
 * 互いに相手のミュートを外し合う。ここに全部の看板を登録し、先頭の 1 台（まとめ役）だけが
 * 「どれか 1 台でも止めるなら止める」で全員分を決めて上書きする。
 *
 * この表はモジュールの中にあるので、同じアイテムの看板どうしでだけ共有される
 * （アイテムの読み込みが 1 回で済む前提。本番で 2 台置いて確かめる）。
 */
import type { VoiceVolumeOverrideContextValue } from '@xrift/world-components'
import { muteByAny, type ZoneShape } from './rules'

export interface ZoneEntry extends ZoneShape {
  /** 置いて確定した看板だけ true（置く前の下見では止めない） */
  live: boolean
}

type Pos = { x: number; z: number } | null

const zones = new Map<string, ZoneEntry>()
/** まとめ役が止めている userId（看板ではなくこの表が持つので、まとめ役が替わっても引き継がれる） */
const muted = new Set<string>()
let lastVoice: VoiceVolumeOverrideContextValue | null = null

export function putZone(key: string, entry: ZoneEntry) {
  zones.set(key, entry)
}

export function isLeader(key: string): boolean {
  for (const k of zones.keys()) return k === key
  return false
}

function release(voice: VoiceVolumeOverrideContextValue | null, id: string) {
  try {
    voice?.clearOverride(id)
  } catch {
    // 本体が無い開発ページなどでは何もしない
  }
  muted.delete(id)
}

export function releaseAll(voice: VoiceVolumeOverrideContextValue | null) {
  for (const id of Array.from(muted)) release(voice ?? lastVoice, id)
}

/** 看板が消えるとき。最後の 1 台なら、掛けた上書きを全部外す */
export function dropZone(key: string, voice: VoiceVolumeOverrideContextValue | null) {
  zones.delete(key)
  if (zones.size === 0) releaseAll(voice)
}

/**
 * まとめ役が 0.3 秒ごとに呼ぶ。
 * 自分の位置が取れないときは、だれも止めない（聞こえない側に倒さない）。
 * 相手の位置が取れないときは、その人は止めない。
 */
export function evaluate(
  voice: VoiceVolumeOverrideContextValue,
  local: Pos,
  remotes: { id: string; pos: Pos }[],
) {
  lastVoice = voice
  const active = Array.from(zones.values()).filter((z) => z.live && z.mode !== 'off')
  if (!local || active.length === 0) {
    releaseAll(voice)
    return
  }
  const alive = new Set<string>()
  for (const r of remotes) {
    alive.add(r.id)
    const want = r.pos ? muteByAny(active, local, r.pos) : false
    const has = muted.has(r.id)
    try {
      if (want && !has) {
        voice.setOverride(r.id, 0)
        muted.add(r.id)
      } else if (!want && has) {
        release(voice, r.id)
      }
    } catch {
      // 何もしない
    }
  }
  for (const id of Array.from(muted)) if (!alive.has(id)) release(voice, id)
}

export function mutedCount(): number {
  return muted.size
}
