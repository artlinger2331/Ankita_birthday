import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  getLetterState,
  setLetterSubStage,
  subscribeLetterState,
  toggleEasterEgg,
} from './letter/letterStore.js'
import { createSoftStarSpriteTexture } from './letter/letterTextures.js'
import CosmicLetterAtmosphere from './letter/CosmicLetterAtmosphere.jsx'
import EnvelopeAssembly3D from './letter/EnvelopeAssembly3D.jsx'
import ChocolatePlanet3D from './letter/ChocolatePlanet3D.jsx'
import IceCreamMoon3D from './letter/IceCreamMoon3D.jsx'

function smootherstep01(t) {
  const u = THREE.MathUtils.clamp(t, 0, 1)
  return u * u * u * (u * (u * 6 - 15) + 10)
}

function getLetterMetrics(size) {
  const isDesktop = size.width >= 900
  const isMobile = size.width < 768
  const cameraDist = 7.45
  const worldH = 2 * cameraDist * Math.tan((20 * Math.PI) / 180)
  const worldW = worldH * (size.width / Math.max(1, size.height))
  const pxPerUnit = size.height / worldH

  const sheetPxW = isDesktop
    ? Math.min(760, Math.max(600, Math.round(size.width * 0.5)))
    : Math.min(440, Math.max(290, size.width - 24))
  const sheetPxH = isDesktop
    ? Math.min(556, Math.max(400, size.height - 190))
    : Math.min(510, Math.max(300, size.height - 238))

  const sheetWorldW = sheetPxW / pxPerUnit
  const sheetWorldH = sheetPxH / pxPerUnit

  // Desktop hero envelope targets ~38-43% viewport width at z=6.05
  const heroDist = 6.05
  const heroWorldW = 2 * heroDist * Math.tan((20 * Math.PI) / 180) * (size.width / Math.max(1, size.height))
  const envelopeScale = isDesktop
    ? THREE.MathUtils.clamp((heroWorldW * 0.4) / 3.56, 0.85, 1.18)
    : THREE.MathUtils.clamp((heroWorldW * 0.8) / 3.56, 0.62, 0.9)

  return {
    isDesktop,
    isMobile,
    worldW,
    worldH,
    pxPerUnit,
    sheetWorldW,
    sheetWorldH,
    envelopeScale,
    sheetOffsetX: 0,
    sheetOffsetY: (isDesktop ? -14 : -26) / pxPerUnit,
  }
}

/**
 * Coordinates the isolated 3D Love Letter experience for Pori:
 * - Pre-compiles shaders on mount so animations never hitch or buffer mid-sequence
 * - Multi-layer starfield + volumetric cosmos dome
 * - Phase B cardiac heartbeat star + Phase C full progressive heart constellation
 * - Phase D warp-streak camera fly-through into asymmetric 3D hero envelope
 * - 5-beat 14-shard wax shatter + hinged flap + physical dark stationery emergence
 * - Sculpted 3D Chocolate Planet & Ice-Cream Moon Easter eggs
 * - Finale particle assembly into dimensional starlight heart + outline light wave
 */
