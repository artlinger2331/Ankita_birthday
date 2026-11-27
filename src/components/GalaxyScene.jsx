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
import GalaxyBackgroundEngine from './GalaxyBackgroundEngine.jsx'
import Heart from './Heart.jsx'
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
const MEMORIES_TARGET = new THREE.Vector3(0, 0, 0)

const CAMERA_MIN_DIST = 3.6
const CAMERA_MAX_DIST = 12.5
const MEMORIES_MIN_DIST = 3.2
const MEMORIES_MAX_DIST = 18.0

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
  const lastSignalRef = useRef(signal)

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
  const size = useThree((state) => state.size)
  const isCoarsePointer = size.width < 900
  const isMobileViewport = size.width < 768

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
        isSelected: false,
      })

      return { px: cardPose.x, py: cardPose.y, pz: cardPose.z }
    },
    [isMobileViewport, memoriesScrollRef, size],
  )

  // Handle phase transitions (opening/entered <-> cake <-> memories <-> letter)
  useEffect(() => {
    if (phase === lastPhaseRef.current) return
    lastPhaseRef.current = phase
    userManualOrbitRef.current = false
    orbitCooldownRef.current = 0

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
      const coords = getActiveCardPosition(selectedMemoryId)
      if (coords) {
        goalTargetRef.current.set(coords.px, coords.py, coords.pz)
        goalPosRef.current.set(coords.px * 0.72, coords.py + 0.1, coords.pz + 4.35)
        useSphericalArcRef.current = false
        transitionActiveRef.current = true
      }
    } else if (!orbitZoomEnabled && !userManualOrbitRef.current) {
      const layout = getConstellationLayout(size)
      const p = memoriesScrollRef?.current?.progress ?? 0
      const pose = computeScrollCameraPose(p, layout, isMobileViewport)
      goalPosRef.current.set(pose.camX, pose.camY, pose.camZ)
      goalTargetRef.current.set(pose.tgtX, pose.tgtY, pose.tgtZ)
      useSphericalArcRef.current = false
      transitionActiveRef.current = true
    }
  }, [phase, selectedMemoryId, size, isMobileViewport, memoriesScrollRef, orbitZoomEnabled, getActiveCardPosition])

  // Handle explicit "Focus in 3D" button inside detail panel
  useEffect(() => {
    if (memoriesFocusSignal === lastMemoriesFocusRef.current) return
    lastMemoriesFocusRef.current = memoriesFocusSignal
    if (phase !== 'memories' || !selectedMemoryId) return

    const coords = getActiveCardPosition(selectedMemoryId)
    if (coords) {
      userManualOrbitRef.current = false
      goalTargetRef.current.set(coords.px, coords.py, coords.pz)
      goalPosRef.current.set(coords.px * 0.72, coords.py + 0.1, coords.pz + 4.1)
      useSphericalArcRef.current = false
      transitionActiveRef.current = true
    }
  }, [memoriesFocusSignal, phase, selectedMemoryId, getActiveCardPosition])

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
        goalPosRef.current.set(pose.camX, pose.camY, pose.camZ)
        goalTargetRef.current.set(pose.tgtX, pose.tgtY, pose.tgtZ)
        useSphericalArcRef.current = false
        transitionActiveRef.current = true
      }
    }
  }, [orbitZoomEnabled, phase, selectedMemoryId, size, isMobileViewport, memoriesScrollRef])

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
    goalPosRef.current.set(pose.camX, pose.camY, pose.camZ)
    goalTargetRef.current.set(pose.tgtX, pose.tgtY, pose.tgtZ)
    useSphericalArcRef.current = false
    transitionActiveRef.current = true
  }, [memoriesResetSignal, memoriesScrollRef, phase, size, isMobileViewport])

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

    // Scroll-driven 3D camera choreography driven by ONE GSAP ScrollTrigger master progress
    if (
      phase === 'memories' &&
      !transitionActiveRef.current &&
      !selectedMemoryId &&
      !orbitZoomEnabled &&
      !userManualOrbitRef.current &&
      !isOrbitingRef.current &&
      orbitCooldownRef.current <= 0 &&
      activeControls
    ) {
      const p = memoriesScrollRef?.current?.progress ?? 0
      const layout = getConstellationLayout(size)
      const pose = computeScrollCameraPose(p, layout, isMobileViewport)

      // GSAP scrub is the single smoothing owner; track pose directly to eliminate double-lag
      activeCamera.position.set(pose.camX, pose.camY, pose.camZ)
      activeControls.target.set(pose.tgtX, pose.tgtY, pose.tgtZ)
      activeControls.update()

      if (memoriesScrollRef?.current) {
        const nextCamPos = [
          activeCamera.position.x,
          activeCamera.position.y,
          activeCamera.position.z,
        ]
        memoriesScrollRef.current.cameraPos = nextCamPos
        if (import.meta.env.DEV && typeof window !== 'undefined') {
          window.__galaxyCamPos = nextCamPos
        }
      }

      const targetFov = reducedMotion ? 42 : pose.fov
      if (Math.abs(targetFov - activeCamera.fov) > 0.015) {
        activeCamera.fov = targetFov
        activeCamera.updateProjectionMatrix()
      }
      return
    }

    // Gently restore neutral roll & FOV when yielding to manual selection, cake, or orbit mode
    if (Math.abs(activeCamera.fov - 42) > 0.02) {
      activeCamera.fov = THREE.MathUtils.damp(activeCamera.fov, 42, 4, safeDelta)
      activeCamera.updateProjectionMatrix()
    }
    rollRef.current = THREE.MathUtils.damp(rollRef.current, 0, 5, safeDelta)

    if (!transitionActiveRef.current) return

    const dampSpeed = reducedMotion ? 24 : 5.5
    const usesOrbitControls = phase === 'cake' || phase === 'memories'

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

      activeControls.update()

      if (
        activeCamera.position.distanceTo(goalPosRef.current) < 0.02 &&
        activeControls.target.distanceTo(goalTargetRef.current) < 0.015
      ) {
        activeCamera.position.copy(goalPosRef.current)
        activeControls.target.copy(goalTargetRef.current)
        activeControls.update()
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

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={true}
      enableRotate={isMemories ? !isCoarsePointer || orbitZoomEnabled : true}
      enableZoom={isMemories ? orbitZoomEnabled : true}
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
          ? 1.02 + explorationWarmth * 0.16 - finaleCalm * 0.16
          : 0.95
      keyRef.current.intensity = THREE.MathUtils.damp(
        keyRef.current.intensity,
        targetKey,
        4,
        safeDelta,
      )
    }
    if (rimRef.current && isMemories) {
      const targetRim = 0.48 + explorationWarmth * 0.28 - finaleCalm * 0.14
      rimRef.current.intensity = THREE.MathUtils.damp(rimRef.current.intensity, targetRim, 4, safeDelta)
    }
    if (backPointRef.current) {
      const targetBack = isCake
        ? 0.68 + boost * 0.35
        : isMemories
          ? 0.82 + finaleCalm * 0.26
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
        <pointLight ref={backPointRef} position={[0, 0.4, -3.6]} intensity={0.95} color="#b46bff" distance={18} />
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
  scrollFocusBurstTarget,
  heartTransformBurstSignal,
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

  const scrollFocusPos = useMemo(() => {
    const id = scrollFocusBurstTarget?.id
    if (!id) return [0, 0, 0]
    const memory = MEMORIES.find((m) => m.id === id)
    if (!memory) return [0, 0, 0]
    const layout = getConstellationLayout(size)
    return [
      memory.position[0] * layout.spreadX,
      memory.position[1] * layout.spreadY + layout.offsetY,
      memory.position[2] * layout.spreadZ + 0.55,
    ]
  }, [scrollFocusBurstTarget, size])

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
        signal={scrollFocusBurstTarget?.signal ?? 0}
        position={scrollFocusPos}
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
        signal={heartTransformBurstSignal}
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
  scrollFocusBurstTarget,
  heartTransformBurstSignal,
  reducedMotion,
  onHeartClick,
  onToggleCandle,
  onStrokeComplete,
  onStrokeError,
  onSelectMemory,
  onSelectDiscovery,
}) {
  const isOrbitingRef = useRef(false)
  const hasVisibleSlice = servedSlices.length > 0
  const isInteractiveCanvas = phase === 'cake' || phase === 'memories'

  return (
    <div
      className={`galaxy-canvas-layer ${isInteractiveCanvas ? 'galaxy-canvas-layer--interactive' : ''} ${phase === 'memories' && !orbitZoomEnabled ? 'galaxy-canvas-layer--memories-scroll' : ''} ${phase === 'cake' && cakeMode === 'cut' ? 'galaxy-canvas-layer--cut' : ''}`}
      aria-hidden="true"
    >
      <SceneErrorBoundary resetKey={phase}>
        <Canvas
          shadows="percentage"
          dpr={[1, 1.5]}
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

          <group visible={phase === 'opening' || phase === 'entered' || phase === 'cake'}>
            <Heart
              active={phase === 'opening' || phase === 'entered'}
              phase={phase}
              pulseSignal={pulseSignal}
              reducedMotion={reducedMotion}
              onHeartClick={onHeartClick}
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
            scrollFocusBurstTarget={scrollFocusBurstTarget}
            heartTransformBurstSignal={heartTransformBurstSignal}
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
