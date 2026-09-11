import { useCallback, useContext, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { CanvasTexture, NearestFilter, SRGBColorSpace, Vector3 } from 'three'
import type { Texture } from 'three'
import {
  Interactable,
  XRiftContext,
  useInstanceState,
  useUsers,
  useVoiceVolumeOverride,
} from '@xrift/world-components'

export interface ItemProps {
  position?: [number, number, number]
  scale?: number
}

type Mode = 'off' | 'a' | 'b' | 'ab' | 'c'

interface SharedSettings {
  mode: Mode
  radius: number
}

const SHARED_ID = 'silence-kanban-v1'
const INITIAL: SharedSettings = { mode: 'b', radius: 4 }

const RADIUS_MIN = 1
const RADIUS_MAX = 10
const RADIUS_STEP = 0.5
/** ミュート判定の間隔（秒）。毎フレームだと位置取得が重いので間引く */
const EVAL_INTERVAL = 0.3

const MODE_DEFS: Array<{ key: Mode; label: string; color: string; text: string }> = [
  { key: 'off', label: '切', color: '#9aa3ad', text: '沈黙ゾーンを切る' },
  { key: 'a', label: 'A', color: '#ff7a2e', text: 'A: 中の声を外に届かなくする（中同士はOK）' },
  { key: 'b', label: 'B', color: '#4fd8ff', text: 'B: 中では外の声を聞こえなくする' },
  { key: 'ab', label: 'AB', color: '#c58bff', text: 'AB: 内と外を完全に遮断する' },
  { key: 'c', label: 'C', color: '#ff5147', text: 'C: 中は完全集中（中の声は誰にも届かない）' },
]

/** 扇風機のポチボタン風: 横一列の大きな丸ボタン */
const MODE_X = [-0.48, -0.24, 0, 0.24, 0.48]
const MODE_Y = 1.62
const BTN_R = 0.11

/* ---------- ドット絵ピクトグラム（16x16・コード生成テクスチャ） ----------
 * 矢印=声の向き、赤バツ=遮断、人のドット=ゾーン内の人。
 * 外部アセット不要・日本語フォント不要でボタン面に直接貼れる。
 *  W=主色（白 or 切だけ濃灰） R=赤バツ .=透明
 */
const ICON_OFF: string[] = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '.WW..........WW.',
  'WWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWW',
  '.WW..........WW.',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
]

/** A: 人（左）→ 白い矢印の先に赤バツ（中の声は外に届かない） */
const ICON_A: string[] = [
  '................',
  '................',
  '................',
  '................',
  '.WW.............',
  '.WW........R...R',
  '.WW........WR.R.',
  'WWWW.WWWWWWWWR..',
  '.WW..WWWWWWWRWR.',
  '.WW........RW..R',
  '.WW........R...R',
  '.WW.............',
  '................',
  '................',
  '................',
  '................',
]

/** B: Aの左右反転（外からの声に赤バツ・中の人は右） */
const ICON_B: string[] = ICON_A.map((row) => [...row].reverse().join(''))

/** AB: 人（中央）の両側に赤バツ（完全遮断） */
const ICON_AB: string[] = [
  '................',
  '................',
  '................',
  '................',
  '.......WW.......',
  '.......WW.......',
  'R...R..WW..R...R',
  '.R.R..WWWW..R.R.',
  '..R....WW....R..',
  '.R.R...WW...R.R.',
  'R...R..WW..R...R',
  '.......WW.......',
  '................',
  '................',
  '................',
  '................',
]

/** C: 人に大きな赤バツ（中の声は誰にも届かない・完全集中） */
const ICON_C: string[] = [
  '................',
  '................',
  '................',
  '...R........R...',
  '....R..WW...R...',
  '.....R.WW..R....',
  '......RWWR......',
  '......WRRW......',
  '.......RR.......',
  '......RWWR......',
  '.....R.WW..R....',
  '....R..WW...R...',
  '...R........R...',
  '................',
  '................',
  '................',
]

const ICON_MAPS: Record<Mode, string[]> = {
  off: ICON_OFF,
  a: ICON_A,
  b: ICON_B,
  ab: ICON_AB,
  c: ICON_C,
}

const iconCache = new Map<string, Texture>()

