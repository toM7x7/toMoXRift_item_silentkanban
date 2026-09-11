/**
 * 開発環境用エントリーポイント
 *
 * ローカル開発時（npm run dev）に使用されます。
 * 本番ビルド（npm run build）では使用されません。
 * ※ devでは音量オーバーライドはno-opのため、無音化自体は本番ワールドで確認すること。
 */

import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { OrbitControls } from '@react-three/drei'
import { XRiftProvider } from '@xrift/world-components'
import { Item } from './Item'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

/** ?clean=1 で操作ヒントを隠す（サムネイル撮影用） */
const params = new URLSearchParams(window.location.search)
const CLEAN = params.has('clean')

function StateHud() {
  const [state, setState] = useState('mode=b radius=4.0')
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ mode: string; radius: number }>).detail
      if (detail) setState(`mode=${detail.mode} radius=${detail.radius.toFixed(1)}m`)
    }
    window.addEventListener('silence-kanban:state', handler)
    return () => window.removeEventListener('silence-kanban:state', handler)
  }, [])
  return <div>{state}（devではミュートはno-op）</div>
}

createRoot(rootElement).render(
  <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
    {!CLEAN && (
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 1,
          padding: '8px 12px',
          borderRadius: 8,
          background: 'rgba(0, 0, 0, 0.6)',
          color: '#fff',
          fontSize: 13,
          lineHeight: 1.6,
          pointerEvents: 'none',
        }}
      >
        沈黙の立て看板（試作）
        <br />
        上段5ボタン: 切 / A(中の声→外NG・中同士OK) / B(中では外NG) / AB(完全遮断) / C(中は誰にも届かない)
        <br />
        下段: - / + で範囲1〜10m（0.5m刻み）
        <br />
        <StateHud />
      </div>
    )}
    <Canvas shadows camera={{ position: [2.0, 1.7, 3.0], fov: 50 }}>
      <XRiftProvider baseUrl="/">
        <Physics>
          <ambientLight intensity={0.5} />
          <directionalLight position={[5, 5, 5]} intensity={1} castShadow />
          <directionalLight position={[2, 3, 6]} intensity={0.8} />
          <Item />
          {/* 地面 */}
          <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
            <planeGeometry args={[20, 20]} />
            <meshStandardMaterial color="#888888" />
          </mesh>
          <OrbitControls target={[0, 1.3, 0]} />
        </Physics>
      </XRiftProvider>
    </Canvas>
  </div>,
)
