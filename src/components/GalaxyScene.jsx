import { Component, useCallback, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { getCakeLayout, getConstellationLayout, getHeartLayout } from '../utils/sceneLayout.js'
import {
  computeCardScrollPose,
  computeScrollCameraPose,
  getChapterTimelineState,
} from '../utils/memoriesTimeline.js'
import { MEMORIES } from '../data/memories.js'
import BirthdayCake from './BirthdayCake.jsx'
import CakeCelebrationBackdrop from './CakeCelebrationBackdrop.jsx'
import GalaxyBackgroundEngine from './GalaxyBackgroundEngine.jsx'
import Heart from './Heart.jsx'
import LoveLetter3D from './LoveLetter3D.jsx'
import MemoryConstellation from './MemoryConstellation.jsx'

/**
 * Defensive boundary so the narrative UI remains interactive even if WebGL
 * initialization fails in a restricted browser environment.
 */
class SceneErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, prevResetKey: props.resetKey }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  static getDerivedStateFromProps(nextProps, prevState) {
    if (nextProps.resetKey !== prevState.prevResetKey) {
      return { hasError: false, prevResetKey: nextProps.resetKey }
    }
    return null
  }

  componentDidCatch(error, info) {
    console.error('[GalaxyScene] WebGL scene error caught by SceneErrorBoundary:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return null
    }
    return this.props.children
  }
}

const HEART_BURST_COLORS = [
  new THREE.Color('#FF78CF'),
  new THREE.Color('#B895FF'),
  new THREE.Color('#EADCFB'),
  new THREE.Color('#9B5DE5'),
]

const CANDLE_BURST_COLORS = [
  new THREE.Color('#FF78CF'),
  new THREE.Color('#B895FF'),
  new THREE.Color('#FFD269'),
  new THREE.Color('#EADCFB'),
]

const CAKE_DEFAULT_POS = new THREE.Vector3(0, 1.85, 8.15)
const CAKE_CUT_POS = new THREE.Vector3(0, 4.95, 5.65)
const CAKE_TOP_POS = new THREE.Vector3(0, 7.35, 2.35)
const CAKE_TARGET = new THREE.Vector3(0, -0.05, 0)
const HERO_POS = new THREE.Vector3(0, 0, 7.5)
const HERO_TARGET = new THREE.Vector3(0, 0, 0)
const LETTER_POS = new THREE.Vector3(0, 0, 7.6)
const LETTER_TARGET = new THREE.Vector3(0, 0, 0)
const MEMORIES_TARGET = new THREE.Vector3(0, 0, 0)

const CAMERA_MIN_DIST = 3.6
const CAMERA_MAX_DIST = 12.5
const MEMORIES_MIN_DIST = 3.2
const MEMORIES_MAX_DIST = 18.0

function smootherstep01(t) {
  const u = THREE.MathUtils.clamp(t, 0, 1)
  return u * u * u * (u * (u * 6 - 15) + 10)
}

/**
 * Generates an in-memory soft circular particle sprite for celebration bursts.
 */
function createParticleTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const center = size / 2
    const gradient = ctx.createRadialGradient(center, center, 1, center, center, center)
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
    gradient.addColorStop(0.35, 'rgba(234, 220, 251, 0.82)')
    gradient.addColorStop(1, 'rgba(234, 220, 251, 0)')

    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }

  return new THREE.CanvasTexture(canvas)
}

/**
 * Reusable lightweight procedural particle burst supporting the heart pulse,
 * restrained all-candles-lit burst, and Make-a-Wish celebration burst.
 */
function ParticleBurst({
  signal,
  triggerRef,
  triggerKey,
  resolvePosition,
  position,
  scale,
  count,
  palette = HEART_BURST_COLORS,
  spread = 1.35,
  duration = 1.15,
  upwardBias = 0.22,
  particleSize = 0.19,
  reducedMotion,
}) {
  const pointsRef = useRef(null)
  const materialRef = useRef(null)
  const activeRef = useRef(false)
  const ageRef = useRef(0)
  const lastSignalRef = useRef(signal ?? 0)

  const particleTexture = useMemo(() => createParticleTexture(), [])

  const { geometry, basePositions, velocities } = useMemo(() => {
    const positions = new Float32Array(count * 3)
    const starts = new Float32Array(count * 3)
    const dirs = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      const phi = Math.acos(1 - 2 * t)
      const theta = Math.PI * (1 + Math.sqrt(5)) * i

      const dirX = Math.sin(phi) * Math.cos(theta)
      const dirY = Math.sin(phi) * Math.sin(theta)
      const dirZ = Math.cos(phi) * 0.65

      const startRadius = 0.35 + (i % 5) * 0.08
      const speed = 1.45 + (i % 7) * 0.34

      starts[i * 3] = dirX * startRadius
      starts[i * 3 + 1] = dirY * startRadius
      starts[i * 3 + 2] = dirZ * startRadius

      positions[i * 3] = starts[i * 3]
      positions[i * 3 + 1] = starts[i * 3 + 1]
      positions[i * 3 + 2] = starts[i * 3 + 2]

      dirs[i * 3] = dirX * speed
      dirs[i * 3 + 1] = dirY * speed + upwardBias
      dirs[i * 3 + 2] = dirZ * speed

      const col = palette[i % palette.length]
      colors[i * 3] = col.r
      colors[i * 3 + 1] = col.g
      colors[i * 3 + 2] = col.b
    }

    const buf = new THREE.BufferGeometry()
    buf.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    buf.setAttribute('color', new THREE.BufferAttribute(colors, 3))

    return {
      geometry: buf,
      basePositions: starts,
      velocities: dirs,
    }
  }, [count, palette, upwardBias])

  useEffect(() => {
    return () => {
      geometry.dispose()
      particleTexture.dispose()
    }
  }, [geometry, particleTexture])

  useEffect(() => {
    if (signal !== lastSignalRef.current) {
      lastSignalRef.current = signal
      activeRef.current = true
      ageRef.current = 0
    }
  }, [signal])

  useFrame((_, delta) => {
    if (triggerRef?.current && triggerKey) {
      const nextSig = triggerRef.current[triggerKey] || 0
      if (nextSig !== lastSignalRef.current) {
        lastSignalRef.current = nextSig
        activeRef.current = true
        ageRef.current = 0
        if (resolvePosition && pointsRef.current) {
          const nextPos = resolvePosition()
          if (nextPos) pointsRef.current.position.set(nextPos[0], nextPos[1], nextPos[2])
        }
      }
    }

    if (!activeRef.current || !pointsRef.current || !materialRef.current) return

    const safeDelta = Math.min(delta, 0.05)
    const activeDuration = reducedMotion ? Math.min(0.5, duration * 0.45) : duration
    ageRef.current += safeDelta
    const progress = Math.min(1, ageRef.current / activeDuration)

    if (progress >= 1) {
      activeRef.current = false
      materialRef.current.opacity = 0
      return
    }

    const eased = 1 - Math.pow(1 - progress, 3)
    const spreadScale = reducedMotion ? spread * 0.42 : spread
    const posAttr = pointsRef.current.geometry.attributes.position
    const array = posAttr.array

    for (let i = 0; i < count; i++) {
      const idx = i * 3
      array[idx] = basePositions[idx] + velocities[idx] * eased * spreadScale
      array[idx + 1] =
        basePositions[idx + 1] +
        velocities[idx + 1] * eased * spreadScale -
        progress * progress * 0.22
      array[idx + 2] = basePositions[idx + 2] + velocities[idx + 2] * eased * spreadScale
    }

    posAttr.needsUpdate = true
    const fadeIn = Math.min(1, progress * 5)
    const fadeOut = Math.pow(1 - progress, 1.7)
    materialRef.current.opacity = 0.92 * fadeIn * fadeOut
  })

  return (
    <points
      ref={pointsRef}
      position={position}
      scale={scale}
      geometry={geometry}
      frustumCulled={false}
    >
      <pointsMaterial
        ref={materialRef}
        map={particleTexture}
        size={reducedMotion ? particleSize * 0.78 : particleSize}
        sizeAttenuation
        transparent
        opacity={0}
        vertexColors
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}