/** ドット絵マップからNearestFilterのカクカクテクスチャを作る（キャッシュ付き） */
function getDotIcon(mode: Mode, main: string): Texture {
  const key = `${mode}:${main}`
  const hit = iconCache.get(key)
  if (hit) return hit
  const N = 16
  const canvas = document.createElement('canvas')
  canvas.width = N
  canvas.height = N
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2d context unavailable')
  const rows = ICON_MAPS[mode]
  for (let y = 0; y < N; y++) {
    const row = rows[y] ?? ''
    for (let x = 0; x < N; x++) {
      const c = row[x]
      if (c === 'W') {
        ctx.fillStyle = main
        ctx.fillRect(x, y, 1, 1)
      } else if (c === 'R') {
        ctx.fillStyle = '#ff453a'
        ctx.fillRect(x, y, 1, 1)
      }
    }
  }
  const tex = new CanvasTexture(canvas)
  tex.magFilter = NearestFilter
  tex.minFilter = NearestFilter
  tex.generateMipmaps = false
  tex.colorSpace = SRGBColorSpace
  iconCache.set(key, tex)
  return tex
}

/**
 * XRiftProvider の外（`npm run dev` の素の Canvas など）では
 * Interactable 内部の useXRift が throw するため、素の group にフォールバックする。
 */
function SafeInteractable({
  id,
  interactionText,
  onInteract,
  children,
}: {
  id: string
  interactionText?: string
  onInteract: (id: string) => void
  children: ReactNode
}) {
  const ctx = useContext(XRiftContext)
  if (!ctx) return <group>{children}</group>
  return (
    <Interactable id={id} interactionText={interactionText} onInteract={onInteract}>
      {children}
    </Interactable>
  )
}

/** ポチッという短いクリック音（ローカルのみ・失敗しても無視） */
function playPochi() {
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    const t0 = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(1800, t0)
    osc.frequency.exponentialRampToValueAtTime(900, t0 + 0.05)
    g.gain.setValueAtTime(0.06, t0)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07)
    osc.connect(g).connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + 0.1)
    window.setTimeout(() => void ctx.close().catch(() => {}), 300)
  } catch {
    // 音が出せなくても操作は継続
  }
}

function notifyState(s: SharedSettings) {
  try {
    window.dispatchEvent(new CustomEvent('silence-kanban:state', { detail: s }))
  } catch {
    // dev確認用通知の失敗は無視
  }
}

