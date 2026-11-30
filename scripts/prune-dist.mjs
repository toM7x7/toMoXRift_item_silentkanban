// ビルドの後、remoteEntry.js からたどれない JS を dist から消す。
// 共有モジュールはホストの実体を使う（import:false）のに、@xrift/world-components の中身
// （DevEnvironment の VR の部屋など、約 12MB）がチャンクとして出てしまうため。
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

const DIST = join(import.meta.dirname, '..', 'dist')
const seen = new Set()
const queue = ['remoteEntry.js']
while (queue.length) {
  const f = queue.pop()
  if (seen.has(f) || !existsSync(join(DIST, f))) continue
  seen.add(f)
  const src = readFileSync(join(DIST, f), 'utf8')
  for (const m of src.matchAll(/['"`]\.\/([A-Za-z0-9_.@-]+\.(?:js|mjs|wasm))['"`]/g)) queue.push(m[1])
}
let bytes = 0
const removed = []
for (const f of readdirSync(DIST)) {
  if (!/\.(js|mjs|wasm|map)$/.test(f) || seen.has(f)) continue
  bytes += statSync(join(DIST, f)).size
  rmSync(join(DIST, f))
  removed.push(f)
}
console.log(`prune-dist: kept ${[...seen].join(', ')}; removed ${removed.length} files (${(bytes / 1e6).toFixed(1)} MB)`)
