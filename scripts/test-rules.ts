// 規則の確かめ。使い方: node --experimental-strip-types scripts/test-rules.ts
import { cleanTalk, muteByAny, shouldMute, stepRadius, talkVolume, type ZoneShape } from '../src/rules.ts'

let fail = 0
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`)
}

// [聞き手が中, 話し手が中] → 止めるか（v1 と同じ表）
const table: Record<string, boolean[]> = {
  //          out/out out/in  in/out  in/in
  off: [false, false, false, false],
  a: [false, true, false, false],
  b: [false, false, true, false],
  ab: [false, true, true, false],
  c: [false, true, false, true],
}
for (const [mode, want] of Object.entries(table)) {
  const got = [
    shouldMute(mode as never, false, false),
    shouldMute(mode as never, false, true),
    shouldMute(mode as never, true, false),
    shouldMute(mode as never, true, true),
  ]
  eq(`shouldMute ${mode}`, got, want)
}

// 2 台：机 A はないしょ話、机 B はおしずかに。離れて置く
const zones: ZoneShape[] = [
  { x: 0, z: 0, radius: 2, mode: 'a' },
  { x: 10, z: 0, radius: 2, mode: 'c' },
]
eq('2台: A の外から A の中の人 → 止める', muteByAny(zones, { x: 5, z: 0 }, { x: 0, z: 0 }), true)
eq('2台: A の中どうし → 通す', muteByAny(zones, { x: 0.5, z: 0 }, { x: 0, z: 0 }), false)
eq('2台: B の中の人は A の中からも聞こえない', muteByAny(zones, { x: 0, z: 0 }, { x: 10, z: 0 }), true)
eq('2台: どちらの外どうし → 通す', muteByAny(zones, { x: 5, z: 0 }, { x: 5, z: 3 }), false)
eq('2台: 片方が切なら通す', muteByAny([{ ...zones[0]!, mode: 'off' }], { x: 5, z: 0 }, { x: 0, z: 0 }), false)

const steps = [1.5, 2, 3, 4, 5, 6, 8, 10]
eq('段 +', stepRadius(steps, 4, 1), 5)
eq('段 -', stepRadius(steps, 4, -1), 3)
eq('段 上限', stepRadius(steps, 10, 1), 10)
eq('段 下限', stepRadius(steps, 1.5, -1), 1.5)
eq('v1 の 7.5 から +', stepRadius(steps, 7.5, 1), 8)
eq('v1 の 7.5 から -', stepRadius(steps, 7.5, -1), 6)
eq('v1 の 1 から -', stepRadius(steps, 1, -1), 1.5)

eq('筆談 連続字', cleanTalk('わーーーーーい！！！！！', 40), 'わーーーい！！！')
eq('筆談 上限', Array.from(cleanTalk('あいうえおかきくけこ'.repeat(6), 40)).length, 40)
eq('筆談 空白', cleanTalk('  こん  にちは \n ', 40), 'こん にちは')

eq('音量 中', talkVolume(1, 4, 3), 1)
eq('音量 端+1.5', Number(talkVolume(5.5, 4, 3)!.toFixed(3)), 0.575)
eq('音量 遠い', talkVolume(7.1, 4, 3), null)

console.log(fail ? `${fail} FAIL` : 'all PASS')
process.exit(fail ? 1 : 0)