/**
 * Coordinates smooth camera transitions for phase changes and toolbar presets,
 * handing complete control to OrbitControls once settled or when the user
 * drags, scrolls, or pinches.
 */
function CameraController({
  phase,
  cakeMode,
  cameraPreset,
  selectedMemoryId,
  memoriesResetSignal,
  memoriesFocusSignal,
  memoriesScrollRef,
  orbitZoomEnabled,
  reducedMotion,
  isOrbitingRef,
}) {
  const controlsRef = useRef(null)
  const transitionActiveRef = useRef(false)
  const flightRef = useRef({
    active: false,
    elapsed: 0,
    duration: 1.35,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    startFov: 42,
    goalPos: new THREE.Vector3(),
    goalTarget: new THREE.Vector3(),
    goalFov: 42,
    arcLift: 0,
    trackLiveScroll: false,
  })
  const userManualOrbitRef = useRef(false)
  const orbitCooldownRef = useRef(0)
  const rollRef = useRef(0)
  const useSphericalArcRef = useRef(false)
  const goalPosRef = useRef(HERO_POS.clone())
  const goalTargetRef = useRef(HERO_TARGET.clone())
  const lookTargetRef = useRef(HERO_TARGET.clone())
  const lastPhaseRef = useRef(phase)
  const lastCakeModeRef = useRef(cakeMode)
  const lastPresetIdRef = useRef(cameraPreset?.id ?? 0)
  const lastSelectedMemoryRef = useRef(selectedMemoryId)
  const lastMemoriesResetRef = useRef(memoriesResetSignal)
  const lastMemoriesFocusRef = useRef(memoriesFocusSignal)
  const lastOrbitZoomRef = useRef(orbitZoomEnabled)

  const cameraState = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const size = useThree((state) => state.size)
  const isCoarsePointer = size.width < 900
  const isMobileViewport = size.width < 768

  // OrbitControls mutates canvas touchAction to 'none' on connect and never restores it on disable.
  useEffect(() => {
    const dom = gl?.domElement
    if (!dom) return
    dom.style.touchAction =
      phase === 'memories' && !orbitZoomEnabled && !selectedMemoryId
        ? 'pan-y'
        : phase === 'cake' || phase === 'memories'
          ? 'none'
          : 'manipulation'
  }, [gl, phase, orbitZoomEnabled, selectedMemoryId])

  // Resolve a card's exact GSAP-timeline-synchronized 3D world position when clicking/focusing
  const getActiveCardPosition = useCallback(
    (memoryId) => {
      const idx = MEMORIES.findIndex((m) => m.id === memoryId)
      if (idx === -1) return null
      const memory = MEMORIES[idx]
      const layout = getConstellationLayout(size)
      const p = memoriesScrollRef?.current?.progress ?? 0
      const timeline = getChapterTimelineState(p)
      const camPose = computeScrollCameraPose(p, layout, isMobileViewport)

      const basePosition = [
        memory.position[0] * layout.spreadX,
        memory.position[1] * layout.spreadY + layout.offsetY,
        memory.position[2] * layout.spreadZ,
      ]

      const cardPose = computeCardScrollPose({
        memory,
        index: idx,
        basePosition,
        finalePosition: null,
        timeline,
        cameraPose: camPose,
        layout,
        isMobile: isMobileViewport,
        isSelected: true,
      })

      return { px: cardPose.x, py: cardPose.y, pz: cardPose.z + 0.28, scrollP: p }
    },
    [isMobileViewport, memoriesScrollRef, size],
  )

  const resolveMemoryFocusFraming = useCallback(
    (memoryId, closer = false) => {
      const coords = getActiveCardPosition(memoryId)
      if (!coords) return null
      const heroVisibleOffset = !isMobileViewport && coords.scrollP < 0.08 ? 0.16 : 0.03
      const desktopRightShift = isMobileViewport ? 0 : 0.44
      const mobileBottomPanelShift = isMobileViewport ? -0.52 : 0
      const inspectDist = isMobileViewport
        ? closer
          ? 4.95
          : 5.45
        : closer
          ? 4.25
          : 4.78

      return {
        targetX: coords.px + desktopRightShift,
        targetY: coords.py + heroVisibleOffset + mobileBottomPanelShift,
        targetZ: coords.pz,
        camX: coords.px + desktopRightShift * 0.88,
        camY: coords.py + heroVisibleOffset + mobileBottomPanelShift + 0.04,
        camZ: coords.pz + inspectDist,
      }
    },
    [getActiveCardPosition, isMobileViewport],
  )

  const beginMemoriesCameraFlight = useCallback(
    (goalPos, goalTarget, { duration, arcLift = 0, trackLiveScroll = false, goalFov = 42 } = {}) => {
      const fl = flightRef.current
      fl.startPos.copy(cameraState.position)
      if (controlsRef.current) {
        fl.startTarget.copy(controlsRef.current.target)
        controlsRef.current.enabled = false
      } else {
        fl.startTarget.copy(goalTargetRef.current)
      }
      fl.startFov = cameraState.fov || 42
      fl.goalPos.copy(goalPos)
      fl.goalTarget.copy(goalTarget)
      fl.goalFov = goalFov
      fl.duration = Math.max(0.18, duration ?? (reducedMotion ? 0.24 : 1.35))
      fl.elapsed = 0
      fl.arcLift = reducedMotion ? 0 : arcLift
      fl.trackLiveScroll = trackLiveScroll
      fl.active = true

      goalPosRef.current.copy(goalPos)
      goalTargetRef.current.copy(goalTarget)
      useSphericalArcRef.current = false
      transitionActiveRef.current = true
    },
    [cameraState, reducedMotion],
  )

  // Handle phase transitions (opening/entered <-> cake <-> memories <-> letter)
  useEffect(() => {
    if (phase === lastPhaseRef.current) return
    lastPhaseRef.current = phase
    userManualOrbitRef.current = false
    orbitCooldownRef.current = 0
    flightRef.current.active = false

    if (phase === 'cake') {
      goalPosRef.current.copy(cakeMode === 'cut' ? CAKE_CUT_POS : CAKE_DEFAULT_POS)
      goalTargetRef.current.copy(CAKE_TARGET)
      useSphericalArcRef.current = false
      transitionActiveRef.current = true
    } else if (phase === 'memories') {
      const layout = getConstellationLayout(size)
      const pose = computeScrollCameraPose(memoriesScrollRef?.current?.progress ?? 0, layout, isMobileViewport)
      cameraState.position.set(pose.camX, pose.camY, pose.camZ)
      if (controlsRef.current) {
        controlsRef.current.target.set(pose.tgtX, pose.tgtY, pose.tgtZ)
        controlsRef.current.update()
      }
      goalPosRef.current.set(pose.camX, pose.camY, pose.camZ)
      goalTargetRef.current.set(pose.tgtX, pose.tgtY, pose.tgtZ)
      useSphericalArcRef.current = false
      lastSelectedMemoryRef.current = selectedMemoryId
      // Start memories scroll choreography immediately responsive from frame 0
      transitionActiveRef.current = false
      return
    } else if (phase === 'letter') {
      goalPosRef.current.copy(LETTER_POS)
      goalTargetRef.current.copy(LETTER_TARGET)
      useSphericalArcRef.current = false
      transitionActiveRef.current = true
    } else {
      goalPosRef.current.copy(HERO_POS)
      goalTargetRef.current.copy(HERO_TARGET)
      useSphericalArcRef.current = false
      transitionActiveRef.current = true
    }
  }, [phase, cakeMode, cameraState, size, selectedMemoryId, isMobileViewport, memoriesScrollRef])

  // Smoothly focus camera on selected memory or return cleanly to CURRENT scroll chapter waypoint
  useEffect(() => {
    if (phase !== 'memories') {
      lastSelectedMemoryRef.current = selectedMemoryId
      return
    }
    if (selectedMemoryId === lastSelectedMemoryRef.current) return
    lastSelectedMemoryRef.current = selectedMemoryId

    if (selectedMemoryId) {
      const framing = resolveMemoryFocusFraming(selectedMemoryId, false)
      if (framing) {
        const nextGoal = new THREE.Vector3(framing.camX, framing.camY, framing.camZ)
        const nextTarget = new THREE.Vector3(framing.targetX, framing.targetY, framing.targetZ)
        const dist = cameraState.position.distanceTo(nextGoal)
        const lateral = Math.hypot(
          nextGoal.x - cameraState.position.x,
          nextGoal.y - cameraState.position.y,
        )
        const duration = reducedMotion
          ? 0.24
          : THREE.MathUtils.clamp(1.12 + dist * 0.052, 1.24, 1.72)
        const arcLift = Math.min(1.35, Math.max(0, lateral - 1.1) * 0.24)
        beginMemoriesCameraFlight(nextGoal, nextTarget, {
          duration,
          arcLift,
          trackLiveScroll: false,
          goalFov: 41.2,
        })
      }
    } else if (!orbitZoomEnabled && !userManualOrbitRef.current) {
      const layout = getConstellationLayout(size)
      const p = memoriesScrollRef?.current?.progress ?? 0
      const pose = computeScrollCameraPose(p, layout, isMobileViewport)
      const nextGoal = new THREE.Vector3(pose.camX, pose.camY, pose.camZ)
      const nextTarget = new THREE.Vector3(pose.tgtX, pose.tgtY, pose.tgtZ)
      const dist = cameraState.position.distanceTo(nextGoal)
      const duration = reducedMotion ? 0.22 : THREE.MathUtils.clamp(0.88 + dist * 0.04, 0.94, 1.35)
      beginMemoriesCameraFlight(nextGoal, nextTarget, {
        duration,
        arcLift: 0,
        trackLiveScroll: true,
        goalFov: pose.fov,
      })
    }
  }, [
    phase,
    selectedMemoryId,
    size,
    isMobileViewport,
    memoriesScrollRef,
    orbitZoomEnabled,
    cameraState,
    reducedMotion,
    resolveMemoryFocusFraming,
    beginMemoriesCameraFlight,
  ])

  // Handle explicit "Focus in 3D" button inside detail panel
  useEffect(() => {
    if (memoriesFocusSignal === lastMemoriesFocusRef.current) return
    lastMemoriesFocusRef.current = memoriesFocusSignal
    if (phase !== 'memories' || !selectedMemoryId) return

    const framing = resolveMemoryFocusFraming(selectedMemoryId, true)
    if (framing) {
      userManualOrbitRef.current = false
      const nextGoal = new THREE.Vector3(framing.camX, framing.camY, framing.camZ)
      const nextTarget = new THREE.Vector3(framing.targetX, framing.targetY, framing.targetZ)
      const dist = cameraState.position.distanceTo(nextGoal)
      const duration = reducedMotion ? 0.24 : THREE.MathUtils.clamp(1.0 + dist * 0.048, 1.08, 1.55)
      beginMemoriesCameraFlight(nextGoal, nextTarget, {
        duration,
        arcLift: 0.25,
        trackLiveScroll: false,
        goalFov: 40.5,
      })
    }
  }, [
    memoriesFocusSignal,
    phase,
    selectedMemoryId,
    cameraState,
    reducedMotion,
    resolveMemoryFocusFraming,
    beginMemoriesCameraFlight,
  ])

  // Smoothly restore current scroll waypoint when returning from manual 3D Orbit mode
  useEffect(() => {
    const wasOrbit = lastOrbitZoomRef.current
    lastOrbitZoomRef.current = orbitZoomEnabled
    if (phase !== 'memories') return

    if (!orbitZoomEnabled && wasOrbit) {
      userManualOrbitRef.current = false
      orbitCooldownRef.current = 0
      if (!selectedMemoryId) {
        const layout = getConstellationLayout(size)
        const p = memoriesScrollRef?.current?.progress ?? 0
        const pose = computeScrollCameraPose(p, layout, isMobileViewport)
        const nextGoal = new THREE.Vector3(pose.camX, pose.camY, pose.camZ)
        const nextTarget = new THREE.Vector3(pose.tgtX, pose.tgtY, pose.tgtZ)
        const dist = cameraState.position.distanceTo(nextGoal)
        const duration = reducedMotion ? 0.22 : THREE.MathUtils.clamp(0.65 + dist * 0.03, 0.7, 0.92)
        beginMemoriesCameraFlight(nextGoal, nextTarget, {
          duration,
          arcLift: 0,
          trackLiveScroll: true,
          goalFov: pose.fov,
        })
      }
    }
  }, [
    orbitZoomEnabled,
    phase,
    selectedMemoryId,
    size,
    isMobileViewport,
    memoriesScrollRef,
    cameraState,
    reducedMotion,
    beginMemoriesCameraFlight,
  ])

  // Handle Reset View in memories scene cleanly without conflicting with timeline
  useEffect(() => {
    if (memoriesResetSignal === lastMemoriesResetRef.current) return
    lastMemoriesResetRef.current = memoriesResetSignal
    if (phase !== 'memories') return

    userManualOrbitRef.current = false
    orbitCooldownRef.current = 0
    const layout = getConstellationLayout(size)
    const p = memoriesScrollRef?.current?.progress ?? 0
    const pose = computeScrollCameraPose(p, layout, isMobileViewport)
    const nextGoal = new THREE.Vector3(pose.camX, pose.camY, pose.camZ)
    const nextTarget = new THREE.Vector3(pose.tgtX, pose.tgtY, pose.tgtZ)
    const dist = cameraState.position.distanceTo(nextGoal)
    const duration = reducedMotion ? 0.22 : THREE.MathUtils.clamp(0.85 + dist * 0.04, 0.9, 1.32)
    beginMemoriesCameraFlight(nextGoal, nextTarget, {
      duration,
      arcLift: 0,
      trackLiveScroll: !selectedMemoryId,
      goalFov: pose.fov,
    })
  }, [
    memoriesResetSignal,
    memoriesScrollRef,
    phase,
    size,
    isMobileViewport,
    cameraState,
    reducedMotion,
    selectedMemoryId,
    beginMemoriesCameraFlight,
  ])

  // Smoothly elevate camera when entering Cut Mode so top surface is easy to drag across
  useEffect(() => {
    if (cakeMode === lastCakeModeRef.current) return
    lastCakeModeRef.current = cakeMode
    if (phase !== 'cake') return

    if (cakeMode === 'cut') {
      goalPosRef.current.copy(CAKE_CUT_POS)
      goalTargetRef.current.copy(CAKE_TARGET)
      useSphericalArcRef.current = true
      transitionActiveRef.current = true
    }
  }, [cakeMode, phase])

  // Handle toolbar camera preset actions
  useEffect(() => {
    const presetId = cameraPreset?.id ?? 0
    if (presetId === lastPresetIdRef.current || phase !== 'cake') return
    lastPresetIdRef.current = presetId

    const currentTarget = controlsRef.current ? controlsRef.current.target : CAKE_TARGET
    const type = cameraPreset.type

    if (type === 'front' || type === 'reset') {
      goalPosRef.current.copy(CAKE_DEFAULT_POS)
      goalTargetRef.current.copy(CAKE_TARGET)
      useSphericalArcRef.current = true
      transitionActiveRef.current = true
      return
    }

    if (type === 'top') {
      goalPosRef.current.copy(CAKE_TOP_POS)
      goalTargetRef.current.copy(CAKE_TARGET)
      useSphericalArcRef.current = true
      transitionActiveRef.current = true
      return
    }

    if (type === 'zoomIn' || type === 'zoomOut') {
      const offset = cameraState.position.clone().sub(currentTarget)
      const currentDist = Math.max(0.01, offset.length())
      const factor = type === 'zoomIn' ? 0.78 : 1.28
      const nextDist = THREE.MathUtils.clamp(currentDist * factor, CAMERA_MIN_DIST, CAMERA_MAX_DIST)
      offset.normalize().multiplyScalar(nextDist)
      goalPosRef.current.copy(currentTarget).add(offset)
      goalTargetRef.current.copy(currentTarget)
      useSphericalArcRef.current = false
      transitionActiveRef.current = true
    }
  }, [cameraPreset, phase, cameraState])

  const handleOrbitStart = useCallback(() => {
    isOrbitingRef.current = true
    transitionActiveRef.current = false
    flightRef.current.active = false
    if (phase === 'memories') {
      if (orbitZoomEnabled) {
        userManualOrbitRef.current = true
      } else {
        orbitCooldownRef.current = 2.6
      }
    }
  }, [isOrbitingRef, orbitZoomEnabled, phase])

  const handleOrbitEnd = useCallback(() => {
    isOrbitingRef.current = false
    if (phase === 'memories' && !orbitZoomEnabled) {
      orbitCooldownRef.current = 2.6
    }
  }, [isOrbitingRef, orbitZoomEnabled, phase])

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.05)
    const activeCamera = state.camera
    const activeControls = controlsRef.current

    if (orbitCooldownRef.current > 0 && !isOrbitingRef.current) {
      orbitCooldownRef.current = Math.max(0, orbitCooldownRef.current - safeDelta)
    }

    // Scroll-driven 3D camera choreography synchronized frame-for-frame with Lenis + GSAP ScrollTrigger
    if (
      phase === 'memories' &&
      !transitionActiveRef.current &&
      !flightRef.current.active &&
      !selectedMemoryId &&
      !orbitZoomEnabled &&
      !userManualOrbitRef.current &&
      activeControls
    ) {
      const p = memoriesScrollRef?.current?.progress ?? 0
      const layout = getConstellationLayout(size)
      const pose = computeScrollCameraPose(p, layout, isMobileViewport)

      // Scroll timeline is the sole camera owner here; orient directly without OrbitControls fighting lookAt
      activeCamera.position.set(pose.camX, pose.camY, pose.camZ)
      activeCamera.lookAt(pose.tgtX, pose.tgtY, pose.tgtZ)
      activeControls.target.set(pose.tgtX, pose.tgtY, pose.tgtZ)

      if (memoriesScrollRef?.current) {
        memoriesScrollRef.current.cameraPos = [
          activeCamera.position.x,
          activeCamera.position.y,
          activeCamera.position.z,
        ]
      }

      const targetFov = reducedMotion ? 42 : pose.fov
      if (Math.abs(targetFov - activeCamera.fov) > 0.015) {
        activeCamera.fov = targetFov
        activeCamera.updateProjectionMatrix()
      }
      return
    }

    // Time-based smooth S-curve flight when clicking a memory or returning to the scroll path
    if (phase === 'memories' && flightRef.current.active && activeControls) {
      if (activeControls.enabled) {
        activeControls.enabled = false
      }
      const fl = flightRef.current
      fl.elapsed += Math.min(delta, 0.22)
      const rawT = THREE.MathUtils.clamp(fl.elapsed / fl.duration, 0, 1)
      const eased = smootherstep01(rawT)

      if (fl.trackLiveScroll && !selectedMemoryId && !orbitZoomEnabled && !userManualOrbitRef.current) {
        const liveP = memoriesScrollRef?.current?.progress ?? 0
        const livePose = computeScrollCameraPose(liveP, getConstellationLayout(size), isMobileViewport)
        fl.goalPos.set(livePose.camX, livePose.camY, livePose.camZ)
        fl.goalTarget.set(livePose.tgtX, livePose.tgtY, livePose.tgtZ)
        fl.goalFov = reducedMotion ? 42 : livePose.fov
      }

      activeCamera.position.lerpVectors(fl.startPos, fl.goalPos, eased)
      if (fl.arcLift > 0.001) {
        activeCamera.position.z += Math.sin(rawT * Math.PI) * fl.arcLift
      }
      activeControls.target.lerpVectors(fl.startTarget, fl.goalTarget, eased)
      activeCamera.lookAt(activeControls.target)

      const nextFov = THREE.MathUtils.lerp(fl.startFov, fl.goalFov, eased)
      if (Math.abs(nextFov - activeCamera.fov) > 0.01) {
        activeCamera.fov = nextFov
        activeCamera.updateProjectionMatrix()
      }

      if (memoriesScrollRef?.current) {
        memoriesScrollRef.current.cameraPos = [
          activeCamera.position.x,
          activeCamera.position.y,
          activeCamera.position.z,
        ]
      }

      if (rawT >= 1) {
        activeCamera.position.copy(fl.goalPos)
        activeControls.target.copy(fl.goalTarget)
        activeCamera.lookAt(activeControls.target)
        fl.active = false
        transitionActiveRef.current = false
        const shouldEnableOrbit = Boolean(orbitZoomEnabled || selectedMemoryId)
        activeControls.enabled = shouldEnableOrbit
        if (shouldEnableOrbit) {
          const prevDamp = activeControls.enableDamping
          activeControls.enableDamping = false
          activeControls.update()
          activeControls.enableDamping = prevDamp
        }
      }
      return
    }

    // Gently restore neutral roll & FOV when yielding to manual selection, cake, letter, surprise, or orbit mode
    const targetRestFov = phase === 'letter' ? 40 : 42
    if (!selectedMemoryId && Math.abs(activeCamera.fov - targetRestFov) > 0.02) {
      activeCamera.fov = THREE.MathUtils.damp(activeCamera.fov, targetRestFov, 4, safeDelta)
      activeCamera.updateProjectionMatrix()
    }
    rollRef.current = THREE.MathUtils.damp(rollRef.current, 0, 5, safeDelta)

    if (!transitionActiveRef.current) return

    const usesOrbitControls = phase === 'cake' || phase === 'memories'
    // Keep return-to-scroll transitions locked to live scroll pose so scrolling mid-return never drags back to stale coordinates
    if (phase === 'memories' && !selectedMemoryId && !orbitZoomEnabled && !userManualOrbitRef.current) {
      const liveP = memoriesScrollRef?.current?.progress ?? 0
      const livePose = computeScrollCameraPose(liveP, getConstellationLayout(size), isMobileViewport)
      goalPosRef.current.set(livePose.camX, livePose.camY, livePose.camZ)
      goalTargetRef.current.set(livePose.tgtX, livePose.tgtY, livePose.tgtZ)
    }
    const dampSpeed = reducedMotion ? 24 : phase === 'memories' && !selectedMemoryId ? 9.5 : 5.5

    if (usesOrbitControls && activeControls) {
      activeControls.target.x = THREE.MathUtils.damp(
        activeControls.target.x,
        goalTargetRef.current.x,
        dampSpeed,
        safeDelta,
      )
      activeControls.target.y = THREE.MathUtils.damp(
        activeControls.target.y,
        goalTargetRef.current.y,
        dampSpeed,
        safeDelta,
      )
      activeControls.target.z = THREE.MathUtils.damp(
        activeControls.target.z,
        goalTargetRef.current.z,
        dampSpeed,
        safeDelta,
      )

      if (useSphericalArcRef.current) {
        // Interpolate cleanly along a spherical orbit around the cake target
        const curOffset = activeCamera.position.clone().sub(activeControls.target)
        const goalOffset = goalPosRef.current.clone().sub(goalTargetRef.current)
        const curSpherical = new THREE.Spherical().setFromVector3(curOffset)
        const goalSpherical = new THREE.Spherical().setFromVector3(goalOffset)

        // Shortest-path theta wraparound
        let deltaTheta = goalSpherical.theta - curSpherical.theta
        while (deltaTheta > Math.PI) deltaTheta -= Math.PI * 2
        while (deltaTheta < -Math.PI) deltaTheta += Math.PI * 2

        const nextSpherical = new THREE.Spherical(
          THREE.MathUtils.damp(curSpherical.radius, goalSpherical.radius, dampSpeed, safeDelta),
          THREE.MathUtils.damp(curSpherical.phi, goalSpherical.phi, dampSpeed, safeDelta),
          curSpherical.theta + deltaTheta * (1 - Math.exp(-dampSpeed * safeDelta)),
        )
        curOffset.setFromSpherical(nextSpherical)
        activeCamera.position.copy(activeControls.target).add(curOffset)
      } else {
        activeCamera.position.x = THREE.MathUtils.damp(
          activeCamera.position.x,
          goalPosRef.current.x,
          dampSpeed,
          safeDelta,
        )
        activeCamera.position.y = THREE.MathUtils.damp(
          activeCamera.position.y,
          goalPosRef.current.y,
          dampSpeed,
          safeDelta,
        )
        activeCamera.position.z = THREE.MathUtils.damp(
          activeCamera.position.z,
          goalPosRef.current.z,
          dampSpeed,
          safeDelta,
        )
      }

      const isScrollOwnedReturn = phase === 'memories' && !orbitZoomEnabled && !selectedMemoryId
      if (isScrollOwnedReturn) {
        activeCamera.lookAt(activeControls.target)
      } else {
        activeControls.update()
      }

      if (
        activeCamera.position.distanceTo(goalPosRef.current) < 0.02 &&
        activeControls.target.distanceTo(goalTargetRef.current) < 0.015
      ) {
        activeCamera.position.copy(goalPosRef.current)
        activeControls.target.copy(goalTargetRef.current)
        if (isScrollOwnedReturn) {
          activeCamera.lookAt(activeControls.target)
        } else {
          activeControls.update()
        }
        transitionActiveRef.current = false
      }
      return
    }

    // Non-cake Day 1 phases ('opening' | 'entered')
    activeCamera.position.x = THREE.MathUtils.damp(
      activeCamera.position.x,
      goalPosRef.current.x,
      dampSpeed,
      safeDelta,
    )
    activeCamera.position.y = THREE.MathUtils.damp(
      activeCamera.position.y,
      goalPosRef.current.y,
      dampSpeed,
      safeDelta,
    )
    activeCamera.position.z = THREE.MathUtils.damp(
      activeCamera.position.z,
      goalPosRef.current.z,
      dampSpeed,
      safeDelta,
    )

    lookTargetRef.current.x = THREE.MathUtils.damp(
      lookTargetRef.current.x,
      goalTargetRef.current.x,
      dampSpeed,
      safeDelta,
    )
    lookTargetRef.current.y = THREE.MathUtils.damp(
      lookTargetRef.current.y,
      goalTargetRef.current.y,
      dampSpeed,
      safeDelta,
    )
    lookTargetRef.current.z = THREE.MathUtils.damp(
      lookTargetRef.current.z,
      goalTargetRef.current.z,
      dampSpeed,
      safeDelta,
    )

    activeCamera.lookAt(lookTargetRef.current)

    if (activeCamera.position.distanceTo(goalPosRef.current) < 0.015) {
      activeCamera.position.copy(goalPosRef.current)
      activeCamera.lookAt(goalTargetRef.current)
      transitionActiveRef.current = false
    }
  })

  if (phase !== 'cake' && phase !== 'memories') {
    return null
  }

  const isMemories = phase === 'memories'

  const isManualOrbitOwner = !isMemories || orbitZoomEnabled || Boolean(selectedMemoryId)

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={isManualOrbitOwner}
      enableRotate={isMemories ? isManualOrbitOwner && (!isCoarsePointer || orbitZoomEnabled) : true}
      enableZoom={!isMemories}
      enablePan={false}
      enableDamping
      dampingFactor={0.075}
      rotateSpeed={isMemories ? 0.65 : 0.78}
      zoomSpeed={0.85}
      minDistance={isMemories ? MEMORIES_MIN_DIST : CAMERA_MIN_DIST}
      maxDistance={isMemories ? MEMORIES_MAX_DIST : CAMERA_MAX_DIST}
      minPolarAngle={isMemories ? 0.35 : 0.2}
      maxPolarAngle={isMemories ? Math.PI * 0.78 : Math.PI * 0.54}
      target={
        isMemories
          ? [MEMORIES_TARGET.x, MEMORIES_TARGET.y, MEMORIES_TARGET.z]
          : [CAKE_TARGET.x, CAKE_TARGET.y, CAKE_TARGET.z]
      }
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      }}
      onStart={handleOrbitStart}
      onEnd={handleOrbitEnd}
    />
  )
}

