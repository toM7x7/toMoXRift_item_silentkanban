/**
 * 筆談の読み上げ。
 * speechSynthesis は本体のチャットの読み上げと同じ 1 本の列なので、cancel() は使わない
 * （本体の読み上げまで消してしまう）。代わりに自前で「鳴っている 1 件＋待ち 1 件」までにし、
 * 待ちが埋まっていたら古い待ちを新しい文に差し替える。
 */
import { TALK } from './data'

let speaking = false
let waiting: { text: string; volume: number } | null = null
let alive = 0

function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

function start(text: string, volume: number) {
  if (!canSpeak()) return
  speaking = true
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'
  u.rate = TALK.rate
  u.volume = Math.max(0, Math.min(1, volume))
  const next = () => {
    speaking = false
    const w = waiting
    waiting = null
    if (w && alive > 0) start(w.text, w.volume)
  }
  u.onend = next
  u.onerror = next
  try {
    window.speechSynthesis.speak(u)
  } catch {
    next()
  }
}

export function speak(text: string, volume: number) {
  if (!canSpeak() || !text) return
  if (speaking) waiting = { text, volume }
  else start(text, volume)
}

/** 看板が 1 台でもある間だけ読み上げる。最後の看板が消えたら待ちを捨てる */
export function holdSpeech() {
  alive++
  return () => {
    alive--
    if (alive <= 0) waiting = null
  }
}
