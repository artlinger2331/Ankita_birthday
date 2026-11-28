import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getChapterTimelineState } from '../utils/memoriesTimeline.js'

/**
 * Computes a single smooth point along one half of a symmetrical 3D heart wing
 * (`side = +1` right wing, `side = -1` left wing) where `s` runs from `0` (top cleft)
 * across the rounded upper lobe out through the wide curve down to `1` (tapered tip).
 */
function sampleHeartWingPoint(s, side, scale, offsetY, depthZ, radialScale, waveAmp, swirlTwist) {
  const t = s * Math.PI
  const absSin = Math.abs(Math.sin(t))
  const hx = side * 16.2 * Math.pow(absSin, 2.55) * scale * radialScale
  const hy =
    (13.0 * Math.cos(t) -
      5.0 * Math.cos(2 * t) -
      2.0 * Math.cos(3 * t) -
      1.0 * Math.cos(4 * t)) *
    scale *
    radialScale +
    offsetY

  // Depth swells gently over the rounded upper shoulders and returns cleanly to depthZ at cleft & tip
  const archEnv = Math.sin(t)
  const hz =
    depthZ +
    archEnv * (Math.sin(s * Math.PI * 2.0 + swirlTwist) * waveAmp + side * swirlTwist * 0.08)

  return new THREE.Vector3(hx, hy, hz)
}

function createHeartWingCurve(side, scale, offsetY, depthZ, radialScale, waveAmp, swirlTwist) {
  const count = 48
  const pts = []
  for (let i = 0; i <= count; i++) {
    const s = i / count
    pts.push(sampleHeartWingPoint(s, side, scale, offsetY, depthZ, radialScale, waveAmp, swirlTwist))
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45)
}

/**
 * Generates an airy trailing cosmic flourish ribbon that curves gracefully out from the upper lobe
 * shoulder before fading delicately into the nebula below the outer curve.
 */
function createHeartFlourishCurve(side, scale, offsetY, depthZ) {
  const pts = []
  for (let i = 0; i <= 32; i++) {
    const u = i / 32
    const s = 0.16 + u * 0.72
    const p = sampleHeartWingPoint(s, side, scale, offsetY, depthZ, 1.07 + Math.sin(u * Math.PI) * 0.11, 0.24, side * 0.85)
    p.z += Math.sin(u * Math.PI) * 0.22
    pts.push(p)
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5)
}

function createStarSparkTexture() {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const c = size / 2
  const grad = ctx.createRadialGradient(c, c, 1, c, c, c)
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)')
  grad.addColorStop(0.14, 'rgba(255, 214, 242, 0.88)')
  grad.addColorStop(0.42, 'rgba(184, 149, 255, 0.28)')
  grad.addColorStop(1.0, 'rgba(155, 93, 229, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  // Delicate horizontal + vertical pinpoint star spikes
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const spikeH = ctx.createLinearGradient(0, c, size, c)
  spikeH.addColorStop(0, 'rgba(255,255,255,0)')
  spikeH.addColorStop(0.5, 'rgba(255,255,255,0.75)')
  spikeH.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = spikeH
  ctx.fillRect(4, c - 1.2, size - 8, 2.4)

  const spikeV = ctx.createLinearGradient(c, 0, c, size)
  spikeV.addColorStop(0, 'rgba(255,255,255,0)')
  spikeV.addColorStop(0.5, 'rgba(255,255,255,0.75)')
  spikeV.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = spikeV
  ctx.fillRect(c - 1.2, 4, 2.4, size - 8)
  ctx.restore()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const RIBBON_VERTEX_SHADER = `
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    // Organic silk thickness taper: fuller across upper sweeping curves, slender at cleft & tip
    float swell = sin(uv.x * 3.14159265) * 0.32 + sin(uv.x * 9.4247 + uPhase) * 0.14;
    vec3 displaced = position + normal * (swell * 0.0045);
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`

const RIBBON_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uWaves;
  uniform float uSpeed;
  uniform float uPhase;
  uniform float uSoftHalo;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uHighlightColor;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);

    // Taper smoothly at cleft (u=0) and lower tip (u=1) without hard seam joins
    float taper = smoothstep(0.0, 0.13, vUv.x) * smoothstep(1.0, 0.87, vUv.x);

    // Restrained silk light waves travelling peacefully along the curve contours
    float wave1 = pow(max(0.001, 0.5 + 0.5 * sin(vUv.x * 6.28318 * uWaves - uTime * uSpeed + uPhase)), 3.2);
    float wave2 = pow(max(0.001, 0.5 + 0.5 * sin(vUv.x * 6.28318 * (uWaves + 1.0) - uTime * (uSpeed * 0.6) + uPhase * 1.4)), 4.4);

    vec3 baseCol = mix(uColorA, uColorB, smoothstep(0.15, 0.88, vUv.x) * 0.72 + 0.28 * sin(vUv.x * 6.28318 + uPhase));
    vec3 col = mix(baseCol, uHighlightColor, clamp(wave1 * 0.68 + wave2 * 0.38, 0.0, 1.0));

    float radial = uSoftHalo > 0.5
      ? pow(max(0.001, ndotv), 2.35) * 0.26
      : mix(0.22, 0.98, pow(max(0.001, ndotv), 1.15));

    float energy = (0.34 + wave1 * 0.58 + wave2 * 0.34) * radial * taper * uIntensity;
    gl_FragColor = vec4(col * energy, clamp(energy, 0.0, 0.82));
  }
