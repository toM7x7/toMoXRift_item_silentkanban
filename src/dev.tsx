/**
 * 開発ページ（npm run dev → http://127.0.0.1:5346/）。本番ビルド（src/item-entry.ts）には入らない。
 *   ?cam=x,y,z,tx,ty,tz  カメラを固定（撮影用）。window.__cam = [...] で途中から変えられる
 *   ?owner=me|other      置いた人を自分／ほかの人にする（鍵の確認用。指定なしは置いた人なし＝本番の <Item> と同じ）
 *   ?two=1               看板を 2 台置く（まとめ役の確認用）
 *   ?preview=1           置く前の下見の状態にする
 * コンソールから: __skDebug.state()・__skOps.setMode('a')・__skOps.changeRadius(1)・__skOps.sendTalk('こんにちは')
 * 開発ページには自分しかいないので、声の上書きは何もしない（実際に止まるかは本番で 2 人以上で確かめる）。
 */
import { useFrame } from '@react-three/fiber'
import { RigidBody } from '@react-three/rapier'
import { DevEnvironment, ItemProvider, PlacementStateProvider, XRiftProvider, type ItemPlacer } from '@xrift/world-components'
import { createRoot } from 'react-dom/client'
import { Item } from './Item'

const params = new URLSearchParams(location.search)
const cam = params.get('cam')?.split(',').map(Number)
const owner = params.get('owner')
const placer: ItemPlacer | null =
  owner === 'me'
    ? { id: 'dev-local', displayName: 'わたし', avatarUrl: null, isLocalUser: true }
    : owner === 'other'
      ? { id: 'dev-other', displayName: 'ほかの人', avatarUrl: null, isLocalUser: false }
      : null

function DevCameraPin({ initial }: { initial: number[] }) {
  const w = window as unknown as { __cam?: number[] }
  w.__cam ??= initial
  useFrame((s) => {
    const p = w.__cam ?? initial
    s.camera.position.set(p[0]!, p[1]!, p[2]!)
    s.camera.lookAt(p[3]!, p[4]!, p[5]!)
    s.camera.updateMatrixWorld()
    s.gl.render(s.scene, s.camera)
  }, 1)
  return null
}

function Placed({ id, position }: { id: string; position: [number, number, number] }) {
  return (
    <ItemProvider id={id} placedBy={placer}>
      <PlacementStateProvider mode={params.get('preview') ? 'preview' : 'placed'}>
        <Item position={position} />
      </PlacementStateProvider>
    </ItemProvider>
  )
}

createRoot(document.getElementById('root')!).render(
  <XRiftProvider baseUrl="/">
    <DevEnvironment spawnPosition={[0, 1.6, 3.2]}>
      {cam && cam.length === 6 && <DevCameraPin initial={cam} />}
      <color attach="background" args={['#1d2433']} />
      <hemisphereLight args={['#dfe8ff', '#4a3a2a', 0.8]} />
      <directionalLight position={[2, 4, 3]} intensity={1.6} castShadow />
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, -0.05, 0]} receiveShadow>
          <boxGeometry args={[30, 0.1, 30]} />
          <meshStandardMaterial color="#6f7378" roughness={0.9} />
        </mesh>
      </RigidBody>
      <Placed id="dev-sign-1" position={[0, 0, 0]} />
      {params.get('two') && <Placed id="dev-sign-2" position={[9, 0, 0]} />}
    </DevEnvironment>
  </XRiftProvider>,
)