export default function LoveLetter3D({
  active = false,
  letterStage,
  reducedMotion,
  onStartOpen,
  onOpenComplete,
}) {
  const { size } = useThree()
  const [letterState, setLetterState] = useState(getLetterState)
  const [introHovered, setIntroHovered] = useState(false)
  const [sealHovered, setSealHovered] = useState(false)

  useEffect(() => subscribeLetterState(setLetterState), [])

  const { subStage, activeEgg } = letterState
  const metrics = useMemo(() => getLetterMetrics(size), [size])
  const starSprite = useMemo(() => createSoftStarSpriteTexture(), [])

  const letterGroupRef = useRef(null)
  const pointerRef = useRef({ x: 0, y: 0, sx: 0, sy: 0 })
  const cameraOwnedRef = useRef(false)
  const warmupFramesRef = useRef(0)
  const introDoneRef = useRef(false)
  const openDoneRef = useRef(false)
  const finaleElapsedRef = useRef(0)
  const incinerateDoneRef = useRef(false)

  const stateRef = useRef({
    introMix: 0,
    warpStreak: 0,
    openP: 0,
    heartGather: 0,
    incinerate: 0,
    outlineWaveHead: 0,
    outlineWaveAlpha: 0,
    pointerX: 0,
    pointerY: 0,
    warmingUp: true,
  })

  const keyLightRef = useRef(null)
  const rimLightRef = useRef(null)
  const accentLightRef = useRef(null)

  useEffect(() => {
    return () => {
      if (starSprite) starSprite.dispose()
    }
  }, [starSprite])

  // Pre-warm GPU shaders across frames 0-2 inside intro (avoids single-frame compile stall)
  useEffect(() => {
    if (!active) {
      warmupFramesRef.current = 0
      stateRef.current.warmingUp = true
      return
    }
    warmupFramesRef.current = 0
    stateRef.current.warmingUp = true
  }, [active])

  // Track subtle desktop pointer motion without interrupting touch scrolling
  useEffect(() => {
    if (!active) return undefined
    const handlePointerMove = (e) => {
      if (e.pointerType === 'touch') return
      pointerRef.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1
      pointerRef.current.y = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1
    }
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    return () => window.removeEventListener('pointermove', handlePointerMove)
  }, [active])

  // Stage transition setup (delta-accumulated progressions prevent hitches from skipping beats)
  useEffect(() => {
    if (!active) {
      cameraOwnedRef.current = false
      return
    }
    const s = stateRef.current
    if (subStage === 'intro') {
      introDoneRef.current = false
      openDoneRef.current = false
      incinerateDoneRef.current = false
      s.introMix = 0
      s.warpStreak = 0
      s.openP = 0
      s.heartGather = 0
      s.outlineWaveAlpha = 0
      s.incinerate = 0
      finaleElapsedRef.current = 0
    } else if (subStage === 'intro_constellation') {
      s.introMix = 0
      s.warpStreak = 0
      introDoneRef.current = false
      if (reducedMotion) {
        s.introMix = 1
        introDoneRef.current = true
        setLetterSubStage('envelope')
      }
    } else if (subStage === 'envelope') {
      openDoneRef.current = false
      incinerateDoneRef.current = false
      s.openP = 0
      s.heartGather = 0
      s.warpStreak = 0
      s.incinerate = 0
      finaleElapsedRef.current = 0
    } else if (subStage === 'opening') {
      s.openP = 0
      openDoneRef.current = false
      if (reducedMotion) {
        openDoneRef.current = true
        s.openP = 1
        setLetterSubStage('reading')
        onOpenComplete?.()
      }
    } else if (subStage === 'reading') {
      openDoneRef.current = true
      incinerateDoneRef.current = false
      s.openP = 1
      s.heartGather = 0
      s.outlineWaveAlpha = 0
      s.incinerate = 0
      finaleElapsedRef.current = 0
    } else if (subStage === 'finale') {
      finaleElapsedRef.current = 0
      incinerateDoneRef.current = false
      s.incinerate = 0
      s.heartGather = reducedMotion ? 1 : 0
    } else if (subStage === 'finale_incinerate') {
      s.incinerate = 0
      incinerateDoneRef.current = false
      if (reducedMotion) {
        incinerateDoneRef.current = true
        setLetterSubStage('finale_done')
      }
    }
  }, [active, subStage, reducedMotion, onOpenComplete])

  // Sync stage when parent resets
  useEffect(() => {
    if (!active) return
    if (letterStage === 'opening' && subStage === 'envelope') {
      setLetterSubStage('opening')
    }
  }, [active, letterStage, subStage])

  useFrame((state, delta) => {
    if (!active) return
    if (typeof document !== 'undefined' && document.hidden) return
    if (warmupFramesRef.current < 3) {
      warmupFramesRef.current += 1
      stateRef.current.warmingUp = warmupFramesRef.current < 3
    } else {
      stateRef.current.warmingUp = false
    }
    const safeDelta = Math.min(delta, 0.05)
    const seqDelta = Math.min(delta, 0.14)

    pointerRef.current.sx = THREE.MathUtils.damp(pointerRef.current.sx, pointerRef.current.x, 4.2, safeDelta)
    pointerRef.current.sy = THREE.MathUtils.damp(pointerRef.current.sy, pointerRef.current.y, 4.2, safeDelta)
    const px = pointerRef.current.sx
    const py = pointerRef.current.sy

    const s = stateRef.current
    s.pointerX = px
    s.pointerY = py

    // Phase C & D (~3.2s): 0..0.42 full symmetric heart draw -> 0.42..0.64 heart hold -> 0.64..1.00 fly-through
    if (subStage === 'intro_constellation' && !reducedMotion) {
      s.introMix = Math.min(1, s.introMix + seqDelta / 3.2)
      s.warpStreak = Math.sin(THREE.MathUtils.clamp((s.introMix - 0.6) / 0.38, 0, 1) * Math.PI) * 1.15
      if (s.introMix >= 1 && !introDoneRef.current) {
        introDoneRef.current = true
        setLetterSubStage('envelope')
      }
    } else if (subStage === 'intro') {
      s.introMix = 0
      s.warpStreak = 0
    } else {
      s.introMix = 1
      s.warpStreak = THREE.MathUtils.damp(s.warpStreak, 0, 6, safeDelta)
    }

    // Envelope 5-beat opening choreography (~3.4s)
    if (subStage === 'opening') {
      if (reducedMotion) {
        s.openP = 1
      } else {
        s.openP = Math.min(1, s.openP + seqDelta / 3.4)
        if (s.openP >= 1 && !openDoneRef.current) {
          openDoneRef.current = true
          setLetterSubStage('reading')
          onOpenComplete?.()
        }
      }
    } else if (subStage === 'reading' || subStage === 'finale') {
      s.openP = 1
    } else {
      s.openP = 0
    }

    // Finale starlight heart assembly, sequential outline wave, & One-Last-Surprise incineration
    if (subStage === 'finale') {
      finaleElapsedRef.current += seqDelta
      const fElapsed = finaleElapsedRef.current
      s.heartGather = reducedMotion ? 1.0 : smootherstep01(THREE.MathUtils.clamp(fElapsed / 1.75, 0, 1))
      s.incinerate = 0
      if (!reducedMotion && fElapsed > 1.15 && fElapsed < 4.5) {
        const wt = (fElapsed - 1.15) / 3.35
        s.outlineWaveHead = wt
        s.outlineWaveAlpha = Math.sin(wt * Math.PI) * 1.15
      } else if (!reducedMotion && fElapsed >= 4.5) {
        const loopCycle = ((fElapsed - 4.5) % 4.5) / 4.5
        s.outlineWaveHead = loopCycle
        s.outlineWaveAlpha = Math.sin(loopCycle * Math.PI) * 0.48
      } else {
        s.outlineWaveAlpha = 0
      }
    } else if (subStage === 'finale_incinerate') {
      s.heartGather = 1.0
      if (!reducedMotion) {
        s.incinerate = Math.min(1, s.incinerate + seqDelta / 2.45)
        if (s.incinerate >= 1 && !incinerateDoneRef.current) {
          incinerateDoneRef.current = true
          setLetterSubStage('finale_done')
        }
      }
    } else if (subStage === 'finale_done') {
      s.incinerate = 1.0
    } else {
      s.heartGather = THREE.MathUtils.damp(s.heartGather, 0, 6, safeDelta)
      s.incinerate = THREE.MathUtils.damp(s.incinerate, 0, 6, safeDelta)
      s.outlineWaveAlpha = THREE.MathUtils.damp(s.outlineWaveAlpha, 0, 6, safeDelta)
    }

    // Stage-responsive 3-point lighting intensities
    const waxPulse = subStage === 'opening' && s.openP < 0.24 ? Math.sin((s.openP / 0.24) * Math.PI) : 0
    if (accentLightRef.current) {
      const targetAccent =
        subStage === 'finale_incinerate'
          ? 2.8 + Math.sin(s.incinerate * Math.PI) * 3.4
          : subStage === 'finale'
            ? 2.8
            : subStage === 'opening'
              ? 1.45 + waxPulse * 4.5
              : subStage === 'intro_constellation'
                ? 1.85
                : 1.15
      accentLightRef.current.intensity = THREE.MathUtils.damp(accentLightRef.current.intensity, targetAccent, 5, safeDelta)
    }
    if (rimLightRef.current) {
      const targetRim = subStage === 'envelope' ? 1.55 : subStage === 'finale' ? 1.9 : 1.25
      rimLightRef.current.intensity = THREE.MathUtils.damp(rimLightRef.current.intensity, targetRim, 4.5, safeDelta)
    }
    if (keyLightRef.current) {
      const targetKey = subStage === 'reading' ? 1.05 : 1.38
      keyLightRef.current.intensity = THREE.MathUtils.damp(keyLightRef.current.intensity, targetKey, 4.5, safeDelta)
    }

    // Coordinated local camera choreography
    const cam = state.camera
    if (!cameraOwnedRef.current) {
      if (Math.abs(cam.position.z - 7.6) < 0.14) {
        cameraOwnedRef.current = true
      }
      return
    }

    let goalCamX = px * 0.12
    let goalCamY = py * 0.08
    let goalCamZ = 7.45
    let lookX = 0
    let lookY = 0

    if (subStage === 'intro') {
      goalCamX = px * 0.18
      goalCamY = 0.08 + py * 0.1
      goalCamZ = 8.95
      lookY = 0.16
    } else if (subStage === 'intro_constellation') {
      // Hold complete luminous heart (0..0.60), then glide cleanly forward into envelope reveal (0.60..1.0)
      const flyT = smootherstep01(THREE.MathUtils.clamp((s.introMix - 0.6) / 0.4, 0, 1))
      goalCamX = THREE.MathUtils.lerp(px * 0.14, (metrics.isDesktop ? 0.34 : 0.08) + px * 0.12, flyT)
      goalCamY = THREE.MathUtils.lerp(0.14, 0.18 + py * 0.08, flyT)
      const starGateDip = Math.sin(flyT * Math.PI) * -2.2
      goalCamZ = THREE.MathUtils.lerp(8.95, 6.05, flyT) + starGateDip
      lookX = THREE.MathUtils.lerp(0, metrics.isDesktop ? -0.1 : 0, flyT)
      lookY = THREE.MathUtils.lerp(0.16, 0.04, flyT)
    } else if (subStage === 'envelope') {
      goalCamX = (metrics.isDesktop ? 0.34 : 0.08) + px * 0.16
      goalCamY = 0.18 + py * 0.1
      goalCamZ = 6.05
      lookX = metrics.isDesktop ? -0.1 : 0
      lookY = 0.04
    } else if (subStage === 'opening') {
      const oT = smootherstep01(s.openP)
      goalCamX = THREE.MathUtils.lerp(metrics.isDesktop ? 0.34 : 0.08, px * 0.08, oT)
      goalCamY = THREE.MathUtils.lerp(0.18, 0.04 + py * 0.06, oT)
      goalCamZ = THREE.MathUtils.lerp(6.05, 7.45, oT)
      lookX = THREE.MathUtils.lerp(metrics.isDesktop ? -0.1 : 0, metrics.sheetOffsetX * 0.35, oT)
    } else if (subStage === 'reading') {
      goalCamX = px * 0.08
      goalCamY = 0.04 + py * 0.06
      goalCamZ = 7.45
      lookX = metrics.sheetOffsetX * 0.35
    } else if (subStage === 'finale') {
      goalCamX = px * 0.2
      goalCamY = (metrics.isDesktop ? 0.2 : 0.26) + py * 0.1
      goalCamZ = 5.95
      lookY = metrics.isDesktop ? 0.26 : 0.34
    } else if (subStage === 'finale_incinerate' || subStage === 'finale_done') {
      const incEase = smootherstep01(s.incinerate)
      goalCamX = px * 0.12
      goalCamY = THREE.MathUtils.lerp(metrics.isDesktop ? 0.2 : 0.26, 0.52, incEase)
      goalCamZ = THREE.MathUtils.lerp(5.95, 4.35, incEase)
      lookY = THREE.MathUtils.lerp(metrics.isDesktop ? 0.26 : 0.34, 0.56, incEase)
    }

    const camDamp = reducedMotion ? 18 : 3.4
    cam.position.x = THREE.MathUtils.damp(cam.position.x, goalCamX, camDamp, safeDelta)
    cam.position.y = THREE.MathUtils.damp(cam.position.y, goalCamY, camDamp, safeDelta)
    cam.position.z = THREE.MathUtils.damp(cam.position.z, goalCamZ, camDamp, safeDelta)
    cam.lookAt(lookX, lookY, 0)
  })

  if (!active) return null

  const showEasterEggs = subStage === 'envelope' || subStage === 'opening' || subStage === 'reading'
  const chocPos = metrics.isDesktop
    ? [-metrics.worldW * 0.405, 1.38, -1.0]
    : [-metrics.worldW * 0.3, subStage === 'envelope' ? -1.48 : 2.52, -2.0]
  const icePos = metrics.isDesktop
    ? [metrics.worldW * 0.405, 1.18, -1.0]
    : [metrics.worldW * 0.3, subStage === 'envelope' ? -1.48 : 2.52, -2.0]

  return (
    <group ref={letterGroupRef}>
      {/* Dedicated 3-point Letter Scene Lighting: Cool Silver Key, Soft Lavender Fill, Crisp Rose Rim */}
      <directionalLight
        ref={keyLightRef}
        position={[-3.2, 3.6, 4.4]}
        intensity={1.38}
        color="#f0f2ff"
        castShadow
      />
      <directionalLight position={[4.2, -1.2, 2.8]} intensity={0.72} color="#c4a6ff" />
      <directionalLight
        ref={rimLightRef}
        position={[0.6, 2.4, -3.6]}
        intensity={1.55}
        color="#ff9cd2"
      />
      <pointLight
        ref={accentLightRef}
        position={[0, 0.35, 2.3]}
        color="#ff74bc"
        intensity={1.15}
        distance={10}
        decay={2}
      />

      <CosmicLetterAtmosphere
        subStage={subStage}
        animStateRef={stateRef}
        isMobile={metrics.isMobile}
        reducedMotion={reducedMotion}
        introHovered={introHovered}
        onIntroHoveredChange={setIntroHovered}
        onTriggerIntroConstellation={() => setLetterSubStage('intro_constellation')}
      />

      <EnvelopeAssembly3D
        subStage={subStage}
        animStateRef={stateRef}
        metrics={metrics}
        reducedMotion={reducedMotion}
        sealHovered={sealHovered}
        onSealHoveredChange={setSealHovered}
        onStartOpen={() => {
          setLetterSubStage('opening')
          onStartOpen?.()
        }}
      />

      <ChocolatePlanet3D
        visible={showEasterEggs}
        animStateRef={stateRef}
        position={chocPos}
        scale={metrics.isMobile ? 0.68 : 1.05}
        isActive={activeEgg === 'chocolate'}
        sparkleTex={starSprite}
        reducedMotion={reducedMotion}
        onActivate={(id) => toggleEasterEgg(id)}
      />

      <IceCreamMoon3D
        visible={showEasterEggs}
        animStateRef={stateRef}
        position={icePos}
        scale={metrics.isMobile ? 0.68 : 1.05}
        isActive={activeEgg === 'icecream'}
        sparkleTex={starSprite}
        reducedMotion={reducedMotion}
        onActivate={(id) => toggleEasterEgg(id)}
      />
    </group>
  )
}
