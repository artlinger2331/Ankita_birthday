import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Float, Line } from '@react-three/drei'
import * as THREE from 'three'
import {
  buildCakeSectors,
  buildSliceWedge,
  coalesceCircularArcs,
  createCakeStandGeometry,
  createMiniHeartGeometry,
  createSlicePlateGeometry,
  createStrawberryGeometry,
  disposeCakeGeometry,
  getPhiFromXZ,
  isPhiNearBoundary,
  normalizePhi,
  TWO_PI,
} from '../utils/cakeGeometry.js'
import { createCakeMaterialSet } from '../utils/cakeMaterials.js'
import { getCakeLayout } from '../utils/sceneLayout.js'
import CakeKnife from './CakeKnife.jsx'
import Candle from './Candle.jsx'

// ─── Constants ────────────────────────────────────────────────────────────────

const CANDLE_CONFIGS = [
  { position: [-0.35, 1.095, -0.02], height: 0.39, color: '#fff1f7' },
  { position: [-0.19, 1.095, 0.21], height: 0.43, color: '#f7d8ff' },
  { position: [0, 1.095, -0.22], height: 0.5, color: '#ffd9ec' },
  { position: [0.19, 1.095, 0.21], height: 0.43, color: '#f7d8ff' },
  { position: [0.35, 1.095, -0.02], height: 0.39, color: '#fff1f7' },
]

const SERVED_PLATE_Y = -0.78
const SERVED_PLATE_TOP_Y = -0.766
const CUT_PLANE_Y = 1.11
const RAYCAST_DISC_R = 4.6
const TIER1_R = 1.12
const CENTER_ZONE_R = 0.18

// Non-overlapping plate slots (plate diameter = 1.16, every pair >= 1.26 apart, all >= 2.05 from cake center)
const PRIMARY_PLATE_SLOTS = [
  [2.05, 0.72],
  [1.48, 1.85],
  [2.85, -0.32],
  [0.24, 2.24],
  [-1.08, 2.02],
  [-2.12, 1.12],
]

function getPlatePosition(slotIndex) {
  if (slotIndex < PRIMARY_PLATE_SLOTS.length) {
    const [x, z] = PRIMARY_PLATE_SLOTS[slotIndex]
    return [x, SERVED_PLATE_Y, z]
  }
  const extraIdx = slotIndex - PRIMARY_PLATE_SLOTS.length
  const ringR = 3.35 + Math.floor(extraIdx / 10) * 1.25
  const angle = -0.55 + (extraIdx % 10) * 0.44
  return [Math.cos(angle) * ringR, SERVED_PLATE_Y, Math.sin(angle) * ringR]
}

const _vec3 = new THREE.Vector3()

// ─── Helpers ──────────────────────────────────────────────────────────────────

function createRingPoints(count, radius, y) {
  return Array.from({ length: count }, (_, idx) => {
    const angle = (idx / count) * Math.PI * 2
    const x = Math.cos(angle) * radius
    const z = Math.sin(angle) * radius
    return {
      key: idx,
      position: [x, y, z],
      phi: getPhiFromXZ(x, z),
      rotationY: -angle + Math.PI / 2,
      dripLength: 0.08 + ((idx * 7) % 5) * 0.024,
    }
  })
}

function buildGuideRing(radius, y, segments = 64) {
  const pts = []
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * TWO_PI
    pts.push(new THREE.Vector3(Math.sin(a) * radius, y, Math.cos(a) * radius))
  }
  return pts
}

