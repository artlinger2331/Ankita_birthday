import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import {
  CELESTIAL_CRYSTALS,
  DISCOVERY_STARS,
  MEMORIES,
  ROSE_DISCOVERY,
} from '../data/memories.js'
import { getConstellationLayout } from '../utils/sceneLayout.js'
import {
  computeCardScrollPose,
  computeScrollCameraPose,
  getChapterTimelineState,
  getPlanetScrollOffset,
} from '../utils/memoriesTimeline.js'
import CelestialAstrolabe from './CelestialAstrolabe.jsx'
import CosmicHeartRibbons from './CosmicHeartRibbons.jsx'
import { CelestialCrystals, CosmicRose3D } from './CosmicInteractiveKeepsakes.jsx'
import MemoryCard3D from './MemoryCard3D.jsx'

const WING_CONSTELLATION_EDGES = [
  // Left wing star contour arcs (same-side left cards 0, 1, 2, 4, 10, 11, 12 — zero center crossings)
  [0, 1],
  [1, 4],
  [4, 2],
  [2, 11],
  [11, 10],
  [10, 12],
  [12, 1],
  [0, 2],
  // Right wing star contour arcs (same-side right cards 3, 5, 6, 7, 8, 9, 13 — zero center crossings)
  [3, 7],
  [7, 8],
  [8, 9],
  [9, 5],
  [5, 6],
  [6, 3],
  [13, 3],
  [13, 7],
]

// Non-crossing outer perimeter threads uniting keepsake stars, crystals & Cosmic Rose with nearby wings
const KEEPSAKE_CONSTELLATION_LINKS = [
  [{ kind: 'card', index: 0 }, { kind: 'crystal', id: 'crystal-amethyst' }],
  [{ kind: 'crystal', id: 'crystal-amethyst' }, { kind: 'star', id: 'star-wish' }],
  [{ kind: 'star', id: 'star-wish' }, { kind: 'outer', index: 0 }],
  [{ kind: 'outer', index: 0 }, { kind: 'outer', index: 5 }],
  [{ kind: 'card', index: 12 }, { kind: 'crystal', id: 'crystal-starlight' }],
  [{ kind: 'crystal', id: 'crystal-starlight' }, { kind: 'outer', index: 1 }],
  [{ kind: 'card', index: 3 }, { kind: 'crystal', id: 'crystal-lavender' }],
  [{ kind: 'crystal', id: 'crystal-lavender' }, { kind: 'star', id: 'star-orbit' }],
  [{ kind: 'star', id: 'star-orbit' }, { kind: 'outer', index: 2 }],
  [{ kind: 'card', index: 6 }, { kind: 'rose', id: 'cosmic-rose' }],
  [{ kind: 'rose', id: 'cosmic-rose' }, { kind: 'outer', index: 3 }],
  [{ kind: 'star', id: 'star-forever' }, { kind: 'card', index: 11 }],
  [{ kind: 'star', id: 'star-forever' }, { kind: 'card', index: 9 }],
]

const TOTAL_CONSTELLATION_EDGES = WING_CONSTELLATION_EDGES.length + KEEPSAKE_CONSTELLATION_LINKS.length

const CARD_NEIGHBORS = MEMORIES.map((_, idx) => {
  const set = new Set()
  for (const [a, b] of WING_CONSTELLATION_EDGES) {
    if (a === idx) set.add(b)
    if (b === idx) set.add(a)
  }
  return set
})

const CONSTELLATION_LINE_VERTEX = `
  attribute float aProgress;
  attribute float aBoost;
  varying float vProgress;
  varying float vBoost;
  void main() {
    vProgress = aProgress;
    vBoost = aBoost;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const CONSTELLATION_LINE_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uHasSelection;
  uniform vec3 uColorBase;
  uniform vec3 uColorHot;
  varying float vProgress;
  varying float vBoost;
  void main() {
    float endFade = smoothstep(0.0, 0.14, vProgress) * smoothstep(1.0, 0.86, vProgress);
    float wave = 0.55 + 0.45 * sin((vProgress * 2.2 - uTime * 0.42) * 6.2831);
    vec3 col = mix(uColorBase, uColorHot, clamp(vBoost * 0.88 + wave * 0.16, 0.0, 1.0));
    float dimFactor = mix(1.0, mix(0.28, 1.38, vBoost), uHasSelection);
    float alpha = uOpacity * endFade * (0.52 + 0.48 * wave) * (0.76 + vBoost * 0.94) * dimFactor;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
  }
`

const SELECTION_TRAIL_VERTEX = `
  attribute float aProgress;
  varying float vProgress;
  void main() {
    vProgress = aProgress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const SELECTION_TRAIL_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColorStart;
  uniform vec3 uColorEnd;
  varying float vProgress;
  void main() {
    float endFade = smoothstep(0.0, 0.12, vProgress) * smoothstep(1.0, 0.88, vProgress);
    float flow = pow(max(0.001, 0.5 + 0.5 * sin((vProgress * 2.6 - uTime * 0.65) * 6.2831)), 2.2);
    vec3 col = mix(uColorStart, uColorEnd, vProgress);
    float alpha = endFade * (0.35 + 0.65 * flow) * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.75));
  }
`

const OUTER_DECOR_STARS = [
  [-6.8, 2.15, -4.6],
  [-6.1, -2.35, -4.9],
  [6.6, 2.25, -4.4],
  [6.3, -2.15, -4.8],
  [0.15, 2.95, -5.6],
  [-4.1, 2.75, -5.2],
  [4.3, -2.45, -5.2],
]

const PLANET_TRAIL_SLOTS = [0, 1, 2, 3, 4]
const PLANET_BASE_POS = [1.18, 0.56, -6.15]

