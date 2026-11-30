// SVG を PNG にする（見た目の確認用）。使い方: node scripts/svg2png.mjs in.svg out.png
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const [inp, outp] = process.argv.slice(2)
const svg = readFileSync(inp, 'utf8')
const m = svg.match(/width="(\d+)" height="(\d+)"/)
const browser = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/ms-playwright/chromium-1243/chrome-win64/chrome.exe' })
const page = await browser.newPage({ viewport: { width: +m[1], height: +m[2] } })
await page.setContent(`<html><body style="margin:0">${svg}</body></html>`)
await page.screenshot({ path: outp })
await browser.close()
console.log('saved', outp)
