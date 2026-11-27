import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import {
  DISCOVERY_STARS,
  MEMORIES,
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
    [-3.45, 1.56, -1.75],
    [-4.85, 1.82, -2.05],
    [-3.72, 0.25, -1.4],
    [-5.35, 0.72, -1.68],
    [-5.08, -0.58, -1.78],
    [-3.52, -0.96, -1.5],
    [-4.68, -1.35, -2.0],
  ]
  const rightSlots = [
    [3.45, 1.56, -1.75],
    [3.52, -0.96, -1.5],
    [3.72, 0.25, -1.4],
    [4.85, 1.82, -2.05],
    [5.35, 0.72, -1.68],
    [5.08, -0.58, -1.78],
    [4.68, -1.35, -2.0],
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
      const { offsetX, finaleLift } = getPlanetScrollOffset(p, isMobile)
      const targetX = PLANET_BASE_POS[0] + (hasSelection ? 0 : offsetX)
      const targetZ = PLANET_BASE_POS[2] + p * 0.45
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

              vec3 shadowPlum = vec3(0.015, 0.012, 0.045);
              vec3 twilightIndigo = vec3(0.072, 0.052, 0.16);
              vec3 litViolet = vec3(0.21, 0.11, 0.38);
              vec3 sunlitRose = vec3(0.46, 0.23, 0.48);
              vec3 rimLavender = vec3(0.56, 0.44, 0.84);

              vec3 surface = mix(shadowPlum, twilightIndigo, smoothstep(0.18, 0.72, cloud));
              vec3 dayAlbedo = mix(litViolet, sunlitRose, smoothstep(0.42, 0.82, swirls) * (0.38 + 0.22 * uScroll));
              surface = mix(surface * 0.82, dayAlbedo, terminator);

              // Subtle limb darkening & restrained sunlit Fresnel rim keeping planet visually secondary
              float ndotv = clamp(dot(n, v), 0.0, 1.0);
              float limb = pow(max(0.08, ndotv), 0.32);
              float fresnel = pow(max(0.001, 1.0 - ndotv), 3.6);
              float rimMask = 0.12 + 0.88 * smoothstep(-0.2, 0.62, sunDot);
              float finaleGlow = smoothstep(0.72, 0.96, uScroll) * 0.14;

              vec3 finalCol = surface * limb + rimLavender * fresnel * rimMask * (0.36 + finaleGlow + uPulse * 0.32);
              finalCol *= mix(1.0, 0.65, uDim) + uPulse * 0.14;

              gl_FragColor = vec4(finalCol, 1.0);
            }
          `}
        />
      </mesh>

      {/* Whisper-thin inner orbital ring + delicate ring starlets */}
      <group rotation={[0.42, 0.15, -0.22]}>
        <group ref={ring1Ref}>
          <Line
            points={ring1}
            color="#B895FF"
            lineWidth={0.75}
            transparent
            opacity={hasSelection ? 0.08 : 0.16}
          />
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

/**
 * Animates fine starlight wisp particles gently drifting from the currently
 * selected or spotlighted memory card toward the inner celestial heart/planet.
 */
function SelectionLightTrail({
  nodes,
  selectedMemoryId,
  isMobile,
  memoriesScrollRef,
  reducedMotion,
  starflareTex,
}) {
  const trailRefs = useRef([])
  const selectedIndex = useMemo(
    () => (selectedMemoryId ? nodes.findIndex((n) => n.memory.id === selectedMemoryId) : -1),
    [nodes, selectedMemoryId],
  )

  useFrame((state) => {
    const p = memoriesScrollRef?.current?.progress ?? 0
    const timeline = getChapterTimelineState(p)
    const hasSel = selectedIndex !== -1
    const spotlightId = !hasSel ? timeline.spotlightId : null
    const spotlightIdx = spotlightId ? nodes.findIndex((n) => n.memory.id === spotlightId) : -1
    const activeIdx = hasSel ? selectedIndex : spotlightIdx
    const tNow = state.clock.elapsedTime

    if (activeIdx !== -1 && !reducedMotion && starflareTex) {
      const node = nodes[activeIdx]
      const layout = nodes.layoutRef || {
        spreadX: 1,
        spreadY: 0.88,
        spreadZ: 1,
        offsetY: -0.18,
        cardScale: 0.92,
        cameraDistance: 11.6,
      }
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
      const selStar = [
        cardPose.x,
        cardPose.y + 0.78 * layout.cardScale * cardPose.chapterBaseScale,
        cardPose.z - 0.14,
      ]
      const { offsetX, finaleLift } = getPlanetScrollOffset(p, isMobile)
      const pTarget = [
        PLANET_BASE_POS[0] + (hasSel ? 0 : offsetX),
        PLANET_BASE_POS[1] + finaleLift,
        PLANET_BASE_POS[2] + p * 0.45,
      ]
      const ctrl = [
        (selStar[0] + pTarget[0]) * 0.5,
        Math.max(selStar[1], pTarget[1]) + 0.9,
        (selStar[2] + pTarget[2]) * 0.5 - 0.35,
      ]

      for (let i = 0; i < PLANET_TRAIL_SLOTS.length; i++) {
        const sprite = trailRefs.current[i]
        if (!sprite) continue
        const frac = (tNow * 0.44 + i / PLANET_TRAIL_SLOTS.length) % 1
        const inv = 1 - frac
        sprite.visible = true
        sprite.position.set(
          inv * inv * selStar[0] + 2 * inv * frac * ctrl[0] + frac * frac * pTarget[0],
          inv * inv * selStar[1] + 2 * inv * frac * ctrl[1] + frac * frac * pTarget[1],
          inv * inv * selStar[2] + 2 * inv * frac * ctrl[2] + frac * frac * pTarget[2],
        )
        const fade = Math.sin(frac * Math.PI)
        sprite.scale.setScalar(0.11 + fade * 0.08)
        if (sprite.material) {
          sprite.material.opacity = fade * (hasSel ? 0.85 : 0.62)
        }
      }
    } else {
      for (let i = 0; i < PLANET_TRAIL_SLOTS.length; i++) {
        if (trailRefs.current[i]) trailRefs.current[i].visible = false
      }
    }
  })

  if (!starflareTex) return null

  return (
    <group>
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
  reducedMotion,
  starflareTex,
  onSelect,
}) {
  const [hovered, setHovered] = useState(false)
  const spriteRef = useRef(null)

  useFrame((state) => {
    if (!spriteRef.current || reducedMotion) return
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 1.9) * 0.12
    const base = isActive || hovered ? 0.28 : isDiscovered ? 0.18 : 0.2
    spriteRef.current.scale.setScalar(base * pulse)
  })

  return (
    <group position={star.position}>
      {/* Invisible pointer hitbox keeping discovery star selection easy without visual circle clutter */}
      <mesh
        visible={false}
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
        <sphereGeometry args={[0.24, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {starflareTex ? (
        <sprite ref={spriteRef} scale={[isActive || hovered ? 0.28 : 0.2, isActive || hovered ? 0.28 : 0.2, 1]}>
          <spriteMaterial
            map={starflareTex}
            color={isActive || hovered ? '#FF8FD8' : isDiscovered ? '#F8D4EE' : '#EAE4FF'}
            transparent
            opacity={isActive || hovered ? 0.98 : 0.78}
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
 * Cosmic Heart Ribbons, architectural 3D Celestial Astrolabe, soft pinpoint starflares,
 * optional secret-message stars, and flippable 3D photograph cards distributed cleanly
 * around the cosmic stage.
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
  const heartGlowMatRef = useRef(null)
  const constellationLineMatRef = useRef(null)
  const constellationLineSegsRef = useRef(null)
  const { size } = useThree()

  const layout = useMemo(() => getConstellationLayout(size), [size])
  const isMobile = size.width < 768
  const hasSelection = Boolean(selectedMemoryId)

  const heartGlowTexture = useMemo(() => createSoftRadialGlowTexture(), [])
  const starflareTex = useMemo(() => createStarflareTexture(), [])

  const constellationLineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const positions = new Float32Array(WING_CONSTELLATION_EDGES.length * 6)
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return geo
  }, [])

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
    const list = MEMORIES.map((memory, idx) => {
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
    list.layoutRef = layout
    return list
  }, [layout, finalePerimeterPoints])

  const liveStarCoordsRef = useRef(MEMORIES.map(() => [0, 0, 0]))

  useFrame((state) => {
    if (!active) return
    const t = state.clock.elapsedTime
    const p = memoriesScrollRef?.current?.progress ?? 0
    const timeline = getChapterTimelineState(p)
    const cameraPose = computeScrollCameraPose(p, layout, isMobile)

    if (constellationGroupRef.current && !reducedMotion) {
      const finaleCalm = 1 - timeline.heartFormationWeight * 0.78
      constellationGroupRef.current.rotation.y =
        (Math.sin(t * 0.09) * 0.018 + (p - 0.5) * 0.036) * finaleCalm
    }

    const spotlightId = !hasSelection ? timeline.spotlightId : null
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
      const sx = cardPose.x
      const sy = cardPose.y + starYOffset
      const sz = cardPose.z - 0.14
      coords[i][0] = sx
      coords[i][1] = sy
      coords[i][2] = sz

      const starSprite = starNodeRefs.current[i]
      if (starSprite) {
        starSprite.position.set(sx, sy, sz)
        const isFocusedStar =
          isCardSelected || (!hasSelection && (spotlightId === n.memory.id || cardPose.featBlend > 0.35))
        const targetStarScale = isFocusedStar ? 0.24 : 0.14 + cardPose.heartBlend * 0.04
        starSprite.scale.setScalar(targetStarScale)
      }
    }

    // Update dynamic constellation wing edges continuously across travel and Heart Formation (zero center crossings)
    const lineGeo = constellationLineSegsRef.current?.geometry
    const posAttr = lineGeo?.attributes?.position
    if (posAttr) {
      const arr = posAttr.array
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
        }
      }
      posAttr.needsUpdate = true
    }

    if (constellationLineMatRef.current) {
      const heartHighlight = timeline.heartFormationWeight * 0.22
      const baseOpacity = timeline.arrivalWeight * 0.1 + (1 - timeline.arrivalWeight) * 0.04
      constellationLineMatRef.current.opacity = hasSelection
        ? 0.03
        : baseOpacity + heartHighlight
    }

    if (heartGlowMatRef.current) {
      const breathe = reducedMotion ? 1 : 0.9 + Math.sin(t * 1.3) * 0.1
      const heroGlow = timeline.arrivalWeight * 0.16
      const heartGlow = timeline.heartFormationWeight * 0.24 + timeline.finaleWeight * 0.2
      heartGlowMatRef.current.opacity = hasSelection
        ? 0.06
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

      {/* Delicate outer celestial pinpoint sparkles (zero circle blobs) */}
      {starflareTex
        ? OUTER_DECOR_STARS.map((pos, idx) => (
            <sprite key={`outer-star-${idx}`} position={pos} scale={[0.095, 0.095, 1]}>
              <spriteMaterial
                map={starflareTex}
                color={idx % 2 === 0 ? '#E8ECFF' : '#D5BDFF'}
                transparent
                opacity={0.48}
                depthWrite={false}
                toneMapped={false}
                blending={THREE.AdditiveBlending}
              />
            </sprite>
          ))
        : null}

      {/* Dynamic constellation lines uniting card star nodes & Heart Formation wings */}
      <lineSegments ref={constellationLineSegsRef} geometry={constellationLineGeo} frustumCulled={false}>
        <lineBasicMaterial
          ref={constellationLineMatRef}
          color="#D2B6FF"
          transparent
          opacity={0.14}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* Restrained peripheral wing arcs linking outer star anchors without crossing center */}
      <Line
        points={[OUTER_DECOR_STARS[5], OUTER_DECOR_STARS[0], OUTER_DECOR_STARS[1]]}
        color="#B895FF"
        transparent
        opacity={hasSelection ? 0.06 : 0.18}
        lineWidth={0.85}
      />
      <Line
        points={[OUTER_DECOR_STARS[2], OUTER_DECOR_STARS[3], OUTER_DECOR_STARS[6]]}
        color="#FF8FD8"
        transparent
        opacity={hasSelection ? 0.06 : 0.18}
        lineWidth={0.85}
      />

      {/* Optional secret-message stars */}
      {DISCOVERY_STARS.map((star) => (
        <DiscoveryStarNode
          key={star.id}
          star={star}
          isActive={activeDiscoveryId === star.id}
          isDiscovered={Boolean(discoveredStarIds?.includes(star.id))}
          reducedMotion={reducedMotion}
          starflareTex={starflareTex}
          onSelect={onSelectDiscovery}
        />
      ))}

      {/* Graceful starlight light trail flowing from active memory to inner planet */}
      <SelectionLightTrail
        nodes={nodes}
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
                scale={[isSelected ? 0.24 : 0.15, isSelected ? 0.24 : 0.15, 1]}
              >
                <spriteMaterial
                  map={starflareTex}
                  color={isSelected ? '#FF90D9' : '#EAE4FF'}
                  transparent
                  opacity={isSelected ? 0.98 : hasSelection ? 0.32 : 0.72}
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