export const Item: React.FC<ItemProps> = ({ position = [0, 0, 0], scale = 1 }) => {
  const rootRef = useRef<import('three').Group>(null)
  const sphereRef = useRef<import('three').Mesh>(null)
  const ringRef = useRef<import('three').Mesh>(null)
  const lampRef = useRef<import('three').Mesh>(null)

  const [shared, setShared] = useInstanceState<SharedSettings>(SHARED_ID, INITIAL)
  const { remoteUsers, getMovement, getLocalMovement } = useUsers()
  const voice = useVoiceVolumeOverride()

  /** 自分がミュートした userId の集合（後始末用・ワールド設定と喧嘩させない） */
  const mutedRef = useRef<Set<string>>(new Set())
  const evalTimer = useRef(0)
  const centerW = useRef(new Vector3())

  const setMode = useCallback(
    (mode: Mode) => {
      playPochi()
      setShared((prev) => {
        if (prev.mode === mode) return prev
        const next = { ...prev, mode }
        notifyState(next)
        return next
      })
    },
    [setShared],
  )

  const changeRadius = useCallback(
    (delta: number) => {
      playPochi()
      setShared((prev) => {
        const next = {
          ...prev,
          radius: Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, prev.radius + delta)),
        }
        notifyState(next)
        return next
      })
    },
    [setShared],
  )

  const handleClickMode = useCallback(
    (key: Mode) => (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      setMode(key)
    },
    [setMode],
  )
  const handleClickRadius = useCallback(
    (delta: number) => (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      changeRadius(delta)
    },
    [changeRadius],
  )
  const handleOver = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    document.body.style.cursor = 'pointer'
  }, [])
  const handleOut = useCallback(() => {
    document.body.style.cursor = 'auto'
  }, [])

  // アンマウント時は自分が掛けたミュートだけ外す（clearAll は他設定を消すので使わない）
  useEffect(() => {
    const muted = mutedRef.current
    return () => {
      for (const id of muted) {
        try {
          voice.clearOverride(id)
        } catch {
          // 無視
        }
      }
      muted.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    const root = rootRef.current
    if (!root) return

    // 範囲球のパルス（見た目・毎フレーム）
    const t = state.clock.elapsedTime
    if (sphereRef.current) {
      const mat = sphereRef.current.material as import('three').MeshBasicMaterial
      if (mat) mat.opacity = shared.mode === 'off' ? 0.04 : 0.1 + Math.sin(t * 2) * 0.03
    }
    // 誰かをミュート中はランプ点滅（作動中が目で分かる診断用）
    if (lampRef.current) {
      const mat = lampRef.current.material as import('three').MeshStandardMaterial
      if (mat) {
        const base = shared.mode === 'off' ? 0.4 : 2.2
        mat.emissiveIntensity =
          mutedRef.current.size > 0 ? 1.4 + Math.sin(t * 8) * 1.2 : base
      }
    }

    // ミュート判定は間引き
    evalTimer.current += delta
    if (evalTimer.current < EVAL_INTERVAL) return
    evalTimer.current = 0

    root.getWorldPosition(centerW.current)
    const mode = shared.mode
    const radius = shared.radius

    // 自位置が取れないときはミュートしない（fail-open：沈黙側に倒さない）。
    // 位置不明のまま前回のミュートを残すと「エリア関係なく聞こえない」になる。
    let localInside = false
    let localKnown = false
    try {
      const local = getLocalMovement()
      if (local?.position) {
        localKnown = true
        const dx = local.position.x - centerW.current.x
        const dz = local.position.z - centerW.current.z
        localInside = dx * dx + dz * dz < radius * radius
      }
    } catch {
      localKnown = false
    }

    const clearAllMuted = () => {
      for (const id of mutedRef.current) {
        try {
          voice.clearOverride(id)
        } catch {
          // 無視
        }
      }
      mutedRef.current.clear()
    }

    if (!localKnown) {
      // 自位置不明では全モードでミュートしない（fail-open）
      clearAllMuted()
      return
    }

    if (mode === 'off') {
      // OFF なら全解除
      clearAllMuted()
      return
    }

    const alive = new Set<string>()
    for (const u of remoteUsers) {
      alive.add(u.id)
      // 相手位置が取れないときは範囲外扱い（残ミュートを外す）
      let remoteInside = false
      try {
        const m = getMovement(u.id)
        if (m?.position) {
          const dx = m.position.x - centerW.current.x
          const dz = m.position.z - centerW.current.z
          remoteInside = dx * dx + dz * dz < radius * radius
        }
      } catch {
        remoteInside = false
      }

      // A: 中の声は外に届かないが、中同士は聞こえる（内緒話バブル）。
      //    外にいる聞き手だけが、中の話者をミュートする。
      // B: 中では外の声が聞こえないが、中同士は聞こえる（繭）。
      // AB: 内と外を完全遮断（= A or B）。内同士・外同士は聞こえる。
      // C: 中の声は誰にも届かない（完全集中・もくもく会用）。外同士は聞こえる。
      let shouldMute = false
      if (mode === 'a') shouldMute = remoteInside && !localInside
      else if (mode === 'b') shouldMute = localInside && !remoteInside
      else if (mode === 'c') shouldMute = remoteInside
      else shouldMute = localInside !== remoteInside

      const isMuted = mutedRef.current.has(u.id)
      try {
        if (shouldMute && !isMuted) {
          voice.setOverride(u.id, 0)
          mutedRef.current.add(u.id)
        } else if (!shouldMute && isMuted) {
          voice.clearOverride(u.id)
          mutedRef.current.delete(u.id)
        }
      } catch {
        // no-op 実装などでは何も起きない
      }
    }
    // 退出したユーザーの後始末
    for (const id of Array.from(mutedRef.current)) {
      if (!alive.has(id)) {
        try {
          voice.clearOverride(id)
        } catch {
          // 無視
        }
        mutedRef.current.delete(id)
      }
    }
  })

  const activeColor = MODE_DEFS.find((m) => m.key === shared.mode)?.color ?? '#9aa3ad'
  const lampY = 2.28

  /** ボタン面のドット絵テクスチャ（白＋赤バツ・無発光で常にクッキリ） */
  const icons = useMemo(
    () =>
      ({
        off: getDotIcon('off', '#ffffff'),
        a: getDotIcon('a', '#ffffff'),
        b: getDotIcon('b', '#ffffff'),
        ab: getDotIcon('ab', '#ffffff'),
        c: getDotIcon('c', '#ffffff'),
      }) as Record<Mode, Texture>,
    [],
  )

  return (
    <group ref={rootRef} position={position} scale={scale}>
      {/* 範囲球（中心=看板の足元・水平距離で判定している目安） */}
      {shared.mode !== 'off' && (
        <group position={[0, 0.05, 0]}>
          <mesh ref={sphereRef} position={[0, 0, 0]} scale={[shared.radius, shared.radius, shared.radius]}>
            <sphereGeometry args={[1, 32, 24]} />
            <meshBasicMaterial color={activeColor} transparent opacity={0.1} depthWrite={false} side={2} />
          </mesh>
          <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} scale={[shared.radius, shared.radius, 1]}>
            <ringGeometry args={[0.97, 1.0, 64]} />
            <meshBasicMaterial color={activeColor} transparent opacity={0.55} depthWrite={false} side={2} />
          </mesh>
        </group>
      )}

      {/* 脚 x2 */}
      {[-0.45, 0.45].map((x) => (
        <mesh key={x} position={[x, 0.55, -0.08]} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 1.1, 12]} />
          <meshStandardMaterial color="#3a4350" metalness={0.6} roughness={0.5} />
        </mesh>
      ))}
      {/* 土台 */}
      <mesh position={[0, 0.04, -0.08]} receiveShadow>
        <boxGeometry args={[1.3, 0.08, 0.5]} />
        <meshStandardMaterial color="#2a313b" metalness={0.4} roughness={0.6} />
      </mesh>

      {/* 看板ボード（縦看板） */}
      <mesh position={[0, 1.35, -0.08]} castShadow>
        <boxGeometry args={[1.3, 1.7, 0.08]} />
        <meshStandardMaterial color="#f2ede1" roughness={0.85} />
      </mesh>
      {/* ボード縁 */}
      <mesh position={[0, 1.35, -0.085]}>
        <boxGeometry args={[1.38, 1.78, 0.04]} />
        <meshStandardMaterial color="#232b34" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.35, -0.055]}>
        <boxGeometry args={[1.3, 1.7, 0.02]} />
        <meshStandardMaterial color="#f2ede1" roughness={0.85} />
      </mesh>

      {/* 状態ランプ（誰かミュート中は点滅） */}
      <mesh ref={lampRef} position={[0, lampY, -0.08]}>
        <sphereGeometry args={[0.07, 16, 16]} />
        <meshStandardMaterial
          color="#111"
          emissive={activeColor}
          emissiveIntensity={shared.mode === 'off' ? 0.4 : 2.2}
        />
      </mesh>
      <pointLight position={[0, lampY + 0.15, 0.4]} color={activeColor} intensity={shared.mode === 'off' ? 0.4 : 2} distance={4} />

      {/* モードボタン4連（扇風機ポチ風・大きい当たり判定付き） */}
      {MODE_DEFS.map((m, i) => {
        const active = shared.mode === m.key
        const x = MODE_X[i] ?? 0
        return (
          <SafeInteractable
            key={m.key}
            id={`silence-kanban-mode-${m.key}`}
            interactionText={m.text}
            onInteract={() => setMode(m.key)}
          >
            <group position={[x, MODE_Y, 0.02]}>
              {/* 台座（ボタンより一回り小さく・縁がはみ出して帯に見えないよう） */}
              <mesh position={[0, 0, -0.045]}>
                <cylinderGeometry args={[BTN_R - 0.012, BTN_R - 0.012, 0.03, 24]} />
                <meshStandardMaterial color="#232b34" roughness={0.6} />
              </mesh>
              {/* ボタン本体＋ドット絵（ONで一緒に沈む） */}
              <group position={[0, 0, active ? -0.015 : 0.015]}>
                <mesh
                  onClick={handleClickMode(m.key)}
                  onPointerOver={handleOver}
                  onPointerOut={handleOut}
                  rotation={[Math.PI / 2, 0, 0]}
                >
                  <cylinderGeometry args={[BTN_R, BTN_R * 1.06, 0.07, 24]} />
                  {/* 無発光フラット発色：ON=モード色 / OFF=濃スレート（白アイコンが常に読める） */}
                  <meshBasicMaterial color={active ? m.color : '#39424d'} toneMapped={false} />
                </mesh>
                {/* ドット絵ピクトグラム（ボタン前面・発光なしでクッキリ） */}
                <mesh position={[0, 0, 0.037]}>
                  <planeGeometry args={[0.19, 0.19]} />
                  <meshBasicMaterial map={icons[m.key]} transparent toneMapped={false} />
                </mesh>
              </group>
              {/* ON中の白リング */}
              {active && (
                <mesh position={[0, 0, -0.028]} rotation={[0, 0, 0]}>
                  <torusGeometry args={[BTN_R + 0.045, 0.012, 8, 32]} />
                  <meshBasicMaterial color="#ffffff" transparent opacity={0.9} />
                </mesh>
              )}
              {/* 大きめ不可視ヒット領域（隣ボタンと被らない幅に） */}
              <mesh onClick={handleClickMode(m.key)} onPointerOver={handleOver} onPointerOut={handleOut}>
                <boxGeometry args={[0.22, 0.28, 0.2]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
            </group>
          </SafeInteractable>
        )
      })}

      {/* 範囲 + / -（操作盤・下段） */}
      <SafeInteractable
        id="silence-kanban-radius-minus"
        interactionText={`範囲を狭める（現在 ${shared.radius.toFixed(1)}m）`}
        onInteract={() => changeRadius(-RADIUS_STEP)}
      >
        <group position={[-0.32, 0.92, 0.02]}>
          <mesh position={[0, 0, 0]} onClick={handleClickRadius(-RADIUS_STEP)} onPointerOver={handleOver} onPointerOut={handleOut}>
            <boxGeometry args={[0.22, 0.22, 0.06]} />
            <meshStandardMaterial color="#31404f" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.035]}>
            <boxGeometry args={[0.12, 0.03, 0.02]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <mesh onClick={handleClickRadius(-RADIUS_STEP)} onPointerOver={handleOver} onPointerOut={handleOut}>
            <boxGeometry args={[0.34, 0.34, 0.2]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        </group>
      </SafeInteractable>
      <SafeInteractable
        id="silence-kanban-radius-plus"
        interactionText={`範囲を広げる（現在 ${shared.radius.toFixed(1)}m）`}
        onInteract={() => changeRadius(RADIUS_STEP)}
      >
        <group position={[0.32, 0.92, 0.02]}>
          <mesh position={[0, 0, 0]} onClick={handleClickRadius(RADIUS_STEP)} onPointerOver={handleOver} onPointerOut={handleOut}>
            <boxGeometry args={[0.22, 0.22, 0.06]} />
            <meshStandardMaterial color="#31404f" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.035]}>
            <boxGeometry args={[0.12, 0.03, 0.02]} />
            <meshBasicMaterial color="#7fe7ff" />
          </mesh>
          <mesh position={[0, 0, 0.035]}>
            <boxGeometry args={[0.03, 0.12, 0.02]} />
            <meshBasicMaterial color="#7fe7ff" />
          </mesh>
          <mesh onClick={handleClickRadius(RADIUS_STEP)} onPointerOver={handleOver} onPointerOut={handleOut}>
            <boxGeometry args={[0.34, 0.34, 0.2]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        </group>
      </SafeInteractable>

      {/* 範囲レベル表示（10連LED・数字なしでも分かる） */}
      <group position={[0, 0.92, 0.0]}>
        {Array.from({ length: 10 }, (_, i) => {
          const lit = shared.radius >= i + 1
          return (
            <mesh key={i} position={[-0.135 + i * 0.03, -0.19, 0.0]}>
              <boxGeometry args={[0.022, 0.05, 0.015]} />
              <meshBasicMaterial color={lit ? activeColor : '#4a545f'} transparent opacity={lit ? 1 : 0.5} />
            </mesh>
          )
        })}
      </group>
    </group>
  )
}