function createSoftRadialGlowTexture() {
  if (typeof document === 'undefined') return null
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size / 2
    const grad = ctx.createRadialGradient(c, c, 2, c, c, c)
    grad.addColorStop(0.0, 'rgba(255, 165, 224, 0.58)')
    grad.addColorStop(0.28, 'rgba(184, 149, 255, 0.28)')
    grad.addColorStop(0.65, 'rgba(116, 74, 206, 0.09)')
    grad.addColorStop(1.0, 'rgba(8, 7, 21, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createStarflareTexture() {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size / 2
    const grad = ctx.createRadialGradient(c, c, 0.5, c, c, c)
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)')
    grad.addColorStop(0.09, 'rgba(246, 232, 255, 0.88)')
    grad.addColorStop(0.24, 'rgba(184, 149, 255, 0.18)')
    grad.addColorStop(0.55, 'rgba(110, 74, 190, 0.03)')
    grad.addColorStop(1.0, 'rgba(23, 16, 45, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)

    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const hG = ctx.createLinearGradient(16, c, size - 16, c)
    hG.addColorStop(0, 'rgba(255,255,255,0)')
    hG.addColorStop(0.5, 'rgba(255,255,255,0.6)')
    hG.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = hG
    ctx.fillRect(16, c - 0.8, size - 32, 1.6)

    const vG = ctx.createLinearGradient(c, 16, c, size - 16)
    vG.addColorStop(0, 'rgba(255,255,255,0)')
    vG.addColorStop(0.5, 'rgba(255,255,255,0.6)')
    vG.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = vG
    ctx.fillRect(c - 0.8, 16, 1.6, size - 32)
    ctx.restore()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildOrbitalArc(radiusX, radiusY, z, startAngle, endAngle, segments = 72) {
  const pts = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const a = startAngle + (endAngle - startAngle) * t
    pts.push([Math.cos(a) * radiusX, Math.sin(a) * radiusY, z])
  }
  return pts
}

/**
 * Generates wide, balanced outer-perimeter coordinates framing both flanks of the
 * central Cosmic Heart & Celestial Astrolabe without obscuring either centerpiece.
 */
function buildWideFinalePositions(count, spreadX, spreadY, offsetY) {
  const leftSlots = [
    [-3.32, 1.56, -1.75],
    [-4.35, 1.82, -2.05],
    [-3.55, 0.25, -1.4],
    [-4.68, 0.72, -1.68],
    [-4.52, -0.58, -1.78],
    [-3.42, -0.96, -1.5],
    [-4.22, -1.35, -2.0],
  ]
  const rightSlots = [
    [3.32, 1.56, -1.75],
    [3.42, -0.96, -1.5],
    [3.55, 0.25, -1.4],
    [4.35, 1.82, -2.05],
    [4.68, 0.72, -1.68],
    [4.52, -0.58, -1.78],
    [4.22, -1.35, -2.0],
  ]

  let leftCursor = 0
  let rightCursor = 0
  const positions = []
  for (let i = 0; i < count; i++) {
    const baseX = MEMORIES[i]?.position?.[0] ?? 0
    const isLeft = baseX < 0
    const slot = isLeft
      ? leftSlots[leftCursor++ % leftSlots.length]
      : rightSlots[rightCursor++ % rightSlots.length]
    positions.push([
      slot[0] * spreadX,
      slot[1] * spreadY + offsetY + 0.22,
      slot[2],
    ])
  }
  return positions
}

/**
 * Central shaded purple-indigo minor planet recessed behind the Cosmic Heart
 * with directional sunlight terminator, darker night crescent, restrained Fresnel
 * rim lighting (zero opaque outer halo sphere), and whisper-thin tilted rings.
 */
function CentralMemoryPlanet({
  scale = 1,
  isMobile = false,
  selectedMemoryId,
  memoriesScrollRef,
  reducedMotion,
}) {
  const groupRef = useRef(null)
  const planetRef = useRef(null)
  const ring1Ref = useRef(null)
  const ring2Ref = useRef(null)
  const planetMatRef = useRef(null)
  const pulseRef = useRef(0)
  const lastSelectedRef = useRef(selectedMemoryId)
  const lastSpotlightRef = useRef(null)

  const hasSelection = Boolean(selectedMemoryId)

  useEffect(() => {
    if (selectedMemoryId && selectedMemoryId !== lastSelectedRef.current) {
      pulseRef.current = 1
    }
    lastSelectedRef.current = selectedMemoryId
  }, [selectedMemoryId])

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDim: { value: 0 },
      uPulse: { value: 0 },
      uScroll: { value: 0 },
    }),
    [],
  )

  const ring1 = useMemo(() => buildOrbitalArc(1.36, 0.36, 0, 0, Math.PI * 2, 72), [])
  const ring2 = useMemo(() => buildOrbitalArc(1.68, 0.45, 0, 0, Math.PI * 2, 72), [])

  const ringParticleGeo = useMemo(() => {
    const count = 20
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      const useOuter = i % 2 === 1
      const rx = useOuter ? 1.68 : 1.36
      const ry = useOuter ? 0.45 : 0.36
      positions[i * 3] = Math.cos(a) * rx
      positions[i * 3 + 1] = Math.sin(a) * ry
      positions[i * 3 + 2] = (i % 3 - 1) * 0.025
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return geo
  }, [])

  useEffect(() => () => ringParticleGeo.dispose(), [ringParticleGeo])

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const p = memoriesScrollRef?.current?.progress ?? 0

    const spotlightId = !hasSelection ? getChapterTimelineState(p).spotlightId : null
    if (spotlightId && spotlightId !== lastSpotlightRef.current) {
      pulseRef.current = Math.max(pulseRef.current, 0.72)
    }
    lastSpotlightRef.current = spotlightId

    if (pulseRef.current > 0.001) {
      pulseRef.current = Math.max(0, pulseRef.current - safeDelta * 0.9)
    } else {
      pulseRef.current = 0
    }

    if (!reducedMotion) {
      if (planetRef.current) {
        planetRef.current.rotation.y += safeDelta * 0.065
      }
      if (ring1Ref.current) {
        ring1Ref.current.rotation.z += safeDelta * 0.028
      }
      if (ring2Ref.current) {
        ring2Ref.current.rotation.z -= safeDelta * 0.02
      }
      if (planetMatRef.current) {
        planetMatRef.current.uniforms.uTime.value = state.clock.elapsedTime
      }
    }

    if (planetMatRef.current) {
      planetMatRef.current.uniforms.uDim.value = THREE.MathUtils.damp(
        planetMatRef.current.uniforms.uDim.value,
        hasSelection ? 1 : 0,
        5,
        safeDelta,
      )
      planetMatRef.current.uniforms.uPulse.value = pulseRef.current
      planetMatRef.current.uniforms.uScroll.value = THREE.MathUtils.damp(
        planetMatRef.current.uniforms.uScroll.value,
        p,
        4,
        safeDelta,
      )
    }

    if (groupRef.current) {
      const { offsetX, finaleLift, travelDepth } = getPlanetScrollOffset(p, isMobile)
      const targetX = PLANET_BASE_POS[0] + (hasSelection ? 0 : offsetX)
      const targetZ = PLANET_BASE_POS[2] + (travelDepth || 0)
      const arriveBoost = THREE.MathUtils.clamp(p / 0.15, 0, 1) * 0.06
      const targetScale = scale * (0.82 + arriveBoost + finaleLift * 0.18)
      groupRef.current.position.x = THREE.MathUtils.damp(groupRef.current.position.x, targetX, 8, safeDelta)
      groupRef.current.position.z = THREE.MathUtils.damp(groupRef.current.position.z, targetZ, 8, safeDelta)
      groupRef.current.position.y = THREE.MathUtils.damp(
        groupRef.current.position.y,
        PLANET_BASE_POS[1] + finaleLift,
        8,
        safeDelta,
      )
      const nextS = THREE.MathUtils.damp(groupRef.current.scale.x, targetScale, 8, safeDelta)
      groupRef.current.scale.setScalar(nextS)
    }
  })

  return (
    <group ref={groupRef} position={PLANET_BASE_POS} scale={scale * 0.72}>
      {/* Realistic directional day/night shaded secondary purple-indigo planet + Fresnel rim */}
      <mesh ref={planetRef}>
        <sphereGeometry args={[0.84, 44, 34]} />
        <shaderMaterial
          ref={planetMatRef}
          uniforms={uniforms}
          vertexShader={`
            varying vec3 vNormal;
            varying vec3 vPos;
            varying vec3 vViewPos;
            void main() {
              vPos = position;
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              vViewPos = -mvPosition.xyz;
              vNormal = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * mvPosition;
            }
          `}
          fragmentShader={`
            uniform float uTime;
            uniform float uDim;
            uniform float uPulse;
            uniform float uScroll;
            varying vec3 vNormal;
            varying vec3 vPos;
            varying vec3 vViewPos;

            float hash(vec2 p) {
              return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }

            float noise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }

            float fbm(vec2 p) {
              float v = 0.0;
              float a = 0.5;
              for (int i = 0; i < 4; i++) {
                v += a * noise(p);
                p *= 2.02;
                a *= 0.5;
              }
              return v;
            }

            void main() {
              vec3 n = normalize(vNormal);
              vec3 v = normalize(vViewPos);
              vec3 sunDir = normalize(vec3(0.76, 0.42, 0.48));
              float sunDot = dot(n, sunDir);
              float terminator = smoothstep(-0.15, 0.52, sunDot);

              float angle = atan(vPos.z, vPos.x);
              vec2 surfUv = vec2(angle * 0.95 + uTime * 0.012, vPos.y * 2.1);
              float cloud = fbm(surfUv * 2.2);
              float swirls = fbm(surfUv * 3.6 + vec2(cloud * 1.35, -uTime * 0.008));

              vec3 shadowPlum = vec3(0.014, 0.011, 0.044);
              vec3 twilightIndigo = vec3(0.072, 0.052, 0.16);
              vec3 litViolet = vec3(0.22, 0.115, 0.39);
              vec3 sunlitRose = vec3(0.52, 0.25, 0.50);
              vec3 rimLavender = vec3(0.62, 0.48, 0.88);
              vec3 roseTerminator = vec3(0.68, 0.34, 0.56);

              vec3 surface = mix(shadowPlum, twilightIndigo, smoothstep(0.18, 0.72, cloud));
              vec3 dayAlbedo = mix(litViolet, sunlitRose, smoothstep(0.42, 0.82, swirls) * (0.4 + 0.24 * uScroll));
              surface = mix(surface * 0.8, dayAlbedo, terminator);
              float terminatorBand = exp(-pow(sunDot * 4.4, 2.0));
              surface += roseTerminator * terminatorBand * 0.14;

              // Subtle limb darkening & restrained sunlit Fresnel rim keeping planet visually secondary
              float ndotv = clamp(dot(n, v), 0.0, 1.0);
              float limb = pow(max(0.08, ndotv), 0.32);
              float fresnel = pow(max(0.001, 1.0 - ndotv), 3.6);
              float rimMask = 0.12 + 0.88 * smoothstep(-0.2, 0.62, sunDot);
              float finaleGlow = smoothstep(0.72, 0.96, uScroll) * 0.14;

              vec3 finalCol = surface * limb + rimLavender * fresnel * rimMask * (0.38 + finaleGlow + uPulse * 0.32);
              finalCol *= mix(1.0, 0.65, uDim) + uPulse * 0.14;

              gl_FragColor = vec4(finalCol, 1.0);
            }
          `}
        />
      </mesh>

      {/* Whisper-thin inner orbital ring + shepherd moonlet + delicate ring starlets */}
      <group rotation={[0.42, 0.15, -0.22]}>
        <group ref={ring1Ref}>
          <Line
            points={ring1}
            color="#B895FF"
            lineWidth={0.75}
            transparent
            opacity={hasSelection ? 0.08 : 0.16}
          />
          <mesh position={[1.48, 0, 0]}>
            <sphereGeometry args={[0.062, 16, 12]} />
            <meshStandardMaterial
              color="#c8bef2"
              roughness={0.78}
              metalness={0.12}
              emissive="#4a3778"
              emissiveIntensity={hasSelection ? 0.08 : 0.22}
            />
          </mesh>
          <points geometry={ringParticleGeo}>
            <pointsMaterial
              color="#EADCFB"
              size={0.028}
              sizeAttenuation
              transparent
              opacity={hasSelection ? 0.22 : 0.48}
              depthWrite={false}
            />
          </points>
        </group>
      </group>

      {/* Subtle outer tilted ring */}
      <group rotation={[-0.28, -0.18, 0.26]}>
        <group ref={ring2Ref}>
          <Line
            points={ring2}
            color="#FF8FD8"
            lineWidth={0.65}
            transparent
            opacity={hasSelection ? 0.06 : 0.11}
          />
        </group>
      </group>
    </group>
  )
}