/**
 * Ambient and key/rim lighting: preserves Day 1 Heart pink-violet lighting
 * when `phase !== 'cake'`, and switches to warm-neutral studio lighting with
 * a subtle violet galaxy rim when `phase === 'cake'`.
 */
function SceneLighting({ phase, wishMade, memoriesScrollRef }) {
  const ambientRef = useRef(null)
  const hemiRef = useRef(null)
  const keyRef = useRef(null)
  const rimRef = useRef(null)
  const backPointRef = useRef(null)

  useFrame((_, delta) => {
    const safeDelta = Math.min(delta, 0.05)
    const isCake = phase === 'cake'
    const isMemories = phase === 'memories'
    const isLetter = phase === 'letter'
    const boost = isCake && wishMade ? 1 : 0
    const p = isMemories ? memoriesScrollRef?.current?.progress ?? 0 : 0
    const timeline = isMemories ? getChapterTimelineState(p) : null
    const explorationWarmth = timeline ? (timeline.momentsWeight + timeline.soloWeight + timeline.worldWeight) : 0
    const finaleCalm = timeline ? timeline.finaleWeight : 0

    if (ambientRef.current) {
      const targetAmbient = isCake
        ? 0.18 + boost * 0.06
        : isMemories
          ? 0.46 + explorationWarmth * 0.06 - finaleCalm * 0.08
          : isLetter
            ? 0.36
            : 0.32
      ambientRef.current.intensity = THREE.MathUtils.damp(
        ambientRef.current.intensity,
        targetAmbient,
        4,
        safeDelta,
      )
    }
    if (hemiRef.current) {
      const targetHemi = isCake
        ? 0.42 + boost * 0.1
        : isMemories
          ? 0.64 + explorationWarmth * 0.06 - finaleCalm * 0.08
          : isLetter
            ? 0.56
            : 0.58
      hemiRef.current.intensity = THREE.MathUtils.damp(
        hemiRef.current.intensity,
        targetHemi,
        4,
        safeDelta,
      )
    }
    if (keyRef.current) {
      const targetKey = isCake
        ? 1.55 + boost * 0.18
        : isMemories
          ? 1.02 + explorationWarmth * 0.18 - finaleCalm * 0.16
          : isLetter
            ? 1.24
            : 0.95
      keyRef.current.intensity = THREE.MathUtils.damp(
        keyRef.current.intensity,
        targetKey,
        4,
        safeDelta,
      )
      if (isMemories) {
        // Subtle directional sun shift synchronized smoothly with scroll travel & reversal
        keyRef.current.position.set(
          5.4 + Math.sin(p * Math.PI) * 1.15,
          3.6 + (p - 0.5) * 0.45,
          4.8 - Math.sin(p * Math.PI) * 0.65,
        )
      }
    }
    if (rimRef.current && isMemories) {
      const targetRim = 0.46 + explorationWarmth * 0.28 - finaleCalm * 0.12
      rimRef.current.intensity = THREE.MathUtils.damp(rimRef.current.intensity, targetRim, 4, safeDelta)
      rimRef.current.position.x = -4.8 - Math.sin(p * Math.PI) * 0.9
    }
    if (backPointRef.current) {
      const targetBack = isCake
        ? 0.68 + boost * 0.35
        : isMemories
          ? 0.82 + finaleCalm * 0.26
          : isLetter
            ? 0.62
            : 1.15
      backPointRef.current.intensity = THREE.MathUtils.damp(
        backPointRef.current.intensity,
        targetBack,
        4,
        safeDelta,
      )
    }
  })

  if (phase === 'cake') {
    return (
      <>
        <ambientLight ref={ambientRef} intensity={0.18} color="#f5edf8" />
        <hemisphereLight ref={hemiRef} args={['#fff5ee', '#1f1636', 0.42]} />

        <directionalLight
          ref={keyRef}
          position={[3.8, 6.2, 4.8]}
          intensity={1.55}
          color="#fff4e6"
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={1}
          shadow-camera-far={16}
          shadow-camera-left={-3.2}
          shadow-camera-right={3.2}
          shadow-camera-top={3.2}
          shadow-camera-bottom={-3.2}
          shadow-bias={-0.0004}
          shadow-normalBias={0.025}
          shadow-radius={3}
        />
        <directionalLight position={[1.8, 3.6, 5.2]} intensity={0.42} color="#ffe4d6" />
        <directionalLight position={[-4.5, 2.4, 3.2]} intensity={0.48} color="#e4ecff" />
        <directionalLight position={[-3.4, 3.2, -4.4]} intensity={0.72} color="#b895ff" />
        <pointLight
          ref={backPointRef}
          position={[0, 2.8, -3.4]}
          intensity={0.68}
          color="#9b5de5"
          distance={12}
          decay={2}
        />
      </>
    )
  }

  if (phase === 'memories') {
    return (
      <>
        <ambientLight ref={ambientRef} intensity={0.44} color="#e6ebff" />
        <hemisphereLight ref={hemiRef} args={['#ebe6ff', '#0b0a1c', 0.62]} />
        <directionalLight ref={keyRef} position={[5.4, 3.6, 4.8]} intensity={1.12} color="#f5f6ff" />
        <directionalLight ref={rimRef} position={[-4.8, 2.2, -3.5]} intensity={0.58} color="#d68fff" />
        <directionalLight position={[-2.6, -2.8, 3.8]} intensity={0.28} color="#cfc8ff" />
        <pointLight ref={backPointRef} position={[0, 0.4, -3.6]} intensity={0.95} color="#b46bff" distance={18} />
      </>
    )
  }

  if (phase === 'letter') {
    return (
      <>
        <ambientLight ref={ambientRef} intensity={0.36} color="#281d46" />
        <hemisphereLight ref={hemiRef} args={['#f4eadc', '#140d28', 0.56]} />
        <directionalLight
          ref={keyRef}
          position={[3.4, 4.4, 5.2]}
          intensity={1.24}
          color="#fff3e6"
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={1}
          shadow-camera-far={16}
          shadow-camera-left={-4.2}
          shadow-camera-right={4.2}
          shadow-camera-top={4.2}
          shadow-camera-bottom={-4.2}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-radius={3}
        />
        <directionalLight position={[-4.4, 2.6, -2.8]} intensity={0.62} color="#c8a6ff" />
        <directionalLight position={[2.8, -2.4, 3.6]} intensity={0.42} color="#f29cd0" />
        <pointLight ref={backPointRef} position={[0, 1.4, -3.2]} intensity={0.62} color="#a97dff" distance={12} />
      </>
    )
  }

  return (
    <>
      <ambientLight ref={ambientRef} intensity={0.32} color="#281645" />
      <hemisphereLight ref={hemiRef} args={['#dcc7f8', '#17102d', 0.58]} />

      <directionalLight ref={keyRef} position={[4.2, 5.0, 5.5]} intensity={0.95} color="#f2b8df" />
      <directionalLight position={[-4.6, 3.4, -2.0]} intensity={1.32} color="#b895ff" />
      <directionalLight position={[3.4, -3.6, 2.2]} intensity={0.75} color="#c44799" />
      <pointLight ref={backPointRef} position={[0, 3.2, -3.2]} intensity={1.15} color="#a97dff" distance={14} />
    </>
  )
}

