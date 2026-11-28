import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getChapterTimelineState } from '../utils/memoriesTimeline.js'

/**
 * Generates an intricate 1024x1024 engraved geometric celestial instrument dial
 * with degree graduations, astrolabe eccentricity arcs, radial dividers, and
 * moody interior vignette so central crystal lighting shines with high contrast.
 */
function createAstrolabeDialTexture() {
  if (typeof document === 'undefined') return null
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const c = size / 2
  ctx.clearRect(0, 0, size, size)

  // Deep interior contrast vignette: brighter along calibrated outer bezel, moody toward hub
  const baseGlow = ctx.createRadialGradient(c, c, 12, c, c, size * 0.49)
  baseGlow.addColorStop(0.0, 'rgba(184, 149, 255, 0.16)')
  baseGlow.addColorStop(0.18, 'rgba(18, 22, 58, 0.12)')
  baseGlow.addColorStop(0.55, 'rgba(30, 42, 92, 0.16)')
  baseGlow.addColorStop(0.86, 'rgba(184, 149, 255, 0.26)')
  baseGlow.addColorStop(0.95, 'rgba(255, 184, 232, 0.18)')
  baseGlow.addColorStop(1.0, 'rgba(5, 4, 13, 0)')
  ctx.fillStyle = baseGlow
  ctx.beginPath()
  ctx.arc(c, c, size * 0.49, 0, Math.PI * 2)
  ctx.fill()

  const strokeCircle = (r, color, width, dash = null) => {
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = width
    if (dash) ctx.setLineDash(dash)
    ctx.beginPath()
    ctx.arc(c, c, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Calibration circles with alternating intensities
  strokeCircle(size * 0.468, 'rgba(220, 212, 255, 0.62)', 2.0)
  strokeCircle(size * 0.442, 'rgba(184, 149, 255, 0.28)', 1.2)
  strokeCircle(size * 0.376, 'rgba(255, 184, 232, 0.44)', 1.6)
  strokeCircle(size * 0.322, 'rgba(130, 152, 225, 0.36)', 1.4, [6, 8])
  strokeCircle(size * 0.238, 'rgba(184, 149, 255, 0.32)', 1.3)
  strokeCircle(size * 0.135, 'rgba(255, 184, 232, 0.48)', 1.5)

  // 144 fine degree graduations around outer ring + 12 major celestial axis markers
  for (let i = 0; i < 144; i++) {
    const a = (i / 144) * Math.PI * 2
    const isMajor = i % 12 === 0
    const isMid = i % 4 === 0
    const rOuter = size * 0.466
    const rInner = size * (isMajor ? 0.41 : isMid ? 0.436 : 0.451)

    ctx.strokeStyle = isMajor
      ? 'rgba(244, 234, 255, 0.78)'
      : isMid
        ? 'rgba(184, 149, 255, 0.42)'
        : 'rgba(130, 152, 225, 0.22)'
    ctx.lineWidth = isMajor ? 2.0 : 1.0
    ctx.beginPath()
    ctx.moveTo(c + Math.cos(a) * rInner, c + Math.sin(a) * rInner)
    ctx.lineTo(c + Math.cos(a) * rOuter, c + Math.sin(a) * rOuter)
    ctx.stroke()

    if (isMajor) {
      ctx.strokeStyle = 'rgba(184, 149, 255, 0.14)'
      ctx.lineWidth = 1.0
      ctx.beginPath()
      ctx.moveTo(c + Math.cos(a) * size * 0.14, c + Math.sin(a) * size * 0.14)
      ctx.lineTo(c + Math.cos(a) * size * 0.37, c + Math.sin(a) * size * 0.37)
      ctx.stroke()

      const dx = c + Math.cos(a) * size * 0.392
      const dy = c + Math.sin(a) * size * 0.392
      ctx.fillStyle = i % 36 === 0 ? 'rgba(255, 184, 232, 0.88)' : 'rgba(232, 231, 255, 0.62)'
      ctx.beginPath()
      ctx.moveTo(dx, dy - 4.5)
      ctx.lineTo(dx + 3.5, dy)
      ctx.lineTo(dx, dy + 4.5)
      ctx.lineTo(dx - 3.5, dy)
      ctx.closePath()
      ctx.fill()
    }
  }

  // Nested harmonic octagon + skewed astrolabe rete ellipses
  const drawPoly = (sides, radius, rotOffset, color) => {
    ctx.strokeStyle = color
    ctx.lineWidth = 1.25
    ctx.beginPath()
    for (let i = 0; i <= sides; i++) {
      const a = rotOffset + (i / sides) * Math.PI * 2
      const px = c + Math.cos(a) * radius
      const py = c + Math.sin(a) * radius
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
  }
  drawPoly(6, size * 0.32, Math.PI / 6, 'rgba(184, 149, 255, 0.28)')
  drawPoly(6, size * 0.32, 0, 'rgba(255, 184, 232, 0.22)')

  ctx.strokeStyle = 'rgba(184, 149, 255, 0.26)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.ellipse(c, c - size * 0.045, size * 0.3, size * 0.21, 0.38, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(c, c + size * 0.045, size * 0.3, size * 0.21, -0.38, 0, Math.PI * 2)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

const CRYSTAL_BEAM_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const CRYSTAL_BEAM_FRAGMENT = `
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    float fadeV = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
    float coreH = exp(-pow((vUv.x - 0.5) * 4.0, 2.0));
    vec3 col = mix(vec3(0.72, 0.56, 1.0), vec3(1.0, 0.72, 0.91), vUv.y);
    float alpha = fadeV * coreH * uIntensity * 0.26;
    gl_FragColor = vec4(col * alpha * 1.4, alpha);
  }
`

/**
 * Multi-tiered 3D celestial astrolabe instrument directly beneath the Cosmic Heart's tip.
 * Built with dark obsidian-indigo metallic depth, recessed shadow tiers, selective
 * violet-pink illuminated calibration rings, gimbal arc, engraved dial, and crystal core.
 */
export default function CelestialAstrolabe({
  cardScale = 1,
  offsetY = 0,
  isMobile = false,
  selectedMemoryId,
  memoriesScrollRef,
  reducedMotion,
}) {
  const rootRef = useRef(null)
  const dialGroupRef = useRef(null)
  const midRingRef = useRef(null)
  const gimbalRef = useRef(null)
  const crystalRef = useRef(null)

  const innerCalRimMatRef = useRef(null)
  const gimbalMatRef = useRef(null)
  const dialMatRef = useRef(null)
  const crystalMatRef = useRef(null)
  const beamMatRef = useRef(null)

  const dialTexture = useMemo(() => createAstrolabeDialTexture(), [])
  useEffect(() => () => {
    if (dialTexture) dialTexture.dispose()
  }, [dialTexture])

  const beamUniforms = useMemo(
    () => ({
      uIntensity: { value: 0.75 },
    }),
    [],
  )

  const hasSelection = Boolean(selectedMemoryId)
  const baseScale = cardScale * (isMobile ? 0.62 : 0.88)
  const baseY = offsetY - (isMobile ? 1.38 : 1.54)
  const baseZ = -1.72

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const p = memoriesScrollRef?.current?.progress ?? 0
    const timeline = getChapterTimelineState(p)

    // Hero arrival -> subtle recess during closeup memories -> elevated showcase across Heart Formation & Finale
    const arrivalProm = timeline.arrivalWeight * 0.72
    const heartRise = timeline.heartFormationWeight * 0.48
    const finaleProm = timeline.finaleWeight
    let prominence = Math.max(arrivalProm, 0.22 + heartRise) + finaleProm * 0.46
    if (hasSelection) {
      prominence = 0.16
    }

    if (rootRef.current) {
      // Keep platform anchored stably in 3D world space so camera travel shifts its perspective naturally
      const targetY = baseY + finaleProm * 0.06
      const targetScale = baseScale * (0.94 + finaleProm * 0.08)
      rootRef.current.position.y = THREE.MathUtils.damp(rootRef.current.position.y, targetY, 8.5, safeDelta)
      const nextS = THREE.MathUtils.damp(rootRef.current.scale.x, targetScale, 8.5, safeDelta)
      rootRef.current.scale.setScalar(nextS)
    }

    if (!reducedMotion) {
      const finaleSettle = Math.min(1, Math.max(0, (p - 0.94) / 0.06))
      const spinCalm = 1 - finaleSettle * 0.72
      const scrollRot = p * 0.95
      if (dialGroupRef.current) {
        dialGroupRef.current.rotation.y = t * 0.048 * spinCalm + scrollRot
      }
      if (midRingRef.current) {
        midRingRef.current.rotation.y = -t * 0.072 * spinCalm - scrollRot * 0.7
      }
      if (gimbalRef.current) {
        gimbalRef.current.rotation.z =
          Math.sin(t * 0.32) * 0.06 * spinCalm + (p - 0.5) * 0.08
        gimbalRef.current.rotation.y = t * 0.055 * spinCalm - scrollRot * 0.5
      }
      if (crystalRef.current) {
        crystalRef.current.rotation.y += safeDelta * 0.38 * spinCalm
        crystalRef.current.position.y = 0.24 + Math.sin(t * 1.55) * 0.025 * spinCalm
      }
    }

    if (dialMatRef.current) {
      dialMatRef.current.opacity = THREE.MathUtils.damp(
        dialMatRef.current.opacity,
        prominence * 0.78,
        4.5,
        safeDelta,
      )
    }
    if (innerCalRimMatRef.current) {
      innerCalRimMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        innerCalRimMatRef.current.emissiveIntensity,
        0.18 + prominence * 0.55,
        4.5,
        safeDelta,
      )
    }
    if (gimbalMatRef.current) {
      gimbalMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        gimbalMatRef.current.emissiveIntensity,
        0.24 + prominence * 0.62,
        4.5,
        safeDelta,
      )
    }
    if (crystalMatRef.current) {
      const crystalPulse = reducedMotion ? 1 : 0.92 + Math.sin(t * 2.1) * 0.1
      crystalMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        crystalMatRef.current.emissiveIntensity,
        (0.42 + prominence * 0.68) * crystalPulse,
        4.5,
        safeDelta,
      )
    }
    if (beamMatRef.current) {
      beamMatRef.current.uniforms.uIntensity.value = THREE.MathUtils.damp(
        beamMatRef.current.uniforms.uIntensity.value,
        hasSelection ? 0.15 : prominence,
        4.2,
        safeDelta,
      )
    }
  })

  return (
    <group
      ref={rootRef}
      position={[0, baseY, baseZ]}
      rotation={[0.25, 0, 0]}
      scale={baseScale}
    >
      {/* Stepped under-chassis pedestal shadow skirt for physical 3D instrument silhouette */}
      <mesh position={[0, -0.11, 0]}>
        <cylinderGeometry args={[2.02, 1.38, 0.11, 64]} />
        <meshStandardMaterial
          color="#050612"
          metalness={0.86}
          roughness={0.34}
        />
      </mesh>

      {/* Main dark obsidian-indigo structural plinth ring */}
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <cylinderGeometry args={[2.22, 2.28, 0.08, 72]} />
        <meshStandardMaterial
          color="#080A1C"
          metalness={0.84}
          roughness={0.3}
          emissive="#101533"
          emissiveIntensity={0.14}
        />
      </mesh>

      {/* Recessed deep charcoal-indigo optical dial dish */}
      <mesh position={[0, 0.002, 0]} receiveShadow>
        <cylinderGeometry args={[2.04, 2.04, 0.022, 64]} />
        <meshStandardMaterial
          color="#04050E"
          metalness={0.62}
          roughness={0.5}
        />
      </mesh>

      {/* Outer gunmetal structural frame ring (low emissive so reflections sculpt thickness) */}
      <mesh position={[0, 0.014, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.22, 0.032, 12, 72]} />
        <meshStandardMaterial
          color="#1E2B58"
          metalness={0.88}
          roughness={0.24}
          emissive="#1A2246"
          emissiveIntensity={0.1}
        />
      </mesh>

      {/* 4 Architectural rose-gold-violet cardinal bracket lugs */}
      {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((ang, idx) => (
        <mesh
          key={`plinth-lug-${idx}`}
          position={[Math.cos(ang) * 2.23, 0.015, Math.sin(ang) * 2.23]}
          rotation={[0, -ang, 0]}
        >
          <boxGeometry args={[0.12, 0.055, 0.14]} />
          <meshStandardMaterial
            color="#8e6b86"
            metalness={0.88}
            roughness={0.22}
            emissive="#5c2d56"
            emissiveIntensity={0.1}
          />
        </mesh>
      ))}

      {/* Selectively illuminated primary violet calibration rim */}
      <mesh position={[0, 0.018, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.92, 0.014, 10, 72]} />
        <meshStandardMaterial
          ref={innerCalRimMatRef}
          color="#A682FF"
          metalness={0.5}
          roughness={0.22}
          emissive="#9E79F5"
          emissiveIntensity={0.52}
        />
      </mesh>

      {/* Recessed dark slate mid ring creating tonal separation */}
      <mesh position={[0, 0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.28, 0.022, 10, 64]} />
        <meshStandardMaterial
          color="#131936"
          metalness={0.82}
          roughness={0.32}
        />
      </mesh>

      {/* Rotating procedural engraved geometric star-map dial */}
      <group ref={dialGroupRef}>
        {dialTexture ? (
          <mesh position={[0, 0.019, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[4.12, 4.12]} />
            <meshBasicMaterial
              ref={dialMatRef}
              map={dialTexture}
              transparent
              opacity={0.68}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ) : null}
      </group>

      {/* Counter-rotating orbital azimuth track with multi-tone satellite nodes */}
      <group ref={midRingRef} position={[0, 0.032, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.02, 0.01, 8, 64]} />
          <meshStandardMaterial
            color="#3E2A6E"
            metalness={0.78}
            roughness={0.26}
            emissive="#873D83"
            emissiveIntensity={0.32}
          />
        </mesh>
        {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, idx) => (
          <mesh
            key={`astrolabe-sat-${idx}`}
            position={[Math.cos(ang) * 1.02, 0.012, Math.sin(ang) * 1.02]}
          >
            <sphereGeometry args={[idx === 0 ? 0.034 : 0.024, 12, 12]} />
            <meshStandardMaterial
              color={idx === 0 ? '#FFE6F6' : '#C8B4FF'}
              emissive={idx === 0 ? '#FF8FD8' : '#8A6BE8'}
              emissiveIntensity={0.65}
              metalness={0.4}
              roughness={0.2}
            />
          </mesh>
        ))}
      </group>

      {/* Gently tilted rose-lavender astrological gimbal ring for crisp 3D depth */}
      <group ref={gimbalRef} position={[0, 0.055, 0]} rotation={[0.075, 0.22, -0.055]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.56, 0.011, 8, 72]} />
          <meshStandardMaterial
            ref={gimbalMatRef}
            color="#E8A4DC"
            metalness={0.55}
            roughness={0.24}
            emissive="#C85BAE"
            emissiveIntensity={0.58}
          />
        </mesh>
        {[0, Math.PI].map((ang, idx) => (
          <mesh
            key={`gimbal-pivot-${idx}`}
            position={[Math.cos(ang) * 1.56, 0, Math.sin(ang) * 1.56]}
          >
            <octahedronGeometry args={[0.038, 0]} />
            <meshStandardMaterial
              color="#F4EDFF"
              emissive="#FFB8E8"
              emissiveIntensity={0.7}
              metalness={0.45}
              roughness={0.18}
            />
          </mesh>
        ))}
      </group>

      {/* Central bronze/indigo optical socket pedestal cradling the crystal */}
      <mesh position={[0, 0.036, 0]}>
        <cylinderGeometry args={[0.24, 0.34, 0.05, 32]} />
        <meshStandardMaterial
          color="#171D3E"
          metalness={0.86}
          roughness={0.26}
          emissive="#49306F"
          emissiveIntensity={0.18}
        />
      </mesh>

      {/* Faceted elongated bipyramidal crystal core */}
      <group ref={crystalRef} position={[0, 0.24, 0]}>
        <mesh position={[0, 0.07, 0]}>
          <coneGeometry args={[0.105, 0.22, 6]} />
          <meshStandardMaterial
            ref={crystalMatRef}
            color="#F5EEFF"
            emissive="#E88BD2"
            emissiveIntensity={0.78}
            metalness={0.28}
            roughness={0.14}
            transparent
            opacity={0.94}
          />
        </mesh>
        <mesh position={[0, -0.09, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.105, 0.14, 6]} />
          <meshStandardMaterial
            color="#C9B4FF"
            emissive="#9B5DE5"
            emissiveIntensity={0.62}
            metalness={0.32}
            roughness={0.16}
            transparent
            opacity={0.92}
          />
        </mesh>
      </group>

      {/* Restrained vertical energy filament uniting the crystal apex and Cosmic Heart tip */}
      <mesh position={[0, 0.44, 0]}>
        <planeGeometry args={[0.28, 0.62]} />
        <shaderMaterial
          ref={beamMatRef}
          uniforms={beamUniforms}
          vertexShader={CRYSTAL_BEAM_VERTEX}
          fragmentShader={CRYSTAL_BEAM_FRAGMENT}
          transparent
          depthWrite={false}
          toneMapped={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  )
}