const TRAIL_CURVE_SEGMENTS = 36

/**
 * Animates a graceful curved starlight ribbon and soft light wisps flowing
 * FROM the central Cosmic Heart TOWARD the currently selected or spotlighted memory.
 */
function SelectionLightTrail({
  nodes,
  layout,
  selectedMemoryId,
  isMobile,
  memoriesScrollRef,
  reducedMotion,
  starflareTex,
}) {
  const trailRefs = useRef([])
  const trailLineRef = useRef(null)
  const trailLineMatRef = useRef(null)
  const arrivalPulseRef = useRef(0)
  const lastTargetKeyRef = useRef('')

  const selectedIndex = useMemo(
    () => (selectedMemoryId ? nodes.findIndex((n) => n.memory.id === selectedMemoryId) : -1),
    [nodes, selectedMemoryId],
  )

  const trailCurveGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const positions = new Float32Array((TRAIL_CURVE_SEGMENTS + 1) * 3)
    const progresses = new Float32Array(TRAIL_CURVE_SEGMENTS + 1)
    for (let i = 0; i <= TRAIL_CURVE_SEGMENTS; i++) {
      progresses[i] = i / TRAIL_CURVE_SEGMENTS
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progresses, 1))
    return geo
  }, [])

  const trailUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorStart: { value: new THREE.Color('#FF9CE0') },
      uColorEnd: { value: new THREE.Color('#C8B4FF') },
    }),
    [],
  )

  useEffect(() => () => trailCurveGeo.dispose(), [trailCurveGeo])

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const p = memoriesScrollRef?.current?.progress ?? 0
    const timeline = getChapterTimelineState(p)
    const hasSel = selectedIndex !== -1
    const spotlightId = !hasSel ? timeline.spotlightId : null
    const spotlightIdx = spotlightId ? nodes.findIndex((n) => n.memory.id === spotlightId) : -1
    const activeIdx = hasSel ? selectedIndex : spotlightIdx
    const tNow = state.clock.elapsedTime

    const targetKey = activeIdx !== -1 ? `${hasSel ? 'sel' : 'spot'}-${activeIdx}` : ''
    if (targetKey && targetKey !== lastTargetKeyRef.current) {
      arrivalPulseRef.current = 1
    }
    lastTargetKeyRef.current = targetKey

    if (arrivalPulseRef.current > 0.001) {
      arrivalPulseRef.current = Math.max(0, arrivalPulseRef.current - safeDelta * 0.72)
    } else {
      arrivalPulseRef.current = 0
    }

    if (activeIdx !== -1 && starflareTex) {
      const node = nodes[activeIdx]
      const cameraPose = computeScrollCameraPose(p, layout, isMobile)
      const cardPose = computeCardScrollPose({
        memory: node.memory,
        index: node.index,
        basePosition: node.position,
        finalePosition: node.finalePosition,
        timeline,
        cameraPose,
        layout,
        isMobile,
        isSelected: hasSel,
      })

      // Origin: central Cosmic Heart core -> Destination: chosen photograph card star anchor
      const heartOrigin = [0, layout.offsetY + (isMobile ? 0.5 : 0.48), -1.62]
      const selStar = [
        cardPose.x,
        cardPose.y + 0.78 * layout.cardScale * cardPose.chapterBaseScale,
        cardPose.z - 0.14,
      ]
      const ctrl = [
        (heartOrigin[0] + selStar[0]) * 0.5,
        Math.max(heartOrigin[1], selStar[1]) + 0.85,
        (heartOrigin[2] + selStar[2]) * 0.5 + 0.25,
      ]

      const posAttr = trailLineRef.current?.geometry?.attributes?.position
      if (posAttr) {
        const arr = posAttr.array
        for (let s = 0; s <= TRAIL_CURVE_SEGMENTS; s++) {
          const frac = s / TRAIL_CURVE_SEGMENTS
          const inv = 1 - frac
          arr[s * 3] = inv * inv * heartOrigin[0] + 2 * inv * frac * ctrl[0] + frac * frac * selStar[0]
          arr[s * 3 + 1] = inv * inv * heartOrigin[1] + 2 * inv * frac * ctrl[1] + frac * frac * selStar[1]
          arr[s * 3 + 2] = inv * inv * heartOrigin[2] + 2 * inv * frac * ctrl[2] + frac * frac * selStar[2]
        }
        posAttr.needsUpdate = true
      }

      if (trailLineRef.current) {
        trailLineRef.current.visible = true
      }
      if (trailLineMatRef.current) {
        if (!reducedMotion) trailLineMatRef.current.uniforms.uTime.value = tNow
        const targetLineOp = (hasSel ? 0.48 : 0.28) + arrivalPulseRef.current * 0.22
        trailLineMatRef.current.uniforms.uOpacity.value = THREE.MathUtils.damp(
          trailLineMatRef.current.uniforms.uOpacity.value,
          targetLineOp,
          6,
          safeDelta,
        )
      }

      for (let i = 0; i < PLANET_TRAIL_SLOTS.length; i++) {
        const sprite = trailRefs.current[i]
        if (!sprite) continue
        if (reducedMotion) {
          sprite.visible = false
          continue
        }
        const frac = (tNow * 0.48 + i / PLANET_TRAIL_SLOTS.length) % 1
        const inv = 1 - frac
        sprite.visible = true
        sprite.position.set(
          inv * inv * heartOrigin[0] + 2 * inv * frac * ctrl[0] + frac * frac * selStar[0],
          inv * inv * heartOrigin[1] + 2 * inv * frac * ctrl[1] + frac * frac * selStar[1],
          inv * inv * heartOrigin[2] + 2 * inv * frac * ctrl[2] + frac * frac * selStar[2],
        )
        const fade = Math.sin(frac * Math.PI)
        sprite.scale.setScalar(0.11 + fade * (0.08 + arrivalPulseRef.current * 0.04))
        if (sprite.material) {
          sprite.material.opacity = fade * (hasSel ? 0.88 : 0.62)
        }
      }
    } else {
      if (trailLineMatRef.current) {
        trailLineMatRef.current.uniforms.uOpacity.value = THREE.MathUtils.damp(
          trailLineMatRef.current.uniforms.uOpacity.value,
          0,
          7,
          safeDelta,
        )
        if (trailLineRef.current && trailLineMatRef.current.uniforms.uOpacity.value < 0.005) {
          trailLineRef.current.visible = false
        }
      }
      for (let i = 0; i < PLANET_TRAIL_SLOTS.length; i++) {
        if (trailRefs.current[i]) trailRefs.current[i].visible = false
      }
    }
  })

  if (!starflareTex) return null

  return (
    <group>
      <line ref={trailLineRef} geometry={trailCurveGeo} raycast={() => null} frustumCulled={false}>
        <shaderMaterial
          ref={trailLineMatRef}
          uniforms={trailUniforms}
          vertexShader={SELECTION_TRAIL_VERTEX}
          fragmentShader={SELECTION_TRAIL_FRAGMENT}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </line>

      {PLANET_TRAIL_SLOTS.map((i) => (
        <sprite
          key={`planet-trail-${i}`}
          ref={(el) => {
            trailRefs.current[i] = el
          }}
          visible={false}
          scale={[0.14, 0.14, 1]}
        >
          <spriteMaterial
            map={starflareTex}
            color="#FFB0E4"
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      ))}
    </group>
  )
}