function CakeGroundingShadow({ wishMade, hasSlice }) {
  const { viewport, size } = useThree()
  const cakeLayout = useMemo(
    () => getCakeLayout(viewport, size, wishMade, hasSlice),
    [viewport, size, wishMade, hasSlice],
  )

  return (
    <group
      position={[
        cakeLayout.position[0],
        cakeLayout.position[1] - 1.5 * cakeLayout.scale,
        cakeLayout.position[2],
      ]}
      scale={cakeLayout.scale}
    >
      <ContactShadows
        scale={4.8}
        resolution={256}
        frames={Infinity}
        opacity={0.48}
        blur={2.2}
        smooth={false}
        near={0}
        far={1.6}
        color="#060312"
        depthWrite={false}
      />
    </group>
  )
}

function SceneBursts({
  phase,
  burstSignal,
  lightAllBurstSignal,
  wishBurstSignal,
  cutBurstSignal,
  memoryBurstSignal,
  memoriesScrollRef,
  selectedMemoryId,
  wishMade,
  hasSlice,
  reducedMotion,
}) {
  const { viewport, size } = useThree()
  const isMobile = size.width < 768

  const heartLayout = useMemo(
    () => getHeartLayout(viewport, size, phase),
    [viewport, size, phase],
  )
  const cakeLayout = useMemo(
    () => getCakeLayout(viewport, size, wishMade, hasSlice),
    [viewport, size, wishMade, hasSlice],
  )

  const selectedMemoryPos = useMemo(() => {
    if (!selectedMemoryId) return [0, 0, 0]
    const memory = MEMORIES.find((m) => m.id === selectedMemoryId)
    if (!memory) return [0, 0, 0]
    const layout = getConstellationLayout(size)
    return [
      memory.position[0] * layout.spreadX,
      memory.position[1] * layout.spreadY + layout.offsetY,
      memory.position[2] * layout.spreadZ + 0.5,
    ]
  }, [selectedMemoryId, size])

  const resolveScrollFocusPos = useCallback(() => {
    const id = memoriesScrollRef?.current?.focusBurstId
    if (!id) return [0, 0, 0]
    const memory = MEMORIES.find((m) => m.id === id)
    if (!memory) return [0, 0, 0]
    const layout = getConstellationLayout(size)
    return [
      memory.position[0] * layout.spreadX,
      memory.position[1] * layout.spreadY + layout.offsetY,
      memory.position[2] * layout.spreadZ + 0.55,
    ]
  }, [memoriesScrollRef, size])

  const heartCenterPos = useMemo(() => {
    const layout = getConstellationLayout(size)
    return [0, layout.offsetY + 0.48, -1.62]
  }, [size])

  const cakeCrownPos = useMemo(
    () => [
      cakeLayout.position[0],
      cakeLayout.position[1] + 0.92 * cakeLayout.scale,
      cakeLayout.position[2],
    ],
    [cakeLayout],
  )

  return (
    <>
      <ParticleBurst
        signal={burstSignal}
        position={heartLayout.position}
        scale={heartLayout.scale}
        count={reducedMotion ? 26 : 68}
        palette={HEART_BURST_COLORS}
        spread={1.35}
        duration={1.15}
        upwardBias={0.22}
        particleSize={0.19}
        reducedMotion={reducedMotion}
      />

      <ParticleBurst
        signal={lightAllBurstSignal}
        position={cakeCrownPos}
        scale={cakeLayout.scale}
        count={reducedMotion ? 20 : 52}
        palette={CANDLE_BURST_COLORS}
        spread={1.15}
        duration={1.05}
        upwardBias={0.52}
        particleSize={0.16}
        reducedMotion={reducedMotion}
      />

      <ParticleBurst
        signal={cutBurstSignal}
        position={cakeCrownPos}
        scale={cakeLayout.scale}
        count={reducedMotion ? 16 : 36}
        palette={HEART_BURST_COLORS}
        spread={1.0}
        duration={0.95}
        upwardBias={0.35}
        particleSize={0.14}
        reducedMotion={reducedMotion}
      />

      <ParticleBurst
        signal={wishBurstSignal}
        position={cakeCrownPos}
        scale={cakeLayout.scale}
        count={reducedMotion ? 34 : 108}
        palette={CANDLE_BURST_COLORS}
        spread={1.85}
        duration={1.45}
        upwardBias={0.68}
        particleSize={0.21}
        reducedMotion={reducedMotion}
      />

      <ParticleBurst
        signal={memoryBurstSignal}
        position={selectedMemoryPos}
        scale={0.85}
        count={reducedMotion ? 12 : isMobile ? 16 : 28}
        palette={HEART_BURST_COLORS}
        spread={1.15}
        duration={0.95}
        upwardBias={0.14}
        particleSize={0.14}
        reducedMotion={reducedMotion}
      />

      <ParticleBurst
        signal={0}
        triggerRef={memoriesScrollRef}
        triggerKey="focusBurstSeq"
        resolvePosition={resolveScrollFocusPos}
        position={[0, 0, 0]}
        scale={0.78}
        count={reducedMotion ? 0 : isMobile ? 10 : 18}
        palette={HEART_BURST_COLORS}
        spread={0.95}
        duration={0.85}
        upwardBias={0.1}
        particleSize={0.12}
        reducedMotion={reducedMotion}
      />

      <ParticleBurst
        signal={0}
        triggerRef={memoriesScrollRef}
        triggerKey="heartBurstSeq"
        position={heartCenterPos}
        scale={1.15}
        count={reducedMotion ? 0 : isMobile ? 20 : 38}
        palette={CANDLE_BURST_COLORS}
        spread={1.65}
        duration={1.2}
        upwardBias={0.08}
        particleSize={0.15}
        reducedMotion={reducedMotion}
      />
    </>
  )
}