`

const STREAM_VERTEX_SHADER = `
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  varying float vFade;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float shimmer = 0.45 + 0.55 * sin(uTime * 2.1 + aPhase);
    vFade = shimmer * uOpacity;
    gl_PointSize = clamp((1.8 + shimmer * 1.15) * uPixelRatio * (10.5 / max(1.0, -mvPos.z)), 1.2, 3.6);
    gl_Position = projectionMatrix * mvPos;
  }
`

const STREAM_FRAGMENT_SHADER = `
  varying float vFade;
  void main() {
    vec2 centered = (gl_PointCoord - vec2(0.5)) * 2.0;
    float d = length(centered);
    if (d > 1.0) discard;
    float g = exp(-d * d * 6.8);
    vec3 col = mix(vec3(0.84, 0.72, 1.0), vec3(1.0, 0.8, 0.94), g);
    gl_FragColor = vec4(col, g * vFade);
  }
`

// Symmetrical delicate constellation pinpoints along key heart contours
const HEART_STAR_ANCHORS = [
  { s: 0.0, side: 1, radial: 1.0, scale: 0.19 },
  { s: 0.28, side: 1, radial: 1.01, scale: 0.16 },
  { s: 0.28, side: -1, radial: 1.01, scale: 0.16 },
  { s: 0.54, side: 1, radial: 1.04, scale: 0.18 },
  { s: 0.54, side: -1, radial: 1.04, scale: 0.18 },
  { s: 0.78, side: 1, radial: 0.99, scale: 0.15 },
  { s: 0.78, side: -1, radial: 0.99, scale: 0.15 },
  { s: 0.97, side: 1, radial: 1.0, scale: 0.22 },
]

const STREAM_PARTICLE_COUNT = 78

/**
 * Genuine 3D sculptural luminous Cosmic Heart formed from multi-layered silk light
 * ribbons paired across upper lobes, a crisp central indentation, and a tapered lower point,
 * accompanied by soft outer halo trails, flowing shimmer particles, and starlight glints.
 */
export default function CosmicHeartRibbons({
  cardScale = 1,
  offsetY = 0,
  isMobile = false,
  selectedMemoryId,
  memoriesScrollRef,
  reducedMotion,
}) {
  const { gl } = useThree()
  const groupRef = useRef(null)
  const coreMatRefs = useRef([])
  const veilMatRefs = useRef([])
  const streamGeoRef = useRef(null)
  const streamMatRef = useRef(null)
  const starRefs = useRef([])
  const selectionPulseRef = useRef(0)
  const prevSelectionRef = useRef(selectedMemoryId)

  const hasSelection = Boolean(selectedMemoryId)

  useEffect(() => {
    if (selectedMemoryId && selectedMemoryId !== prevSelectionRef.current) {
      selectionPulseRef.current = 1
    }
    prevSelectionRef.current = selectedMemoryId
  }, [selectedMemoryId])
  const ribbonScale = cardScale * (isMobile ? 0.094 : 0.102)
  const centerY = offsetY + (isMobile ? 0.5 : 0.48)
  const baseZ = -1.62
  const dpr = Math.min(gl.getPixelRatio ? gl.getPixelRatio() : 1, 1.5)

  const starSparkTex = useMemo(() => createStarSparkTexture(), [])
  useEffect(() => () => {
    if (starSparkTex) starSparkTex.dispose()
  }, [starSparkTex])

  const { ribbonLayers, allCurves, anchorPoints, streamPhases } = useMemo(() => {
    const radScale = Math.max(0.78, cardScale)
    const specs = [
      // Primary symmetrical translucent silk core curves (Right & Left)
      { side: 1, radial: 1.0, depth: baseZ + 0.04, wave: 0.16, twist: 0.0, coreR: 0.019, veilR: 0.056, palIdx: 0 },
      { side: -1, radial: 1.0, depth: baseZ + 0.04, wave: 0.16, twist: 0.0, coreR: 0.019, veilR: 0.056, palIdx: 0 },
      // Secondary offset pale-lavender undulating trails for 3D parallax
      { side: 1, radial: 1.052, depth: baseZ - 0.16, wave: 0.22, twist: 0.95, coreR: 0.013, veilR: 0.04, palIdx: 1 },
      { side: -1, radial: 1.052, depth: baseZ - 0.16, wave: 0.22, twist: 0.95, coreR: 0.013, veilR: 0.04, palIdx: 1 },
      // Delicate inner silver-pink silk highlights
      { side: 1, radial: 0.945, depth: baseZ + 0.14, wave: 0.12, twist: -0.75, coreR: 0.011, veilR: 0.032, palIdx: 2 },
      { side: -1, radial: 0.945, depth: baseZ + 0.14, wave: 0.12, twist: -0.75, coreR: 0.011, veilR: 0.032, palIdx: 2 },
      // Complementary deeper translucent trailing arcs suspended behind primary outline
      { side: 1, radial: 1.092, depth: baseZ - 0.36, wave: 0.26, twist: 1.55, coreR: 0.009, veilR: 0.028, palIdx: 1 },
      { side: -1, radial: 1.092, depth: baseZ - 0.36, wave: 0.26, twist: 1.55, coreR: 0.009, veilR: 0.028, palIdx: 1 },
    ]

    const layers = specs.map((spec) => {
      const curve = createHeartWingCurve(
        spec.side,
        ribbonScale,
        centerY,
        spec.depth,
        spec.radial,
        spec.wave,
        spec.twist,
      )
      return {
        curve,
        palIdx: spec.palIdx,
        coreGeo: new THREE.TubeGeometry(curve, 96, spec.coreR * radScale, 8, false),
        veilGeo: new THREE.TubeGeometry(curve, 72, spec.veilR * radScale, 8, false),
      }
    })

    // Subtle outer trailing nebula wisps hugging upper outer shoulders
    for (const side of [1, -1]) {
      const flourishCurve = createHeartFlourishCurve(side, ribbonScale, centerY, baseZ - 0.2)
      layers.push({
        curve: flourishCurve,
        palIdx: 1,
        coreGeo: new THREE.TubeGeometry(flourishCurve, 56, 0.01 * radScale, 6, false),
        veilGeo: new THREE.TubeGeometry(flourishCurve, 44, 0.034 * radScale, 6, false),
      })
    }

    const anchors = HEART_STAR_ANCHORS.map((a) => {
      const pt = sampleHeartWingPoint(a.s, a.side, ribbonScale, centerY, baseZ + 0.08, a.radial, 0.14, 0.0)
      return { pos: [pt.x, pt.y, pt.z], scale: a.scale * radScale }
    })

    const phases = new Float32Array(STREAM_PARTICLE_COUNT)
    for (let i = 0; i < STREAM_PARTICLE_COUNT; i++) {
      phases[i] = (i / STREAM_PARTICLE_COUNT) * Math.PI * 2
    }

    return {
      ribbonLayers: layers,
      allCurves: layers.slice(0, 8).map((l) => l.curve),
      anchorPoints: anchors,
      streamPhases: phases,
    }
  }, [cardScale, ribbonScale, centerY, baseZ])

  useEffect(() => {
    return () => {
      for (const layer of ribbonLayers) {
        layer.coreGeo.dispose()
        layer.veilGeo.dispose()
      }
    }
  }, [ribbonLayers])

  // Populate initial flow particle positions along the 6 heart ribbon wings
  useEffect(() => {
    const geo = streamGeoRef.current
    if (!geo || allCurves.length === 0) return
    const pos = new Float32Array(STREAM_PARTICLE_COUNT * 3)
    const tmp = new THREE.Vector3()
    for (let i = 0; i < STREAM_PARTICLE_COUNT; i++) {
      const curve = allCurves[i % allCurves.length]
      const u = (i / STREAM_PARTICLE_COUNT) % 1
      curve.getPointAt(u, tmp)
      pos[i * 3] = tmp.x
      pos[i * 3 + 1] = tmp.y
      pos[i * 3 + 2] = tmp.z
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(streamPhases, 1))
  }, [allCurves, streamPhases])

  const palettes = useMemo(
    () => [
      { a: '#FF9CE0', b: '#C4A2FF', hi: '#FFF6FD' },
      { a: '#A952A8', b: '#9474F4', hi: '#FFBBE8' },
      { a: '#E0C8FF', b: '#FFB4E5', hi: '#FFFFFF' },
    ],
    [],
  )

  const layerMaterials = useMemo(() => {
    return ribbonLayers.map((layer, idx) => {
      const pal = palettes[layer.palIdx]
      const speed = 0.55 + (idx % 3) * 0.16
      const phase = idx * 0.92
      const waves = idx < 2 ? 2.0 : 3.0
      return {
        core: {
          uTime: { value: 0 },
          uIntensity: { value: 0.72 },
          uWaves: { value: waves },
          uSpeed: { value: speed },
          uPhase: { value: phase },
          uSoftHalo: { value: 0.0 },
          uColorA: { value: new THREE.Color(pal.a) },
          uColorB: { value: new THREE.Color(pal.b) },
          uHighlightColor: { value: new THREE.Color(pal.hi) },
        },
        veil: {
          uTime: { value: 0 },
          uIntensity: { value: 0.55 },
          uWaves: { value: waves },
          uSpeed: { value: speed },
          uPhase: { value: phase },
          uSoftHalo: { value: 1.0 },
          uColorA: { value: new THREE.Color(pal.a) },
          uColorB: { value: new THREE.Color(pal.b) },
          uHighlightColor: { value: new THREE.Color(pal.hi) },
        },
      }
    })
  }, [ribbonLayers, palettes])

  const streamUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
      uOpacity: { value: 0.75 },
    }),
    [dpr],
  )

  const tempVecRef = useRef(new THREE.Vector3())

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const p = memoriesScrollRef?.current?.progress ?? 0
    const timeline = getChapterTimelineState(p)
    const t = state.clock.elapsedTime

    if (selectionPulseRef.current > 0.001) {
      selectionPulseRef.current = Math.max(0, selectionPulseRef.current - safeDelta * 0.72)
    } else {
      selectionPulseRef.current = 0
    }
    const selPulse = selectionPulseRef.current

    // Arrival overview -> gently highlighted warm aura on photo selection -> radiant Heart Formation & Finale
    const heroVis = timeline.arrivalWeight * 0.82
    const orbitBase = 0.28 + timeline.heartFormationWeight * 0.38
    const finaleRise = timeline.finaleWeight
    let targetIntensity = Math.max(heroVis, orbitBase) + finaleRise * 0.56
    if (hasSelection) {
      targetIntensity = 0.54 + selPulse * 0.24
    }

    for (let i = 0; i < ribbonLayers.length; i++) {
      const weight = i < 2 ? 1.0 : i < 4 ? 0.74 : i < 6 ? 0.62 : i < 8 ? 0.48 : 0.38
      const cMat = coreMatRefs.current[i]
      if (cMat) {
        if (!reducedMotion) cMat.uniforms.uTime.value = t
        cMat.uniforms.uIntensity.value = THREE.MathUtils.damp(
          cMat.uniforms.uIntensity.value,
          targetIntensity * weight,
          4.2,
          safeDelta,
        )
      }
      const vMat = veilMatRefs.current[i]
      if (vMat) {
        if (!reducedMotion) vMat.uniforms.uTime.value = t
        vMat.uniforms.uIntensity.value = THREE.MathUtils.damp(
          vMat.uniforms.uIntensity.value,
          targetIntensity * weight * 0.92,
          4.2,
          safeDelta,
        )
      }
    }

    if (groupRef.current) {
      const finaleSettle = Math.min(1, Math.max(0, (p - 0.94) / 0.06))
      const targetScale = 0.96 + timeline.heartFormationWeight * 0.11 + finaleRise * 0.08 + (hasSelection ? 0.025 : 0)
      const nextScale = THREE.MathUtils.damp(groupRef.current.scale.x, targetScale, 8, safeDelta)
      groupRef.current.scale.setScalar(nextScale)
      groupRef.current.rotation.y = reducedMotion
        ? 0
        : THREE.MathUtils.damp(
          groupRef.current.rotation.y,
          Math.sin(t * 0.24) * 0.055 * (0.5 + finaleRise * 0.5) * (1 - finaleSettle * 0.68),
          3.5,
          safeDelta,
        )
    }

    // Advance luminous flow sparkles cleanly along the heart curves
    if (streamGeoRef.current && allCurves.length > 0 && !reducedMotion) {
      const posAttr = streamGeoRef.current.attributes.position
      if (posAttr) {
        const arr = posAttr.array
        const tmp = tempVecRef.current
        for (let i = 0; i < STREAM_PARTICLE_COUNT; i++) {
          const curve = allCurves[i % allCurves.length]
          const speed = 0.055 + (i % 4) * 0.015
          const u = ((i / STREAM_PARTICLE_COUNT) + t * speed) % 1
          curve.getPointAt(u, tmp)
          arr[i * 3] = tmp.x
          arr[i * 3 + 1] = tmp.y
          arr[i * 3 + 2] = tmp.z
        }
        posAttr.needsUpdate = true
      }
    }

    if (streamMatRef.current) {
      if (!reducedMotion) streamMatRef.current.uniforms.uTime.value = t
      streamMatRef.current.uniforms.uOpacity.value = THREE.MathUtils.damp(
        streamMatRef.current.uniforms.uOpacity.value,
        hasSelection
          ? 0.46 + selPulse * 0.22
          : THREE.MathUtils.clamp(targetIntensity * 0.72, 0.3, 0.95),
        4.2,
        safeDelta,
      )
    }

    // Gentle asynchronous breathing of crisp pinpoint star nodes along the heart
    for (let i = 0; i < anchorPoints.length; i++) {
      const star = starRefs.current[i]
      if (!star) continue
      const op = hasSelection
        ? 0.62 + selPulse * 0.26
        : THREE.MathUtils.clamp(targetIntensity * 0.85, 0.35, 0.96)
      if (star.material) {
        star.material.opacity = THREE.MathUtils.damp(star.material.opacity, op, 4.5, safeDelta)
      }
      if (!reducedMotion) {
        const pulse = 0.88 + Math.sin(t * 2.1 + i * 1.15) * 0.16
        star.scale.setScalar(anchorPoints[i].scale * pulse * (0.85 + finaleRise * 0.28 + (hasSelection ? 0.12 : 0)))
      }
    }
  })

  return (
    <group ref={groupRef}>
      {ribbonLayers.map((layer, idx) => (
        <group key={`heart-ribbon-${idx}`}>
          {/* Soft translucent outer aurora envelope around ribbon */}
          <mesh geometry={layer.veilGeo} frustumCulled={false}>
            <shaderMaterial
              ref={(el) => {
                veilMatRefs.current[idx] = el
              }}
              uniforms={layerMaterials[idx].veil}
              vertexShader={RIBBON_VERTEX_SHADER}
              fragmentShader={RIBBON_FRAGMENT_SHADER}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Crisp silky inner light ribbon */}
          <mesh geometry={layer.coreGeo} frustumCulled={false}>
            <shaderMaterial
              ref={(el) => {
                coreMatRefs.current[idx] = el
              }}
              uniforms={layerMaterials[idx].core}
              vertexShader={RIBBON_VERTEX_SHADER}
              fragmentShader={RIBBON_FRAGMENT_SHADER}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      ))}

      {/* Fine shimmer particles flowing gracefully along the heart curves */}
      <points frustumCulled={false}>
        <bufferGeometry ref={streamGeoRef} />
        <shaderMaterial
          ref={streamMatRef}
          uniforms={streamUniforms}
          vertexShader={STREAM_VERTEX_SHADER}
          fragmentShader={STREAM_FRAGMENT_SHADER}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Crisp luminous starlight anchor glints along key heart contours */}
      {starSparkTex
        ? anchorPoints.map((pt, idx) => (
          <sprite
            key={`heart-star-${idx}`}
            ref={(el) => {
              starRefs.current[idx] = el
            }}
            position={pt.pos}
            scale={[pt.scale, pt.scale, 1]}
          >
            <spriteMaterial
              map={starSparkTex}
              color={idx % 2 === 0 ? '#FFF0FA' : '#D5BDFF'}
              transparent
              opacity={0.78}
              depthWrite={false}
              toneMapped={false}
              blending={THREE.AdditiveBlending}
            />
          </sprite>
        ))
        : null}
    </group>
  )
}
