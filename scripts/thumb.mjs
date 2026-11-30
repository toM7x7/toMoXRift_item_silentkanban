// サムネイル（512x512）を開発ページから撮る。開発ページの案内表示は隠す。
// 使い方: node scripts/thumb.mjs → public/thumbnail.png
import { chromium } from 'playwright'
import { join } from 'node:path'

const exe = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe')
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 2 })
await page.goto('http://127.0.0.1:5346/?cam=1.25,1.6,2.15,0.02,1.38,0')
await page.waitForFunction(() => window.__skDebug?.state, null, { timeout: 30000 })
await page.addStyleTag({ content: '* { visibility: hidden !important } canvas { visibility: visible !important }' })
await page.evaluate(process.argv[2] ?? "__skOps.setMode('b')")
await page.waitForTimeout(1500)
const out = join(import.meta.dirname, '..', 'public', 'thumbnail.png')
await page.screenshot({ path: out })
await browser.close()
console.log('saved', out)