function buildRadialLine(phi, radiusOuter, radiusInner, y) {
  return [
    new THREE.Vector3(Math.sin(phi) * radiusOuter, y, Math.cos(phi) * radiusOuter),
    new THREE.Vector3(Math.sin(phi) * radiusInner, y, Math.cos(phi) * radiusInner),
  ]
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function CutFacePlane({ angle, mirrored, layers, materials }) {
  const rotY = mirrored ? angle + Math.PI / 2 : angle - Math.PI / 2

  const materialForLayer = (layer) => {
    if (layer.kind === 'sponge') return materials.spongeCut
    if (layer.kind === 'filling') return materials.creamCut
    if (layer.kind === 'berry') return materials.berryCut
    if (layer.kind === 'cap') return materials.frostingCap
    if (layer.kind === 'ribbon') return materials.ribbonBlush
    return materials.frostingOuter
  }

  return (
    <group rotation={[0, rotY, 0]}>
      {layers.map((layer, idx) => (
        <mesh
          key={`${layer.kind}-${idx}`}
          geometry={layer.geometry}
          material={materialForLayer(layer)}
          position={[0, 0, layer.zOffset]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  )
}

function TierSectorSet({ tiers, materials }) {
  const bodyMaterialForTier = (spec) => {
    if (spec.key === 't2') return materials.frostingIvory
    return materials.frostingOuter
  }

  const ribbonMaterialForTier = (spec) => {
    if (spec.key === 't1') return materials.frostingIvory
    return materials.ribbonBlush
  }

  return (
    <>
      {tiers.map(({ spec, bodyGeo, ribbonGeo, capGeo, phiStart, phiEnd, startCutLayers, endCutLayers }) => (
        <group key={spec.key} position={[0, spec.y, 0]}>
          <mesh
            geometry={bodyGeo}
            material={bodyMaterialForTier(spec)}
            castShadow
            receiveShadow
          />
          {ribbonGeo ? (
            <mesh
              geometry={ribbonGeo}
              material={ribbonMaterialForTier(spec)}
              position={[0, spec.ribbon.y, 0]}
              castShadow
              receiveShadow
            />
          ) : null}
          {capGeo ? (
            <mesh
              geometry={capGeo}
              material={materials.frostingCap}
              position={[0, spec.cap.y, 0]}
              castShadow
              receiveShadow
            />
          ) : null}
          {startCutLayers.length > 0 ? (
            <CutFacePlane
              angle={phiStart}
              mirrored={false}
              layers={startCutLayers}
              materials={materials}
            />
          ) : null}
          {endCutLayers.length > 0 ? (
            <CutFacePlane
              angle={phiEnd}
              mirrored
              layers={endCutLayers}
              materials={materials}
            />
          ) : null}
        </group>
      ))}
    </>
  )
}

function DecorationFilterGroup({
  remainingArcs,
  tier1Pearls,
  tier2Pearls,
  tier3Pearls,
  tier2Drips,
  tier3Drips,
  tier1Hearts,
  strawberryPlacements,
  topPearls,
  geometries,
  materials,
  candlesLit,
  cakeMode,
  reducedMotion,
  onToggleCandle,
}) {
  const coalesced = useMemo(() => coalesceCircularArcs(remainingArcs), [remainingArcs])

  const boundaries = useMemo(() => {
    const bs = []
    for (const arc of coalesced) {
      if (!arc.isFull) {
        bs.push(arc.phiStart)
        bs.push(normalizePhi(arc.phiStart + arc.phiLength))
      }
    }
    return bs
  }, [coalesced])

  const shouldRender = useCallback(
    (phi, tolerance = 0.045) => {
      if (isPhiNearBoundary(phi, boundaries, tolerance)) return false
      for (const arc of coalesced) {
        if (arc.isFull) return true
        const offset = normalizePhi(phi - arc.phiStart)
        if (offset <= arc.phiLength) return true
      }
      return false
    },
    [coalesced, boundaries],
  )

  return (
    <>
      {tier1Pearls.filter((p) => shouldRender(p.phi, 0.05)).map((pearl) => (
        <mesh
          key={pearl.key}
          position={pearl.position}
          material={pearl.key % 2 === 0 ? materials.pearl : materials.pearlBlush}
        >
          <sphereGeometry args={[0.04, 14, 12]} />
        </mesh>
      ))}
      {tier1Hearts.filter((h) => shouldRender(h.phi, 0.09)).map((heart) => (
        <mesh
          key={`t1-heart-${heart.key}`}
          geometry={geometries.miniHeart}
          material={heart.key % 2 === 0 ? materials.miniHeartPink : materials.miniHeartLavender}
          position={heart.position}
          rotation={[0, heart.rotationY, 0]}
          scale={0.088}
        />
      ))}
      {tier2Pearls.filter((p) => shouldRender(p.phi, 0.05)).map((pearl) => (
        <mesh key={pearl.key} position={pearl.position} material={materials.pearl}>
          <sphereGeometry args={[0.034, 12, 10]} />
        </mesh>
      ))}
      {tier2Drips.filter((d) => shouldRender(d.phi, 0.05)).map((drip) => (
        <group key={`t2-drip-${drip.key}`} position={drip.position}>
          <mesh position={[0, -drip.dripLength * 0.5, 0]} material={materials.drip}>
            <capsuleGeometry args={[0.024, drip.dripLength, 8, 12]} />
          </mesh>
        </group>
      ))}
      {tier3Pearls.filter((p) => shouldRender(p.phi, 0.05)).map((pearl) => (
        <mesh
          key={pearl.key}
          position={pearl.position}
          material={pearl.key % 2 === 0 ? materials.pearlBlush : materials.miniHeartLavender}
        >
          <sphereGeometry args={[0.028, 12, 10]} />
        </mesh>
      ))}
      {tier3Drips.filter((d) => shouldRender(d.phi, 0.05)).map((drip) => (
        <group key={`t3-drip-${drip.key}`} position={drip.position}>
          <mesh position={[0, -drip.dripLength * 0.45, 0]} material={materials.drip}>
            <capsuleGeometry args={[0.02, drip.dripLength * 0.88, 8, 12]} />
          </mesh>
        </group>
      ))}
      {strawberryPlacements.filter((berry) => shouldRender(berry.phi, 0.09)).map((berry) => (
        <group key={berry.key} position={berry.position} rotation={[0.38, berry.rotationY, 0.12]}>
          <mesh geometry={geometries.strawberry} material={materials.strawberry} position={[0, 0.008, 0]} castShadow />
          <mesh position={[0, 0.014, 0]} material={materials.calyx}>
            <cylinderGeometry args={[0.052, 0.025, 0.018, 5]} />
          </mesh>
        </group>
      ))}
      {topPearls.filter((p) => shouldRender(p.phi, 0.05)).map((pearl) => (
        <mesh key={pearl.key} position={pearl.position} material={materials.pearl}>
          <sphereGeometry args={[0.032, 14, 12]} />
        </mesh>
      ))}
      {shouldRender(getPhiFromXZ(-0.44, 0.06), 0.1) ? (
        <mesh
          geometry={geometries.miniHeart}
          material={materials.miniHeartPink}
          position={[-0.44, 1.155, 0.06]}
          rotation={[0.08, 0.45, 0.14]}
          scale={0.09}
        />
      ) : null}
      {shouldRender(getPhiFromXZ(0.44, 0.06), 0.1) ? (
        <mesh
          geometry={geometries.miniHeart}
          material={materials.miniHeartLavender}
          position={[0.44, 1.155, 0.06]}
          rotation={[0.08, -0.45, -0.14]}
          scale={0.09}
        />
      ) : null}
      {/* Candles — hidden in cut mode so they never block radial cuts */}
      {CANDLE_CONFIGS.map((cfg, index) => {
        if (cakeMode === 'cut') return null
        const candlePhi = getPhiFromXZ(cfg.position[0], cfg.position[2])
        if (!shouldRender(candlePhi, 0.03)) return null
        return (
          <Candle
            key={`candle-${index}`}
            index={index}
            position={cfg.position}
            height={cfg.height}
            color={cfg.color}
            lit={Boolean(candlesLit[index])}
            reducedMotion={reducedMotion}
            onToggle={onToggleCandle}
          />
        )
      })}
    </>
  )
}

// ─── Individual served slice on its own non-overlapping plate ─────────────────

function ServedSlice({ wedge, slotIndex, materials, staticGeometries }) {
  const sliceBundle = useMemo(() => buildSliceWedge(wedge), [wedge])

  useEffect(() => {
    return () => {
      if (sliceBundle) disposeCakeGeometry(sliceBundle.tiers)
    }
  }, [sliceBundle])

  if (!sliceBundle) return null

  const [plateX, plateY, plateZ] = getPlatePosition(slotIndex)
  const midX = Math.sin(wedge.mid) * 0.42
  const midZ = Math.cos(wedge.mid) * 0.42
  const rotY = -wedge.mid - 0.62

  return (
    <group>
      <mesh
        geometry={staticGeometries.slicePlate}
        material={materials.stand}
        position={[plateX, plateY, plateZ]}
        castShadow
        receiveShadow
      />
      <mesh
        position={[plateX, plateY + 0.032, plateZ]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.goldTrim}
      >
        <torusGeometry args={[0.56, 0.01, 10, 40]} />
      </mesh>
      <group position={[plateX, SERVED_PLATE_TOP_Y, plateZ]} rotation={[0, rotY, 0]}>
        <group position={[-midX, 0.48, -midZ]}>
          <TierSectorSet tiers={sliceBundle.tiers} materials={materials} />
        </group>
      </group>
    </group>
  )
}

// ─── Main BirthdayCake component ──────────────────────────────────────────────

export default function BirthdayCake({
  active,
  candlesLit,
  allLit,
  wishMade,
  cakeMode,
  remainingArcs,
  servedSlices,
  stroke1Phi,
  isOrbitingRef,
  reducedMotion,
  onToggleCandle,
  onStrokeComplete,
  onStrokeError,
}) {
  const anchorGroupRef = useRef(null)
  const spinGroupRef = useRef(null)
  const candleGlowLightRef = useRef(null)
  const rimLightRef = useRef(null)

  const entryProgressRef = useRef(active ? 1 : 0)
  const glowPulseRef = useRef(0)
  const wasAllLitRef = useRef(allLit)

  // Real-time 3D knife state (updated directly on pointer events, read by CakeKnife in useFrame)
  const knifeStateRef = useRef({
    x: Math.sin(0.45) * 1.35,
    y: CUT_PLANE_Y,
    z: Math.cos(0.45) * 1.35,
    phi: 0.45,
    plunging: false,
  })

  // Active drag state + GPU-friendly THREE.Line buffer for real-time drag path
  const isDraggingRef = useRef(false)
  const dragStartRef = useRef(null)
  const dragLineRef = useRef(null)
  const hoverLineRef = useRef(null)

  const { viewport, size, gl } = useThree()

  const staticGeometries = useMemo(() => ({
    stand: createCakeStandGeometry(),
    slicePlate: createSlicePlateGeometry(),
    strawberry: createStrawberryGeometry(),
    miniHeart: createMiniHeartGeometry(),
  }), [])

  const materials = useMemo(() => createCakeMaterialSet(), [])

  // Pre-allocated 2-point BufferGeometries for 60fps hover & drag lines (no per-frame allocations)
  const hoverLineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    return geo
  }, [])

  const dragLineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    return geo
  }, [])

  const lineMaterials = useMemo(() => ({
    hover: new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 }),
    drag: new THREE.LineBasicMaterial({ color: '#ff4fb8', transparent: true, opacity: 0.95 }),
  }), [])

  useEffect(() => {
    return () => {
      Object.values(staticGeometries).forEach((geo) => geo.dispose())
      materials.dispose()
      hoverLineGeo.dispose()
      dragLineGeo.dispose()
      lineMaterials.hover.dispose()
      lineMaterials.drag.dispose()
    }
  }, [staticGeometries, materials, hoverLineGeo, dragLineGeo, lineMaterials])

  // Build remaining sectors from remainingArcs
  const remainingSectors = useMemo(() => buildCakeSectors(remainingArcs) ?? [], [remainingArcs])

  useEffect(() => {
    return () => disposeCakeGeometry(remainingSectors)
  }, [remainingSectors])

  // Reset drag & line visuals when leaving cut mode or resetting cake
  useEffect(() => {
    isDraggingRef.current = false
    dragStartRef.current = null
    knifeStateRef.current.plunging = false
    if (dragLineRef.current) dragLineRef.current.visible = false
    if (hoverLineRef.current) hoverLineRef.current.visible = false
  }, [cakeMode, remainingArcs])

  useEffect(() => {
    if (allLit && !wasAllLitRef.current) {
      glowPulseRef.current = 1
    }
    wasAllLitRef.current = allLit
  }, [allLit])

  const litCount = candlesLit.reduce((sum, isLit) => sum + (isLit ? 1 : 0), 0)
  const hasVisibleSlice = servedSlices.length > 0

  const layout = useMemo(
    () => getCakeLayout(viewport, size, wishMade, hasVisibleSlice),
    [viewport, size, wishMade, hasVisibleSlice],
  )

  const tier1Pearls = useMemo(() => createRingPoints(28, 1.13, -0.455), [])
  const tier2Pearls = useMemo(() => createRingPoints(22, 0.835, 0.118), [])
  const tier3Pearls = useMemo(() => createRingPoints(18, 0.575, 0.642), [])
  const tier2Drips = useMemo(() => createRingPoints(18, 0.822, 0.59), [])
  const tier3Drips = useMemo(() => createRingPoints(14, 0.562, 1.045), [])
  const tier1Hearts = useMemo(() => createRingPoints(6, 1.135, -0.2), [])

  const strawberryPlacements = useMemo(() => [
    { key: 'sb-1', position: [-0.42, 1.095, 0.18], phi: getPhiFromXZ(-0.42, 0.18), rotationY: 0.4 },
    { key: 'sb-2', position: [0.42, 1.095, 0.18], phi: getPhiFromXZ(0.42, 0.18), rotationY: -0.4 },
    { key: 'sb-3', position: [-0.22, 1.095, -0.34], phi: getPhiFromXZ(-0.22, -0.34), rotationY: 0.9 },
    { key: 'sb-4', position: [0.22, 1.095, -0.34], phi: getPhiFromXZ(0.22, -0.34), rotationY: -0.9 },
  ], [])

  const topPearls = useMemo(() => [
    { key: 'tp-1', position: [-0.31, 1.105, 0.34], phi: getPhiFromXZ(-0.31, 0.34) },
    { key: 'tp-2', position: [0.31, 1.105, 0.34], phi: getPhiFromXZ(0.31, 0.34) },
    { key: 'tp-3', position: [0, 1.105, 0.44], phi: getPhiFromXZ(0, 0.44) },
    { key: 'tp-4', position: [-0.46, 1.105, -0.14], phi: getPhiFromXZ(-0.46, -0.14) },
    { key: 'tp-5', position: [0.46, 1.105, -0.14], phi: getPhiFromXZ(0.46, -0.14) },
  ], [])

  const crumbs = useMemo(() => [
    { key: 'cr-1', pos: [-0.26, 0.015, 0.24], scale: 0.016, color: '#f4cdb6' },
    { key: 'cr-2', pos: [-0.18, 0.013, 0.31], scale: 0.012, color: '#f7aad0' },
    { key: 'cr-3', pos: [0.28, 0.014, 0.22], scale: 0.015, color: '#f4cdb6' },
    { key: 'cr-4', pos: [0.22, 0.012, -0.25], scale: 0.011, color: '#fff2f7' },
    { key: 'cr-5', pos: [-0.24, 0.013, -0.22], scale: 0.014, color: '#f4cdb6' },
  ], [])

  const guideRingPts = useMemo(() => buildGuideRing(TIER1_R * 0.98, CUT_PLANE_Y, 64), [])

  // ─── Pointer raycasting & drag-to-cut ──────────────────────────────────────

  const toSpinLocal = useCallback((worldPoint) => {
    const spin = spinGroupRef.current
    if (!spin) return null
    _vec3.copy(worldPoint)
    spin.worldToLocal(_vec3)
    const r = Math.hypot(_vec3.x, _vec3.z)
    const phi = getPhiFromXZ(_vec3.x, _vec3.z)
    return { x: _vec3.x, z: _vec3.z, r, phi }
  }, [])

  const updateKnifePose = useCallback((hit, plunging) => {
    const clampedR = Math.min(hit.r, 1.55)
    const phi = hit.r > 0.06 ? hit.phi : knifeStateRef.current.phi
    const hitX = Math.sin(phi) * clampedR
    const hitZ = Math.cos(phi) * clampedR
    // Place bolster slightly outward so the blade's cutting edge sits directly under the pointer
    const bolsterOffset = 0.68
    knifeStateRef.current = {
      x: hitX + Math.sin(phi) * bolsterOffset,
      y: CUT_PLANE_Y,
      z: hitZ + Math.cos(phi) * bolsterOffset,
      phi,
      plunging,
    }
  }, [])



  const handlePlanePointerDown = useCallback(
    (event) => {
      if (cakeMode !== 'cut') return
      event.stopPropagation()
      const hit = toSpinLocal(event.point)
      if (!hit) return

      // Position knife at pointer location
      updateKnifePose(hit, false)

      // Direct cut on click – fixed wedge size handled in handleStrokeComplete
      onStrokeComplete?.(hit.phi)
    },
    [cakeMode, toSpinLocal, updateKnifePose, onStrokeComplete],
  )

  const handlePlanePointerMove = useCallback(
    (event) => {
      if (cakeMode !== 'cut') return
      event.stopPropagation()
      const hit = toSpinLocal(event.point)
      if (!hit) return

      // Move knife to pointer position; no drag visualisation
      updateKnifePose(hit, false)
      // Hide any preview lines
      if (hoverLineRef.current) hoverLineRef.current.visible = false
      if (dragLineRef.current) dragLineRef.current.visible = false
    },
    [cakeMode, toSpinLocal, updateKnifePose],
  )

  const finishDrag = useCallback(
    (event) => {
      if (!isDraggingRef.current) return
      isDraggingRef.current = false
      knifeStateRef.current.plunging = false
      if (dragLineRef.current) dragLineRef.current.visible = false

      if (event?.pointerId !== undefined) {
        try {
          if (gl.domElement.hasPointerCapture(event.pointerId)) {
            gl.domElement.releasePointerCapture(event.pointerId)
          }
        } catch {
          // Ignore
        }
      }

      const start = dragStartRef.current
      dragStartRef.current = null
      if (!start || !event?.point) return

      const end = toSpinLocal(event.point)
      if (!end) return

      const dragDist = Math.hypot(end.x - start.x, end.z - start.z)
      if (dragDist < 0.22) {
        onStrokeError?.('Drag the knife from the outer edge toward the centre to make a cut.')
        return
      }
      if (start.r < 0.42) {
        onStrokeError?.('Start your cut near the outer edge of the cake and drag inward.')
        return
      }
      if (end.r >= start.r - 0.08) {
        onStrokeError?.('Drag inward from the cake edge toward the centre.')
        return
      }

      onStrokeComplete?.(start.phi)
    },
    [gl.domElement, toSpinLocal, onStrokeComplete, onStrokeError],
  )

  const handlePlanePointerLeave = useCallback(() => {
    if (!isDraggingRef.current && hoverLineRef.current) {
      hoverLineRef.current.visible = false
    }
  }, [])

  // ─── useFrame ──────────────────────────────────────────────────────────────

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime

    const targetEntry = active ? 1 : 0
    const entrySpeed = reducedMotion ? 14 : 6.5
    entryProgressRef.current = THREE.MathUtils.damp(
      entryProgressRef.current, targetEntry, entrySpeed, safeDelta,
    )

    if (glowPulseRef.current > 0.001) {
      glowPulseRef.current = Math.max(0, glowPulseRef.current - safeDelta * 1.1)
    } else {
      glowPulseRef.current = 0
    }

    const pulseWave = Math.sin(glowPulseRef.current * Math.PI)
    const entry = entryProgressRef.current

    if (anchorGroupRef.current) {
      const visible = entry > 0.008
      anchorGroupRef.current.visible = visible
      if (visible) {
        const enterLift = reducedMotion ? 0 : (1 - entry) * -0.45
        anchorGroupRef.current.position.x = THREE.MathUtils.damp(
          anchorGroupRef.current.position.x, layout.position[0], 6.5, safeDelta,
        )
        anchorGroupRef.current.position.y = THREE.MathUtils.damp(
          anchorGroupRef.current.position.y, layout.position[1] + enterLift, 6.5, safeDelta,
        )
        anchorGroupRef.current.position.z = THREE.MathUtils.damp(
          anchorGroupRef.current.position.z, layout.position[2], 6.5, safeDelta,
        )
        const scaleFactor = reducedMotion ? 0.94 + entry * 0.06 : 0.72 + entry * 0.28
        const pulseScale = reducedMotion ? 1 : 1 + pulseWave * 0.025
        const targetScale = layout.scale * scaleFactor * pulseScale
        const nextScale = THREE.MathUtils.damp(anchorGroupRef.current.scale.x, targetScale, 7, safeDelta)
        anchorGroupRef.current.scale.setScalar(nextScale)
      }
    }

    if (spinGroupRef.current && entry > 0.01) {
      const allowSway =
        !reducedMotion &&
        !isOrbitingRef?.current &&
        cakeMode === 'explore' &&
        servedSlices.length === 0
      const targetRotY = allowSway ? Math.sin(elapsed * 0.24) * 0.08 : 0
      spinGroupRef.current.rotation.y = THREE.MathUtils.damp(
        spinGroupRef.current.rotation.y, targetRotY, 5, safeDelta,
      )
    }

    if (candleGlowLightRef.current) {
      const baseLitIntensity = (litCount / 5) * 1.45
      const wishBoost = wishMade ? 0.45 : 0
      const flicker =
        reducedMotion || litCount === 0
          ? 0
          : Math.sin(elapsed * 7.2) * 0.07 + Math.cos(elapsed * 11.4) * 0.05
      const targetLight = (baseLitIntensity + wishBoost + pulseWave * 0.85 + flicker) * entry
      candleGlowLightRef.current.intensity = THREE.MathUtils.damp(
        candleGlowLightRef.current.intensity, Math.max(0, targetLight), 8, safeDelta,
      )
    }

    if (rimLightRef.current) {
      const targetRim = ((allLit ? 1.05 : 0.78) + (wishMade ? 0.35 : 0) + pulseWave * 0.4) * entry
      rimLightRef.current.intensity = THREE.MathUtils.damp(
        rimLightRef.current.intensity, targetRim, 7, safeDelta,
      )
    }
  })

  const stroke1Line = useMemo(
    () => (stroke1Phi !== null ? buildRadialLine(stroke1Phi, TIER1_R * 0.98, CENTER_ZONE_R, CUT_PLANE_Y) : null),
    [stroke1Phi],
  )

  return (
    <group ref={anchorGroupRef} position={layout.position} scale={0.001} visible={false}>
      <pointLight ref={candleGlowLightRef} position={[0, 1.72, 0.22]} color="#ffbe6b" intensity={0} distance={5.2} decay={2} />
      <pointLight ref={rimLightRef} position={[-1.4, 0.9, -1.1]} color="#c69cff" intensity={0.78} distance={6.5} decay={2} />

      <Float
        enabled={active && !reducedMotion && cakeMode === 'explore' && servedSlices.length === 0}
        speed={0.9}
        rotationIntensity={0.015}
        floatIntensity={0.12}
        floatingRange={[-0.04, 0.04]}
      >
        <group ref={spinGroupRef} position={[0, -0.14, 0]}>
          {/* Cake stand */}
          <mesh geometry={staticGeometries.stand} material={materials.stand} castShadow receiveShadow />
          <mesh position={[0, -0.525, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.goldTrim}>
            <torusGeometry args={[1.435, 0.017, 14, 64]} />
          </mesh>
          <mesh position={[0, -1.315, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.goldTrim}>
            <torusGeometry args={[0.87, 0.015, 12, 48]} />
          </mesh>

          {/* Remaining cake arcs */}
          {remainingSectors.map((sector) => (
            <TierSectorSet
              key={`sector-${sector.phiStart.toFixed(4)}`}
              tiers={sector.tiers}
              materials={materials}
            />
          ))}

          {/* Decorations filtered to remaining arcs */}
          <DecorationFilterGroup
            remainingArcs={remainingArcs}
            tier1Pearls={tier1Pearls}
            tier2Pearls={tier2Pearls}
            tier3Pearls={tier3Pearls}
            tier2Drips={tier2Drips}
            tier3Drips={tier3Drips}
            tier1Hearts={tier1Hearts}
            strawberryPlacements={strawberryPlacements}
            topPearls={topPearls}
            geometries={staticGeometries}
            materials={materials}
            candlesLit={candlesLit}
            cakeMode={cakeMode}
            reducedMotion={reducedMotion}
            onToggleCandle={onToggleCandle}
          />

          {/* Invisible raycast plane at cake top — active in Cut Mode */}
          {cakeMode === 'cut' ? (
            <mesh
              position={[0, CUT_PLANE_Y, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              onPointerDown={handlePlanePointerDown}
              onPointerMove={handlePlanePointerMove}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
              onPointerLeave={handlePlanePointerLeave}
            >
              <circleGeometry args={[RAYCAST_DISC_R, 32]} />
              <meshBasicMaterial visible={false} side={THREE.DoubleSide} />
            </mesh>
          ) : null}

          {/* Guide ring in Cut Mode */}
          {cakeMode === 'cut' ? (
            <Line points={guideRingPts} color="#ff9fdb" lineWidth={1.2} transparent opacity={0.45} />
          ) : null}

          {/* Stroke 1 confirmed radial guide */}
          {stroke1Line ? (
            <Line points={stroke1Line} color="#ff5fc0" lineWidth={2.2} transparent opacity={0.9} />
          ) : null}

          {/* Hover radial preview line (60fps ref-updated) */}
          <line ref={hoverLineRef} geometry={hoverLineGeo} material={lineMaterials.hover} visible={false} />

          {/* Active drag path line (60fps ref-updated) */}
          <line ref={dragLineRef} geometry={dragLineGeo} material={lineMaterials.drag} visible={false} />

          {/* Real 3D pointer-controlled cake knife */}
          <CakeKnife visible={active && cakeMode === 'cut'} knifeStateRef={knifeStateRef} />

          {/* Crumbs */}
          {crumbs.map((crumb) => (
            <mesh key={crumb.key} position={crumb.pos} scale={crumb.scale}>
              <dodecahedronGeometry args={[1, 0]} />
              <meshStandardMaterial color={crumb.color} roughness={0.92} />
            </mesh>
          ))}
        </group>
      </Float>

      {/* Served slices on non-overlapping plates */}
      {servedSlices.map((wedge, idx) => (
        <ServedSlice
          key={`served-${idx}`}
          wedge={wedge}
          slotIndex={idx}
          materials={materials}
          staticGeometries={staticGeometries}
        />
      ))}
    </group>
  )
}