function DiscoveryStarNode({
  star,
  isActive,
  isDiscovered,
  isNearSelection,
  reducedMotion,
  starflareTex,
  onSelect,
}) {
  const [hovered, setHovered] = useState(false)
  const spriteRef = useRef(null)

  useFrame((state) => {
    if (typeof document !== 'undefined' && document.hidden) return
    if (!spriteRef.current || reducedMotion) return
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 1.9) * 0.12
    const base = isActive || hovered ? 0.28 : isNearSelection ? 0.24 : isDiscovered ? 0.19 : 0.2
    spriteRef.current.scale.setScalar(base * pulse)
  })

  return (
    <group position={star.position}>
      {/* Raycastable invisible pointer hitbox keeping discovery star selection reliable without visual circle clutter */}
      <mesh
        onClick={(e) => {
          e.stopPropagation()
          onSelect(star.id)
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHovered(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={(e) => {
          e.stopPropagation()
          setHovered(false)
          document.body.style.cursor = 'auto'
        }}
      >
        <sphereGeometry args={[0.26, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {starflareTex ? (
        <sprite
          ref={spriteRef}
          scale={[isActive || hovered ? 0.28 : isNearSelection ? 0.24 : 0.2, isActive || hovered ? 0.28 : isNearSelection ? 0.24 : 0.2, 1]}
        >
          <spriteMaterial
            map={starflareTex}
            color={isActive || hovered ? '#FF8FD8' : isNearSelection ? '#FFD2F2' : isDiscovered ? '#F8D4EE' : '#EAE4FF'}
            transparent
            opacity={isActive || hovered ? 0.98 : isNearSelection ? 0.9 : 0.78}
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      ) : null}
    </group>
  )
}

/**
 * Coordinates the Day 3 Memory Constellation: deep shaded planet, multi-layered 3D
 * Cosmic Heart Ribbons, architectural 3D Celestial Astrolabe, animated constellation
 * threads connecting memories/stars/crystals/rose, soft selection light trail toward
 * focused memories, nearby star illumination, and flippable 3D photograph cards.
 */
export default function MemoryConstellation({
  active,
  selectedMemoryId,
  selectedFlipped,
  activeDiscoveryId,
  discoveredStarIds,
  memoriesScrollRef,
  reducedMotion,
  onSelectMemory,
  onSelectDiscovery,
}) {
  const constellationGroupRef = useRef(null)
  const starNodeRefs = useRef([])
  const outerStarRefs = useRef([])
  const heartGlowMatRef = useRef(null)
  const constellationLineMatRef = useRef(null)
  const constellationLineSegsRef = useRef(null)
  const heartSelPulseRef = useRef(0)
  const prevSelectionRef = useRef(selectedMemoryId)
  const { size } = useThree()

  const layout = useMemo(() => getConstellationLayout(size), [size])
  const isMobile = size.width < 768
  const hasSelection = Boolean(selectedMemoryId)

  useEffect(() => {
    if (selectedMemoryId && selectedMemoryId !== prevSelectionRef.current) {
      heartSelPulseRef.current = 1
    }
    prevSelectionRef.current = selectedMemoryId
  }, [selectedMemoryId])

  const heartGlowTexture = useMemo(() => createSoftRadialGlowTexture(), [])
  const starflareTex = useMemo(() => createStarflareTexture(), [])

  const constellationLineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const vertCount = TOTAL_CONSTELLATION_EDGES * 2
    const positions = new Float32Array(vertCount * 3)
    const progresses = new Float32Array(vertCount)
    const boosts = new Float32Array(vertCount)
    for (let e = 0; e < TOTAL_CONSTELLATION_EDGES; e++) {
      progresses[e * 2] = 0
      progresses[e * 2 + 1] = 1
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progresses, 1))
    geo.setAttribute('aBoost', new THREE.BufferAttribute(boosts, 1))
    return geo
  }, [])

  const constellationUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0.22 },
      uHasSelection: { value: 0 },
      uColorBase: { value: new THREE.Color('#B895FF') },
      uColorHot: { value: new THREE.Color('#FF9CE0') },
    }),
    [],
  )

  useEffect(() => () => {
    if (heartGlowTexture) heartGlowTexture.dispose()
    if (starflareTex) starflareTex.dispose()
    constellationLineGeo.dispose()
  }, [heartGlowTexture, starflareTex, constellationLineGeo])

  const finalePerimeterPoints = useMemo(
    () =>
      buildWideFinalePositions(
        MEMORIES.length,
        layout.spreadX,
        layout.spreadY,
        layout.offsetY,
      ),
    [layout.spreadX, layout.spreadY, layout.offsetY],
  )

  const nodes = useMemo(() => {
    return MEMORIES.map((memory, idx) => {
      const tierScale = memory.tierScale ?? 1.0
      const pos = [
        memory.position[0] * layout.spreadX,
        memory.position[1] * layout.spreadY + layout.offsetY,
        memory.position[2] * layout.spreadZ,
      ]
      const starPos = [
        pos[0],
        pos[1] + 0.84 * layout.cardScale * tierScale,
        pos[2] - 0.16,
      ]
      const fPos = finalePerimeterPoints[idx] || pos

      return {
        memory,
        index: idx,
        position: pos,
        starPos,
        finalePosition: fPos,
      }
    })
  }, [layout, finalePerimeterPoints])

  const selectedIndex = useMemo(
    () => (selectedMemoryId ? nodes.findIndex((n) => n.memory.id === selectedMemoryId) : -1),
    [nodes, selectedMemoryId],
  )

  const nearDiscoveryStarIds = useMemo(() => {
    if (selectedIndex === -1) return new Set()
    const selPos = nodes[selectedIndex].starPos
    const set = new Set()
    for (const s of DISCOVERY_STARS) {
      const dist = Math.hypot(
        s.position[0] - selPos[0],
        s.position[1] - selPos[1],
        s.position[2] - selPos[2],
      )
      if (dist < 4.8) set.add(s.id)
    }
    return set
  }, [nodes, selectedIndex])

  const liveStarCoordsRef = useRef(MEMORIES.map(() => [0, 0, 0]))
  const nearColorRef = useRef(new THREE.Color('#E2C6FF'))
  const selColorRef = useRef(new THREE.Color('#FF90D9'))
  const baseStarColorRef = useRef(new THREE.Color('#EAE4FF'))
  const outerBaseColorARef = useRef(new THREE.Color('#E8ECFF'))
  const outerBaseColorBRef = useRef(new THREE.Color('#D5BDFF'))

  useFrame((state, delta) => {
    if (!active || (typeof document !== 'undefined' && document.hidden)) return
    const safeDelta = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const p = memoriesScrollRef?.current?.progress ?? 0
    const timeline = getChapterTimelineState(p)
    const cameraPose = computeScrollCameraPose(p, layout, isMobile)

    if (heartSelPulseRef.current > 0.001) {
      heartSelPulseRef.current = Math.max(0, heartSelPulseRef.current - safeDelta * 0.72)
    } else {
      heartSelPulseRef.current = 0
    }

    if (constellationGroupRef.current && !reducedMotion) {
      const finaleCalm = 1 - timeline.heartFormationWeight * 0.78
      constellationGroupRef.current.rotation.y =
        Math.sin(t * 0.09) * 0.008 * finaleCalm * (hasSelection ? 0 : 1)
    }

    const spotlightId = !hasSelection ? timeline.spotlightId : null
    const spotlightIdx = spotlightId ? nodes.findIndex((n) => n.memory.id === spotlightId) : -1
    const coords = liveStarCoordsRef.current

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      const isCardSelected = hasSelection && n.memory.id === selectedMemoryId
      const cardPose = computeCardScrollPose({
        memory: n.memory,
        index: i,
        basePosition: n.position,
        finalePosition: n.finalePosition,
        timeline,
        cameraPose,
        layout,
        isMobile,
        isSelected: isCardSelected,
      })

      const starYOffset =
        (0.84 - cardPose.heartBlend * 0.16) *
        layout.cardScale *
        cardPose.chapterBaseScale *
        cardPose.focusScaleMult
      coords[i][0] = cardPose.x
      coords[i][1] = cardPose.y + starYOffset
      coords[i][2] = cardPose.z - 0.14
    }

    const selCoord = selectedIndex !== -1 ? coords[selectedIndex] : null
    const neighborSet = selectedIndex !== -1 ? CARD_NEIGHBORS[selectedIndex] : null

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      const sx = coords[i][0]
      const sy = coords[i][1]
      const sz = coords[i][2]
      const starSprite = starNodeRefs.current[i]
      if (!starSprite) continue

      const isCardSelected = i === selectedIndex
      let isNearSelected = false
      if (hasSelection && selCoord && !isCardSelected) {
        const dSel = Math.hypot(sx - selCoord[0], sy - selCoord[1], sz - selCoord[2])
        isNearSelected = Boolean(neighborSet?.has(i)) || dSel < 3.45
      }

      const isFocusedStar =
        isCardSelected || isNearSelected || (!hasSelection && spotlightId === n.memory.id)
      const targetScale = isCardSelected
        ? 0.26
        : isNearSelected
          ? 0.215
          : isFocusedStar
            ? 0.24
            : hasSelection
              ? 0.115
              : 0.145 + timeline.heartFormationWeight * 0.04
      starSprite.position.set(sx, sy, sz)
      starSprite.scale.setScalar(targetScale)

      if (starSprite.material) {
        const targetCol = isCardSelected
          ? selColorRef.current
          : isNearSelected
            ? nearColorRef.current
            : baseStarColorRef.current
        starSprite.material.color.copy(targetCol)
        starSprite.material.opacity = isCardSelected
          ? 0.98
          : isNearSelected
            ? 0.88
            : hasSelection
              ? 0.28
              : 0.74
      }
    }

    // Illuminate nearby decorative constellation anchors softly when a memory is selected
    for (let k = 0; k < OUTER_DECOR_STARS.length; k++) {
      const sp = outerStarRefs.current[k]
      if (!sp) continue
      const pos = OUTER_DECOR_STARS[k]
      let nearOuter = false
      if (hasSelection && selCoord) {
        const dOuter = Math.hypot(pos[0] - selCoord[0], pos[1] - selCoord[1], pos[2] - selCoord[2])
        nearOuter = dOuter < 4.5
      }
      const baseScale = nearOuter ? 0.148 : hasSelection ? 0.08 : 0.098
      const tw = reducedMotion ? 1 : 0.92 + Math.sin(t * 1.6 + k * 1.4) * 0.08
      sp.scale.setScalar(baseScale * tw)
      if (sp.material) {
        sp.material.color.copy(
          nearOuter ? nearColorRef.current : k % 2 === 0 ? outerBaseColorARef.current : outerBaseColorBRef.current,
        )
        sp.material.opacity = nearOuter ? 0.82 : hasSelection ? 0.24 : 0.5
      }
    }

    // Resolve live keepsake world endpoints (matching CosmicInteractiveKeepsakes motion)
    const keepsakePos = (desc) => {
      if (desc.kind === 'card') {
        const c = coords[desc.index]
        return { p: c, hot: desc.index === selectedIndex || desc.index === spotlightIdx }
      }
      if (desc.kind === 'outer') {
        const op = OUTER_DECOR_STARS[desc.index]
        const hot = Boolean(
          hasSelection &&
            selCoord &&
            Math.hypot(op[0] - selCoord[0], op[1] - selCoord[1], op[2] - selCoord[2]) < 4.5,
        )
        return { p: op, hot }
      }
      if (desc.kind === 'rose') {
        const base = isMobile ? ROSE_DISCOVERY.mobilePosition : ROSE_DISCOVERY.position
        const parallaxZ = Math.sin(p * Math.PI) * 0.25
        return {
          p: [base[0], base[1] + (isMobile ? layout.offsetY * 0.5 : 0), base[2] + parallaxZ],
          hot: activeDiscoveryId === desc.id,
        }
      }
      if (desc.kind === 'crystal') {
        const cr = CELESTIAL_CRYSTALS.find((c) => c.id === desc.id)
        const base = cr ? (isMobile ? cr.mobilePosition : cr.position) : [0, 0, 0]
        const parallaxZ = Math.sin(p * Math.PI) * 0.22
        return { p: [base[0], base[1], base[2] + parallaxZ], hot: activeDiscoveryId === desc.id }
      }
      const st = DISCOVERY_STARS.find((s) => s.id === desc.id)
      const sp = st ? st.position : [0, 0, 0]
      return {
        p: sp,
        hot: activeDiscoveryId === desc.id || nearDiscoveryStarIds.has(desc.id),
      }
    }

    // Update unified animated constellation lines uniting card stars, keepsakes & outer perimeter stars
    const lineGeo = constellationLineSegsRef.current?.geometry
    const posAttr = lineGeo?.attributes?.position
    const boostAttr = lineGeo?.attributes?.aBoost
    if (posAttr && boostAttr) {
      const arr = posAttr.array
      const bArr = boostAttr.array
      for (let e = 0; e < WING_CONSTELLATION_EDGES.length; e++) {
        const [aIdx, bIdx] = WING_CONSTELLATION_EDGES[e]
        const a = coords[aIdx]
        const b = coords[bIdx]
        const base = e * 6
        if (a && b) {
          arr[base] = a[0]
          arr[base + 1] = a[1]
          arr[base + 2] = a[2]
          arr[base + 3] = b[0]
          arr[base + 4] = b[1]
          arr[base + 5] = b[2]
          const hot =
            aIdx === selectedIndex ||
            bIdx === selectedIndex ||
            (!hasSelection && (aIdx === spotlightIdx || bIdx === spotlightIdx))
          const val = hot ? 1.0 : 0.0
          bArr[e * 2] = val
          bArr[e * 2 + 1] = val
        }
      }

      for (let k = 0; k < KEEPSAKE_CONSTELLATION_LINKS.length; k++) {
        const [descA, descB] = KEEPSAKE_CONSTELLATION_LINKS[k]
        const ra = keepsakePos(descA)
        const rb = keepsakePos(descB)
        const edgeIdx = WING_CONSTELLATION_EDGES.length + k
        const base = edgeIdx * 6
        arr[base] = ra.p[0]
        arr[base + 1] = ra.p[1]
        arr[base + 2] = ra.p[2]
        arr[base + 3] = rb.p[0]
        arr[base + 4] = rb.p[1]
        arr[base + 5] = rb.p[2]
        const val = ra.hot || rb.hot ? 1.0 : 0.0
        bArr[edgeIdx * 2] = val
        bArr[edgeIdx * 2 + 1] = val
      }

      posAttr.needsUpdate = true
      boostAttr.needsUpdate = true
    }

    if (constellationLineMatRef.current) {
      if (!reducedMotion) constellationLineMatRef.current.uniforms.uTime.value = t
      const heartHighlight = timeline.heartFormationWeight * 0.26
      const baseOpacity = timeline.arrivalWeight * 0.18 + (1 - timeline.arrivalWeight) * 0.1
      constellationLineMatRef.current.uniforms.uOpacity.value = THREE.MathUtils.damp(
        constellationLineMatRef.current.uniforms.uOpacity.value,
        baseOpacity + heartHighlight,
        6,
        safeDelta,
      )
      constellationLineMatRef.current.uniforms.uHasSelection.value = THREE.MathUtils.damp(
        constellationLineMatRef.current.uniforms.uHasSelection.value,
        hasSelection ? 1 : 0,
        6,
        safeDelta,
      )
    }

    if (heartGlowMatRef.current) {
      const breathe = reducedMotion ? 1 : 0.92 + Math.sin(t * 1.3) * 0.08
      const heroGlow = timeline.arrivalWeight * 0.16
      const heartGlow = timeline.heartFormationWeight * 0.24 + timeline.finaleWeight * 0.2
      const selGlow = (0.17 + heartSelPulseRef.current * 0.09) * breathe
      heartGlowMatRef.current.opacity = hasSelection
        ? selGlow
        : Math.max(heroGlow, heartGlow) * breathe
    }
  })

  if (!active) {
    return null
  }

  return (
    <group ref={constellationGroupRef}>
      {/* Central shaded minor planet positioned behind heart depth without obscuring it */}
      <CentralMemoryPlanet
        scale={layout.cardScale}
        isMobile={isMobile}
        selectedMemoryId={selectedMemoryId}
        memoriesScrollRef={memoriesScrollRef}
        reducedMotion={reducedMotion}
      />

      {/* Sculptural 3D Luminous Cosmic Heart Ribbons */}
      <CosmicHeartRibbons
        cardScale={layout.cardScale}
        offsetY={layout.offsetY}
        isMobile={isMobile}
        selectedMemoryId={selectedMemoryId}
        memoriesScrollRef={memoriesScrollRef}
        reducedMotion={reducedMotion}
      />

      {/* 3D Holographic Celestial Astrolabe Instrument directly beneath the heart tip */}
      <CelestialAstrolabe
        cardScale={layout.cardScale}
        offsetY={layout.offsetY}
        isMobile={isMobile}
        selectedMemoryId={selectedMemoryId}
        memoriesScrollRef={memoriesScrollRef}
        reducedMotion={reducedMotion}
      />

      {/* Soft pink-violet atmospheric glow backing the Cosmic Heart silhouette */}
      {heartGlowTexture ? (
        <mesh position={[0, layout.offsetY + (isMobile ? 0.5 : 0.48), -3.2]}>
          <planeGeometry args={[layout.cardScale * 6.4, layout.cardScale * 6.4]} />
          <meshBasicMaterial
            ref={heartGlowMatRef}
            map={heartGlowTexture}
            transparent
            opacity={0.14}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ) : null}

      {/* Delicate outer celestial pinpoint sparkles reacting gently near selected memories */}
      {starflareTex
        ? OUTER_DECOR_STARS.map((pos, idx) => (
            <sprite
              key={`outer-star-${idx}`}
              ref={(el) => {
                outerStarRefs.current[idx] = el
              }}
              position={pos}
              scale={[0.098, 0.098, 1]}
            >
              <spriteMaterial
                map={starflareTex}
                color={idx % 2 === 0 ? '#E8ECFF' : '#D5BDFF'}
                transparent
                opacity={0.5}
                depthWrite={false}
                toneMapped={false}
                blending={THREE.AdditiveBlending}
              />
            </sprite>
          ))
        : null}

      {/* Unified subtle animated constellation filaments uniting cards, stars, crystals, and Rose */}
      <lineSegments
        ref={constellationLineSegsRef}
        geometry={constellationLineGeo}
        raycast={() => null}
        frustumCulled={false}
      >
        <shaderMaterial
          ref={constellationLineMatRef}
          uniforms={constellationUniforms}
          vertexShader={CONSTELLATION_LINE_VERTEX}
          fragmentShader={CONSTELLATION_LINE_FRAGMENT}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* Optional secret-message stars */}
      {DISCOVERY_STARS.map((star) => (
        <DiscoveryStarNode
          key={star.id}
          star={star}
          isActive={activeDiscoveryId === star.id}
          isDiscovered={Boolean(discoveredStarIds?.includes(star.id))}
          isNearSelection={nearDiscoveryStarIds.has(star.id)}
          reducedMotion={reducedMotion}
          starflareTex={starflareTex}
          onSelect={onSelectDiscovery}
        />
      ))}

      {/* Sculpted interactive 3D Rose & translucent Celestial Crystals on outer perimeter */}
      <CosmicRose3D
        layout={layout}
        isMobile={isMobile}
        isActive={activeDiscoveryId === 'cosmic-rose'}
        hasSelection={hasSelection}
        memoriesScrollRef={memoriesScrollRef}
        reducedMotion={reducedMotion}
        onSelect={onSelectDiscovery}
      />

      <CelestialCrystals
        isMobile={isMobile}
        activeDiscoveryId={activeDiscoveryId}
        discoveredStarIds={discoveredStarIds}
        hasSelection={hasSelection}
        memoriesScrollRef={memoriesScrollRef}
        reducedMotion={reducedMotion}
        onSelect={onSelectDiscovery}
      />

      {/* Graceful curved starlight trail flowing from Cosmic Heart toward active memory */}
      <SelectionLightTrail
        nodes={nodes}
        layout={layout}
        selectedMemoryId={selectedMemoryId}
        isMobile={isMobile}
        memoriesScrollRef={memoriesScrollRef}
        reducedMotion={reducedMotion}
        starflareTex={starflareTex}
      />

      {/* Pinpoint anchor starflares + flippable 3D photograph cards */}
      {nodes.map(({ memory, index, position, starPos, finalePosition }) => {
        const isSelected = memory.id === selectedMemoryId
        return (
          <group key={memory.id}>
            {starflareTex ? (
              <sprite
                ref={(el) => {
                  starNodeRefs.current[index] = el
                }}
                position={starPos}
                scale={[isSelected ? 0.26 : 0.15, isSelected ? 0.26 : 0.15, 1]}
              >
                <spriteMaterial
                  map={starflareTex}
                  color={isSelected ? '#FF90D9' : '#EAE4FF'}
                  transparent
                  opacity={isSelected ? 0.98 : 0.74}
                  depthWrite={false}
                  toneMapped={false}
                  blending={THREE.AdditiveBlending}
                />
              </sprite>
            ) : null}

            <MemoryCard3D
              memory={memory}
              index={index}
              position={position}
              finalePosition={finalePosition}
              layout={layout}
              isMobile={isMobile}
              rotation={memory.rotation}
              baseScale={layout.cardScale}
              isSelected={isSelected}
              isFlipped={isSelected && selectedFlipped}
              hasSelection={hasSelection}
              memoriesScrollRef={memoriesScrollRef}
              reducedMotion={reducedMotion}
              onSelect={onSelectMemory}
            />
          </group>
        )
      })}
    </group>
  )
}
