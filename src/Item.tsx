/**
 * 沈黙の立て看板 v2。設計は design/blueprint-v2.md、寸法は design/layout.json、言葉は design/words.json。
 *
 * - 置いた場所を中心に、半径の内と外でボイスチャットを止めるゾーンを作る
 * - 看板ごとに別のゾーン（設定は置き場所ごとに同期）。止める判定は zones.ts のまとめ役が 1 か所で行う
 * - 本体のチャットの読み上げも声と同じ上書きで止まるので、看板で筆談して読み上げる手段を用意する
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  FrontSide,
  PlaneGeometry,
  ShaderMaterial,
  TextureLoader,
  Vector3,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
  type Texture,
} from 'three'
import {
  Interactable,
  TextInput,
  useInstanceEvent,
  useInstanceState,
  useItem,
  usePlacementState,
  useUsers,
  useVoiceVolumeOverride,
  useXRift,
} from '@xrift/world-components'
import { BASE, COLORS, CONSOLE, LIGHT_BOX, POLE, TALK, WORDS, ZONE, fill } from './data'
import { MODES, cleanTalk, inside as insideZone, stepRadius, talkVolume, type Mode } from './rules'
import { ICON_CELLS, LightBoxFace, SmallFace, drawConsolePrint, loadFont } from './text'
import { dropZone, evaluate, isLeader, mutedCount, putZone } from './zones'
import { holdSpeech, speak } from './speech'

export interface ItemProps {
  position?: [number, number, number]
  scale?: number
}

interface Shared {
  mode: Mode
  radius: number
  locked: boolean
}

const INITIAL: Shared = { mode: 'b', radius: ZONE.defaultRadius, locked: false }
/** ミュート判定の間隔（秒） */
const EVAL_INTERVAL = 0.3
const DEG = Math.PI / 180

/** ポチッという短いクリック音（押した本人だけ・失敗しても無視） */
function playPochi() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    const t0 = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(1800, t0)
    osc.frequency.exponentialRampToValueAtTime(900, t0 + 0.05)
    g.gain.setValueAtTime(0.05, t0)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07)
    osc.connect(g).connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + 0.1)
    window.setTimeout(() => void ctx.close().catch(() => {}), 300)
  } catch {
    // 音が出せなくても操作は続ける
  }
}

/** 絵のまとめ（4x2）の 1 コマだけを貼る板 */
function iconGeometry(key: string, size: number): PlaneGeometry {
  const g = new PlaneGeometry(size, size)
  const i = ICON_CELLS[key] ?? 0
  const u0 = (i % 4) / 4
  const v0 = 1 - (Math.floor(i / 4) + 1) / 2
  const uv = g.attributes.uv!
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.25, v0 + uv.getY(k) * 0.5)
  uv.needsUpdate = true
  return g
}

/** 範囲の端から立ち上がる光（下が濃く上へ消える） */
function makeWallMaterial() {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color('#3fc8ff') }, uOpacity: { value: 0.5 } },
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader:
      'uniform vec3 uColor; uniform float uOpacity; varying float vY; void main(){ gl_FragColor = vec4(uColor, uOpacity * pow(1.0 - vY, 1.6)); }',
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  })
}

/** 縁だけ光る半球（正面から見ると透け、縁ほど濃い） */
function makeDomeMaterial(side: typeof FrontSide | typeof BackSide) {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color('#3fc8ff') }, uOpacity: { value: 0.35 } },
    vertexShader:
      'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader:
      'uniform vec3 uColor; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(vN, vV)); gl_FragColor = vec4(uColor, uOpacity * (0.06 + pow(f, 3.0))); }',
    transparent: true,
    depthWrite: false,
    side,
    blending: AdditiveBlending,
  })
}

export const Item: React.FC<ItemProps> = (props) => (
  <Suspense fallback={null}>
    <Sign {...props} />
  </Suspense>
)

