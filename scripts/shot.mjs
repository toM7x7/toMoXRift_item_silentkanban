// GPU Chrome で開発ページ（5346）を撮る。内蔵ブラウザーのペインは隠れていると描かないので自前で開く。
// 使い方: node scripts/shot.mjs                 … 決まった構図をまとめて撮る（output/shot/）
//         node scripts/shot.mjs name "query" [js]  … 1 枚だけ（js は撮る前にページで実行）
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const BASE = process.env.SK_BASE ?? 'http://127.0.0.1:5346/'
const OUT = join(import.meta.dirname, '..', 'output', 'shot')
mkdirSync(OUT, { recursive: true })
const exe = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe')
const browser = await chromium.launch({
  executablePath: exe,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'],
})

const FRONT = 'cam=0.6,1.55,3.0,0,1.35,0'
const shots = process.argv[2]
  ? [{ name: process.argv[2], query: process.argv[3] ?? FRONT, js: process.argv[4] }]
  : [
      { name: 'front', query: FRONT },
      { name: 'console', query: 'cam=0.15,1.45,1.05,0,1.05,0.15' },
      { name: 'lightbox', query: 'cam=0,1.85,1.6,0,1.82,0' },
      { name: 'back', query: 'cam=-0.8,1.6,-2.8,0,1.4,0' },
      { name: 'far', query: 'cam=2.5,1.6,7.5,0,1.0,0' },
      { name: 'inside', query: 'cam=0.6,1.55,3.0,0,1.35,0', note: 'カメラは外、プレイヤーは中（スポーン 3.2m は 4m の中）' },
      { name: 'mode-c-talk', query: FRONT, js: "__skOps.setMode('c'); __skOps.show('ゆき','ちょっと休憩します。10分で戻ります')" },
      { name: 'mode-off', query: FRONT, js: "__skOps.setMode('off')" },
      { name: 'mode-a-small', query: FRONT, js: "__skOps.setMode('a'); __skOps.changeRadius(-1); __skOps.changeRadius(-1)" },
      { name: 'two', query: 'two=1&cam=4.5,4,11,4.5,0.8,0' },
    ]

const errors = []
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', (e) => errors.push(`${s.name}: ${e}`))
  page.on('response', (r) => r.status() >= 400 && errors.push(`${s.name}: ${r.status()} ${r.url()}`))
  await page.goto(BASE + '?' + s.query)
  await page.waitForFunction(() => window.__skDebug?.state, null, { timeout: 30000 })
  await page.waitForTimeout(800)
  if (s.js) {
    await page.evaluate(s.js)
    await page.waitForTimeout(900)
  }
  const st = await page.evaluate(() => window.__skDebug.state())
  await page.screenshot({ path: join(OUT, s.name + '.png') })
  console.log(s.name, JSON.stringify(st))
  await page.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close()
