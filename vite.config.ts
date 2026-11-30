import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import federation from '@originjs/vite-plugin-federation'

// 共有モジュールは必ずホストの実体を使う。item モードでは同梱しない（import:false）ので、
// ホストの版が変わっても配信されない共有チャンクへ落ちることがない（santa-bag・portal-dice と同じ）。
const shared = ['react', 'react-dom', 'react/jsx-runtime', 'three', '@react-three/fiber', '@react-three/drei', '@react-three/rapier', '@xrift/world-components']

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    federation({
      name: 'xrift_silence_kanban',
      filename: 'remoteEntry.js',
      exposes: { './Item': './src/index.tsx' },
      shared: Object.fromEntries(shared.map((name) => [name, { requiredVersion: '*', ...(mode === 'item' ? { import: false, generate: false } : {}) }])),
    }),
  ],
  resolve: { dedupe: shared },
  server: { host: '127.0.0.1', port: 5346, strictPort: true },
  build: {
    target: 'esnext',
    minify: false,
    assetsDir: '',
    // 本番ビルドは開発ページ（index.html → dev.tsx）を含めない
    ...(mode === 'item' ? { rollupOptions: { input: './src/item-entry.ts' } } : {}),
  },
  define: { global: 'globalThis' },
}))