export default function GalaxyScene({
  phase,
  pulseSignal,
  burstSignal,
  candlesLit,
  allLit,
  wishMade,
  cakeMode,
  remainingArcs,
  servedSlices,
  stroke1Phi,
  cameraPreset,
  selectedMemoryId,
  selectedFlipped,
  activeDiscoveryId,
  discoveredStarIds,
  memoriesResetSignal,
  memoriesFocusSignal,
  memoriesScrollRef,
  orbitZoomEnabled,
  lightAllBurstSignal,
  wishBurstSignal,
  lastCutBurstSignal,
  memoryBurstSignal,
  reducedMotion,
  onHeartClick,
  onToggleCandle,
  onStrokeComplete,
  onStrokeError,
  onSelectMemory,
  onSelectDiscovery,
  letterStage,
  onStartOpenLetter,
  onLetterOpenComplete,
}) {
  const isOrbitingRef = useRef(false)
  const hasVisibleSlice = servedSlices.length > 0
  const litCount = candlesLit.reduce((sum, lit) => sum + (lit ? 1 : 0), 0)
  const isInteractiveCanvas = phase === 'cake' || phase === 'memories'
  const dprMax = typeof window !== 'undefined' && window.innerWidth < 768 ? 1.25 : 1.5

  return (
    <div
      className={`galaxy-canvas-layer ${isInteractiveCanvas ? 'galaxy-canvas-layer--interactive' : ''} ${phase === 'memories' && !orbitZoomEnabled ? 'galaxy-canvas-layer--memories-scroll' : ''} ${phase === 'cake' && cakeMode === 'cut' ? 'galaxy-canvas-layer--cut' : ''}`}
      aria-hidden="true"
    >
      <SceneErrorBoundary resetKey={phase}>
        <Canvas
          shadows="percentage"
          dpr={[1, dprMax]}
          camera={{ position: [0, 0, 7.5], fov: 42, near: 0.1, far: 120 }}
          gl={{
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
          }}
        >
          <CameraController
            phase={phase}
            cakeMode={cakeMode}
            cameraPreset={cameraPreset}
            selectedMemoryId={selectedMemoryId}
            memoriesResetSignal={memoriesResetSignal}
            memoriesFocusSignal={memoriesFocusSignal}
            memoriesScrollRef={memoriesScrollRef}
            orbitZoomEnabled={orbitZoomEnabled}
            reducedMotion={reducedMotion}
            isOrbitingRef={isOrbitingRef}
          />
          <SceneLighting phase={phase} wishMade={wishMade} memoriesScrollRef={memoriesScrollRef} />

          <Environment
            resolution={128}
            frames={1}
            environmentIntensity={phase === 'cake' ? 0.62 : 1}
          >
            {phase === 'cake' ? (
              <>
                <Lightformer
                  form="rect"
                  intensity={1.45}
                  color="#fff7ef"
                  position={[1.5, 5.2, 2.5]}
                  scale={[6.5, 4.5, 1]}
                  target={[0, 0, 0]}
                />
                <Lightformer
                  form="rect"
                  intensity={0.85}
                  color="#eef2ff"
                  position={[-5.2, 2.2, 2.0]}
                  scale={[4.5, 3.2, 1]}
                  target={[0, 0, 0]}
                />
                <Lightformer
                  form="circle"
                  intensity={0.75}
                  color="#ffe8dc"
                  position={[4.8, 1.8, 1.5]}
                  scale={3.8}
                  target={[0, 0, 0]}
                />
                <Lightformer
                  form="circle"
                  intensity={0.7}
                  color="#b895ff"
                  position={[-0.6, 1.6, -5.0]}
                  scale={5.5}
                  target={[0, 0, 0]}
                />
              </>
            ) : (
              <>
                <Lightformer
                  form="circle"
                  intensity={1.35}
                  color="#f274c5"
                  position={[4.2, 2.8, 2.4]}
                  scale={4.4}
                  target={[0, 0, 0]}
                />
                <Lightformer
                  form="rect"
                  intensity={1.25}
                  color="#c8a8ff"
                  position={[-4.8, 3.2, 1.4]}
                  scale={[5.5, 2.4, 1]}
                  target={[0, 0, 0]}
                />
                <Lightformer
                  form="ring"
                  intensity={1.1}
                  color="#9b5de5"
                  position={[0, -4.0, 1.5]}
                  scale={4.8}
                  target={[0, 0, 0]}
                />
                <Lightformer
                  form="circle"
                  intensity={1.05}
                  color="#b895ff"
                  position={[0.8, 1.5, -4.5]}
                  scale={6.5}
                  target={[0, 0, 0]}
                />
              </>
            )}
          </Environment>

          {phase === 'cake' ? (
            <CakeGroundingShadow wishMade={wishMade} hasSlice={hasVisibleSlice} />
          ) : null}

          <GalaxyBackgroundEngine
            phase={phase}
            selectedMemoryId={selectedMemoryId}
            memoriesScrollRef={memoriesScrollRef}
            reducedMotion={reducedMotion}
          />

          <group visible={phase === 'opening' || phase === 'entered' || phase === 'cake' || phase === 'surprise'}>
            <Heart
              active={phase === 'opening' || phase === 'entered' || phase === 'surprise'}
              phase={phase}
              pulseSignal={pulseSignal}
              reducedMotion={reducedMotion}
              onHeartClick={onHeartClick}
            />
          </group>

          <group visible={phase === 'letter'}>
            <LoveLetter3D
              active={phase === 'letter'}
              letterStage={letterStage}
              reducedMotion={reducedMotion}
              onStartOpen={onStartOpenLetter}
              onOpenComplete={onLetterOpenComplete}
            />
          </group>

          <MemoryConstellation
            active={phase === 'memories'}
            selectedMemoryId={selectedMemoryId}
            selectedFlipped={selectedFlipped}
            activeDiscoveryId={activeDiscoveryId}
            discoveredStarIds={discoveredStarIds}
            memoriesScrollRef={memoriesScrollRef}
            reducedMotion={reducedMotion}
            onSelectMemory={onSelectMemory}
            onSelectDiscovery={onSelectDiscovery}
          />

          <group visible={phase === 'cake'}>
            <CakeCelebrationBackdrop
              active={phase === 'cake'}
              cakeMode={cakeMode}
              litCount={litCount}
              wishMade={wishMade}
              hasSlice={hasVisibleSlice}
              reducedMotion={reducedMotion}
            />
            <BirthdayCake
              active={phase === 'cake'}
              candlesLit={candlesLit}
              allLit={allLit}
              wishMade={wishMade}
              cakeMode={cakeMode}
              remainingArcs={remainingArcs}
              servedSlices={servedSlices}
              stroke1Phi={stroke1Phi}
              isOrbitingRef={isOrbitingRef}
              reducedMotion={reducedMotion}
              onToggleCandle={onToggleCandle}
              onStrokeComplete={onStrokeComplete}
              onStrokeError={onStrokeError}
            />
          </group>

          <SceneBursts
            phase={phase}
            burstSignal={burstSignal}
            lightAllBurstSignal={lightAllBurstSignal}
            wishBurstSignal={wishBurstSignal}
            cutBurstSignal={lastCutBurstSignal}
            memoryBurstSignal={memoryBurstSignal}
            memoriesScrollRef={memoriesScrollRef}
            selectedMemoryId={selectedMemoryId}
            wishMade={wishMade}
            hasSlice={hasVisibleSlice}
            reducedMotion={reducedMotion}
          />
        </Canvas>
      </SceneErrorBoundary>
    </div>
  )
}