function Sign({ position = [0, 0, 0], scale = 1 }: ItemProps) {
  const { baseUrl } = useXRift()
  const { id, placedBy } = useItem()
  const placement = usePlacementState()
  const preview = placement.mode === 'preview'
  const [shared, setShared] = useInstanceState<Shared>(`silence-kanban-v2:${id}`, INITIAL)
  const { localUser, remoteUsers, getMovement, getLocalMovement } = useUsers()
  const voice = useVoiceVolumeOverride()

  const atlasTex = useLoader(TextureLoader, `${baseUrl}sk-icons.png`) as Texture
  const atlas = (atlasTex.image ?? null) as CanvasImageSource | null
  const [fontReady, setFontReady] = useState(false)
  useEffect(() => {
    let off = false
    void loadFont(`${baseUrl}sk-font.woff2`).then(() => !off && setFontReady(true))
    return () => {
      off = true
    }
  }, [baseUrl])

  const mode: Mode = MODES.includes(shared.mode) ? shared.mode : 'off'
  const radius = shared.radius
  const col = COLORS[mode]
  const isOwner = placedBy?.isLocalUser === true
  /** 鍵：置いた人が分からないときは常に開いている */
  const locked = shared.locked && placedBy != null
  const canOperate = !preview && (!locked || isOwner)

  // ------------------------------------------------------------ 位置と判定
  const rootRef = useRef<Group>(null)
  const center = useRef(new Vector3())
  const evalTimer = useRef(0)
  const [localInside, setLocalInside] = useState<boolean | null>(null)
  const [mutingNow, setMutingNow] = useState(0)
  const zoneKey = id

  useEffect(() => {
    const release = holdSpeech()
    return () => {
      release()
      dropZone(zoneKey, voice)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneKey])

  const posOf = useCallback((m: { position?: { x: number; z: number } } | null | undefined) => (m?.position ? { x: m.position.x, z: m.position.z } : null), [])

  useFrame((_, rawDelta) => {
    const root = rootRef.current
    if (!root) return
    evalTimer.current += Math.min(rawDelta, 0.1)
    if (evalTimer.current < EVAL_INTERVAL) return
    evalTimer.current = 0
    root.getWorldPosition(center.current)
    const zone = { x: center.current.x, z: center.current.z, radius, mode, live: !preview }
    putZone(zoneKey, zone)

    let local: { x: number; z: number } | null = null
    try {
      local = posOf(getLocalMovement())
    } catch {
      local = null
    }
    const inNow = local ? insideZone(zone, local.x, local.z) : null
    if (inNow !== localInside) setLocalInside(inNow)

    if (isLeader(zoneKey)) {
      const remotes = remoteUsers.map((u) => {
        let pos: { x: number; z: number } | null = null
        try {
          pos = posOf(getMovement(u.id))
        } catch {
          pos = null
        }
        return { id: u.id, pos }
      })
      evaluate(voice, local, remotes)
    }
    const n = mutedCount()
    if (n !== mutingNow) setMutingNow(n)
    if (import.meta.env.DEV) {
      ;(window as unknown as { __skDebug?: object }).__skDebug = {
        state: () => ({ id, mode, radius, locked, localInside: inNow, muted: mutedCount(), leader: isLeader(zoneKey), preview }),
      }
    }
  })

  // ------------------------------------------------------------ 操作
  const setMode = useCallback(
    (m: Mode) => {
      if (!canOperate) return
      playPochi()
      setShared((prev) => (prev.mode === m ? prev : { ...prev, mode: m }))
    },
    [canOperate, setShared],
  )
  const changeRadius = useCallback(
    (dir: 1 | -1) => {
      if (!canOperate) return
      playPochi()
      setShared((prev) => ({ ...prev, radius: stepRadius(ZONE.radiusSteps, prev.radius, dir) }))
    },
    [canOperate, setShared],
  )
  const toggleLock = useCallback(() => {
    if (!isOwner || preview) return
    playPochi()
    setShared((prev) => ({ ...prev, locked: !prev.locked }))
  }, [isOwner, preview, setShared])

  // ------------------------------------------------------------ 筆談
  const [talkShown, setTalkShown] = useState<{ name: string; text: string; until: number } | null>(null)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const lastFrom = useRef(new Map<string, number>())

  const show = useCallback((name: string, text: string) => {
    setTalkShown({ name, text, until: Date.now() + LIGHT_BOX.face.talk.seconds * 1000 })
  }, [])

  const emitTalk = useInstanceEvent<{ text: string }>(`silence-kanban-v2:talk:${id}`, ({ payload, senderId }) => {
    const t = Date.now()
    const prev = lastFrom.current.get(senderId) ?? 0
    if (t - prev < (TALK.cooldownSec - 1) * 1000) return
    lastFrom.current.set(senderId, t)
    const text = cleanTalk(String(payload?.text ?? ''), TALK.maxChars)
    if (!text) return
    const name = remoteUsers.find((u) => u.id === senderId)?.displayName ?? 'だれか'
    show(name, text)
    let vol: number | null = null
    try {
      const me = posOf(getLocalMovement())
      if (me) vol = talkVolume(Math.hypot(me.x - center.current.x, me.z - center.current.z), radius, TALK.hearExtra)
    } catch {
      vol = null
    }
    if (vol != null) speak(text, vol)
  })

  const sendTalk = useCallback(
    (value: string) => {
      if (preview || Date.now() < cooldownUntil) return
      const text = cleanTalk(value, TALK.maxChars)
      if (!text) return
      emitTalk({ text })
      setCooldownUntil(Date.now() + TALK.cooldownSec * 1000)
      show(localUser?.displayName ?? 'あなた', text)
      speak(text, 1)
    },
    [preview, cooldownUntil, emitTalk, show, localUser],
  )

  // 筆談の表示と待ち時間の数字を 1 秒ごとに進める
  const ticking = (talkShown && talkShown.until > now) || cooldownUntil > now
  useEffect(() => {
    if (!ticking) return
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [ticking])
  const talkVisible = talkShown && talkShown.until > now ? talkShown : null
  const coolLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000))

  if (import.meta.env.DEV) {
    ;(window as unknown as { __skOps?: object }).__skOps = { setMode, changeRadius, toggleLock, sendTalk, show }
  }

  // ------------------------------------------------------------ 面の絵
  const face = useMemo(() => new LightBoxFace(), [])
  const print = useMemo(() => new SmallFace(CONSOLE.size[0], CONSOLE.size[1], 1000), [])
  const display = useMemo(() => new SmallFace(CONSOLE.row2.display.size[0], CONSOLE.row2.display.size[1]), [])
  const talkFace = useMemo(() => new SmallFace(CONSOLE.row2.talk.size[0], CONSOLE.row2.talk.size[1]), [])
  const lockFace = useMemo(() => new SmallFace(CONSOLE.lock.size, CONSOLE.lock.size), [])
  useEffect(
    () => () => {
      face.dispose()
      print.dispose()
      display.dispose()
      talkFace.dispose()
      lockFace.dispose()
    },
    [face, print, display, talkFace, lockFace],
  )

  const lit = localInside === true && mode !== 'off'
  useEffect(() => {
    face.draw({ mode, inside: preview ? null : localInside, talk: talkVisible }, atlas)
  }, [face, mode, localInside, talkVisible, atlas, fontReady, preview])
  useEffect(() => {
    const mk = CONSOLE.modeKeys
    drawConsolePrint(
      print,
      MODES.map((m, i) => ({ u: mk.u[i]!, v: mk.label.v, text: WORDS.modes[m].key, color: m === mode ? COLORS[m] : COLORS.print })),
      mk.label.height,
      lit ? col : '#2c343e',
    )
  }, [print, mode, lit, col, fontReady])
  useEffect(() => {
    display.draw({ bg: '#061015', fg: mode === 'off' ? '#9aa3ad' : col, text: `${radius.toFixed(1)} m`, size: 0.05, border: mode === 'off' ? '#3a434e' : col })
  }, [display, radius, col, mode, fontReady])
  useEffect(() => {
    const cool = coolLeft > 0
    talkFace.draw({
      bg: cool ? '#3a434e' : '#e9edf2',
      fg: cool ? '#c9d2da' : '#11161c',
      text: cool ? fill(WORDS.talk.cooldown, { s: coolLeft }) : WORDS.talk.key,
      size: 0.034,
      icon: 'talk',
      atlas,
    })
  }, [talkFace, coolLeft, atlas, fontReady])
  useEffect(() => {
    lockFace.draw({ bg: locked ? '#c0392b' : '#3a434e', fg: '#ffffff', text: '鍵', size: 0.022 })
  }, [lockFace, locked, fontReady])

  // ------------------------------------------------------------ 範囲の見た目
  const wallMat = useMemo(() => makeWallMaterial(), [])
  const domeOut = useMemo(() => makeDomeMaterial(FrontSide), [])
  const domeIn = useMemo(() => makeDomeMaterial(BackSide), [])
  const ringRef = useRef<Mesh>(null)
  const edgeRef = useRef<Mesh>(null)
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const c = new Color(col)
    wallMat.uniforms.uColor!.value.copy(c)
    domeOut.uniforms.uColor!.value.copy(c)
    domeIn.uniforms.uColor!.value.copy(c)
    wallMat.uniforms.uOpacity!.value = lit ? 0.75 : 0.4
    domeOut.uniforms.uOpacity!.value = lit ? 0.18 : 0.3
    domeIn.uniforms.uOpacity!.value = lit ? 0.22 : 0.0
    const ring = ringRef.current?.material as MeshBasicMaterial | undefined
    if (ring) ring.opacity = lit ? 0.9 : 0.55
    const edge = edgeRef.current?.material as MeshBasicMaterial | undefined
    // 自分の端末が誰かを止めている間は、台座の縁がゆっくり脈打つ
    if (edge) edge.opacity = mutingNow > 0 ? 0.7 + Math.sin(t * 4) * 0.3 : lit ? 1 : 0.6
  })

  // ------------------------------------------------------------ 形
  const tilt = -(90 - CONSOLE.tiltDeg) * DEG
  const mk = CONSOLE.modeKeys
  const r2 = CONSOLE.row2
  const keyZ = CONSOLE.size[2] / 2
  const [bw, bh, bd] = LIGHT_BOX.size as [number, number, number]
  const sideCol = mode === 'off' ? '#4b545e' : col
  const iconGeos = useMemo(() => Object.fromEntries(MODES.map((m) => [m, iconGeometry(m, mk.icon)])) as Record<Mode, PlaneGeometry>, [mk.icon])
  const lockedText = WORDS.lock.locked
  const inv = 1 / scale

  return (
    <group ref={rootRef} position={position} scale={scale}>
      {/* 範囲（看板の大きさを変えても範囲は m のまま） */}
      {mode !== 'off' && (
        <group scale={inv}>
          <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
            <ringGeometry args={[Math.max(0.01, radius - ZONE.ringWidth), radius, 96]} />
            <meshBasicMaterial color={col} transparent opacity={0.55} depthWrite={false} side={DoubleSide} toneMapped={false} />
          </mesh>
          <mesh position={[0, ZONE.wallHeight / 2, 0]} material={wallMat}>
            <cylinderGeometry args={[radius, radius, ZONE.wallHeight, 96, 1, true]} />
          </mesh>
          <mesh scale={radius} material={domeOut}>
            <sphereGeometry args={[1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh scale={radius} material={domeIn}>
            <sphereGeometry args={[1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
        </group>
      )}

      {/* 台座 */}
      <mesh position={[0, BASE.height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[BASE.radius, BASE.radius * 1.04, BASE.height, 48]} />
        <meshStandardMaterial color={COLORS.body} metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh ref={edgeRef} position={[0, BASE.edgeLight.y, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[BASE.edgeLight.radius * 1.02, BASE.edgeLight.tube, 10, 64]} />
        <meshBasicMaterial color={sideCol} transparent opacity={0.6} toneMapped={false} />
      </mesh>

      {/* 支柱 */}
      <mesh position={[0, (POLE.y0 + POLE.y1) / 2, POLE.z]} castShadow>
        <cylinderGeometry args={[POLE.radius, POLE.radius, POLE.y1 - POLE.y0, 20]} />
        <meshStandardMaterial color={COLORS.bodyLight} metalness={0.6} roughness={0.45} />
      </mesh>

      {/* 表示灯 */}
      <group position={LIGHT_BOX.center as [number, number, number]}>
        <mesh position={[0, -bh / 2 - (LIGHT_BOX.bracket.y1 - LIGHT_BOX.bracket.y0) / 2 + 0.005, 0]}>
          <boxGeometry args={LIGHT_BOX.bracket.size as [number, number, number]} />
          <meshStandardMaterial color={COLORS.bodyLight} metalness={0.6} roughness={0.45} />
        </mesh>
        <mesh castShadow>
          <boxGeometry args={[bw - 0.012, bh - 0.012, bd]} />
          <meshStandardMaterial color={COLORS.panel} roughness={0.6} />
        </mesh>
        {/* 側面（厚み）も光る */}
        {[-1, 1].map((s) => (
          <mesh key={`x${s}`} position={[(s * bw) / 2, 0, 0]}>
            <boxGeometry args={[0.012, bh, bd]} />
            <meshBasicMaterial color={sideCol} toneMapped={false} />
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <mesh key={`y${s}`} position={[0, (s * bh) / 2, 0]}>
            <boxGeometry args={[bw, 0.012, bd]} />
            <meshBasicMaterial color={sideCol} toneMapped={false} />
          </mesh>
        ))}
        <mesh position={[0, 0, bd / 2 + 0.001]}>
          <planeGeometry args={[bw - 0.012, bh - 0.012]} />
          <meshBasicMaterial map={face.tex} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -bd / 2 - 0.001]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[bw - 0.012, bh - 0.012]} />
          <meshBasicMaterial map={face.tex} toneMapped={false} />
        </mesh>
      </group>

      {/* 操作盤 */}
      <mesh
        position={[0, CONSOLE.arm.from[1]!, (CONSOLE.arm.from[2]! + CONSOLE.arm.to[2]!) / 2]}
      >
        <boxGeometry args={[CONSOLE.arm.size[0]!, CONSOLE.arm.size[1]!, CONSOLE.arm.to[2]! - CONSOLE.arm.from[2]!]} />
        <meshStandardMaterial color={COLORS.bodyLight} metalness={0.6} roughness={0.45} />
      </mesh>
      <group position={CONSOLE.center as [number, number, number]} rotation={[tilt, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={CONSOLE.size as [number, number, number]} />
          <meshStandardMaterial color={COLORS.body} roughness={0.55} />
        </mesh>
        <mesh position={[0, 0, keyZ + 0.001]}>
          <planeGeometry args={[CONSOLE.size[0]!, CONSOLE.size[1]!]} />
          <meshBasicMaterial map={print.tex} toneMapped={false} />
        </mesh>

        {MODES.map((m, i) => (
          <Key
            key={m}
            id={`${id}:mode-${m}`}
            u={mk.u[i]!}
            v={mk.v}
            w={mk.size}
            h={mk.size}
            z={keyZ}
            pressed={mode === m}
            color={mode === m ? COLORS[m] : '#3a434e'}
            enabled={!preview}
            hint={locked && !isOwner ? lockedText : WORDS.modes[m].hint}
            onPress={() => setMode(m)}
          >
            <mesh geometry={iconGeos[m]} position={[0, 0, mk.depth + 0.0015]}>
              <meshBasicMaterial map={atlasTex} color={mode === m ? '#0b0f13' : '#ffffff'} transparent toneMapped={false} depthWrite={false} />
            </mesh>
          </Key>
        ))}

        <Key
          id={`${id}:radius-minus`}
          u={r2.minus.u}
          v={r2.v}
          w={r2.minus.size}
          h={r2.minus.size}
          z={keyZ}
          color="#3a434e"
          enabled={!preview}
          hint={locked && !isOwner ? lockedText : fill(WORDS.radius.minus, { r: radius.toFixed(1) })}
          onPress={() => changeRadius(-1)}
        >
          <mesh position={[0, 0, mk.depth + 0.002]}>
            <planeGeometry args={[0.045, 0.009]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
        </Key>
        <Key
          id={`${id}:radius-plus`}
          u={r2.plus.u}
          v={r2.v}
          w={r2.plus.size}
          h={r2.plus.size}
          z={keyZ}
          color="#3a434e"
          enabled={!preview}
          hint={locked && !isOwner ? lockedText : fill(WORDS.radius.plus, { r: radius.toFixed(1) })}
          onPress={() => changeRadius(1)}
        >
          <mesh position={[0, 0, mk.depth + 0.002]}>
            <planeGeometry args={[0.045, 0.009]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, mk.depth + 0.002]}>
            <planeGeometry args={[0.009, 0.045]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
        </Key>

        {/* 範囲の数字 */}
        <mesh position={[r2.display.u, r2.v, keyZ + 0.002]}>
          <planeGeometry args={r2.display.size as [number, number]} />
          <meshBasicMaterial map={display.tex} toneMapped={false} />
        </mesh>

        {/* 文字で話す（公式の TextInput が入力画面を出す） */}
        <group position={[r2.talk.u, r2.v, keyZ]}>
          <mesh position={[0, 0, mk.depth / 2]}>
            <boxGeometry args={[r2.talk.size[0]!, r2.talk.size[1]!, mk.depth]} />
            <meshStandardMaterial color="#cfd6dd" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0, mk.depth + 0.001]}>
            <planeGeometry args={r2.talk.size as [number, number]} />
            <meshBasicMaterial map={talkFace.tex} transparent toneMapped={false} />
          </mesh>
          {!preview && (
            <TextInput
              id={`${id}:talk`}
              placeholder={WORDS.talk.placeholder}
              maxLength={TALK.maxChars}
              interactionText={coolLeft > 0 ? fill(WORDS.talk.cooldown, { s: coolLeft }) : WORDS.talk.hint}
              disabled={coolLeft > 0}
              onSubmit={sendTalk}
            >
              <HitBox w={r2.talk.size[0]!} h={r2.talk.size[1]!} />
            </TextInput>
          )}
        </group>

        {/* 鍵（置いた人だけが掛けられる） */}
        <group position={[CONSOLE.lock.u, CONSOLE.lock.v, keyZ]}>
          <mesh position={[0, 0, 0.006]}>
            <boxGeometry args={[CONSOLE.lock.size, CONSOLE.lock.size, 0.012]} />
            <meshStandardMaterial color="#2c343e" />
          </mesh>
          <mesh position={[0, 0, 0.0125]}>
            <planeGeometry args={[CONSOLE.lock.size, CONSOLE.lock.size]} />
            <meshBasicMaterial map={lockFace.tex} transparent toneMapped={false} />
          </mesh>
          {!preview && (
            <Interactable
              id={`${id}:lock`}
              interactionText={isOwner ? (locked ? '鍵を外す（だれでも操作できるようにする）' : '鍵を掛ける（置いた人だけ操作できるようにする）') : locked ? WORDS.lock.closed : WORDS.lock.open}
              onInteract={toggleLock}
            >
              <HitBox w={0.07} h={0.07} />
            </Interactable>
          )}
        </group>
      </group>
    </group>
  )
}

/** 見えない当たり判定。盤の手前へ厚くとり、VR の手が浅くても深くても入る */
function HitBox({ w, h }: { w: number; h: number }) {
  return (
    <mesh position={[0, 0, CONSOLE.hitDepth / 2]}>
      <boxGeometry args={[w, h, CONSOLE.hitDepth]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
  )
}

function Key({
  id,
  u,
  v,
  w,
  h,
  z,
  pressed = false,
  color,
  enabled,
  hint,
  onPress,
  children,
}: {
  id: string
  u: number
  v: number
  w: number
  h: number
  z: number
  pressed?: boolean
  color: string
  enabled: boolean
  hint: string
  onPress: () => void
  children?: ReactNode
}) {
  const mk = CONSOLE.modeKeys
  const lift = pressed ? mk.depth - mk.pressDepth : mk.depth
  return (
    <group position={[u, v, z]}>
      <group position={[0, 0, lift - mk.depth]}>
        <mesh position={[0, 0, mk.depth / 2]}>
          <boxGeometry args={[w, h, mk.depth]} />
          <meshStandardMaterial color={color} emissive={pressed ? color : '#000000'} emissiveIntensity={pressed ? 0.6 : 0} roughness={0.45} />
        </mesh>
        {children}
      </group>
      {pressed && (
        <mesh position={[0, 0, 0.002]}>
          <planeGeometry args={[w + 0.016, h + 0.016]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      )}
      {enabled && (
        <Interactable id={id} interactionText={hint} onInteract={onPress}>
          <HitBox w={w + 0.02} h={h + 0.02} />
        </Interactable>
      )}
    </group>
  )
}
