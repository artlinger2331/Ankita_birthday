import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js'
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js'
import birthdaySerifFontData from '../assets/fonts/birthdaySerifBold.typeface.json'

const ORBIT_SPARK_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aRadius;
  attribute float aTilt;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uReveal;
  uniform float uPixelRatio;
  uniform float uReducedMotion;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float motion = 1.0 - uReducedMotion;
    float angle = aPhase + uTime * aSpeed * 0.65 * motion;
    float burstExpand = mix(0.35, 1.0, uReveal);
    float rx = (2.25 + aRadius * 0.95) * burstExpand;
    float ry = (0.68 + aRadius * 0.32) * burstExpand;

    vec3 pos = vec3(
      cos(angle) * rx,
      sin(angle) * ry + sin(angle * 2.0 + uTime * motion) * 0.08 * aTilt + 0.08,
      sin(angle) * 0.36 * aTilt
    );

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float twinkle = 0.55 + 0.45 * sin(uTime * (2.6 + aSpeed * 1.4) * motion + aPhase * 3.0);
    vColor = aColor;
    vAlpha = twinkle * smoothstep(0.05, 0.55, uReveal);
    gl_PointSize = aSize * uPixelRatio * (0.6 + 0.4 * uReveal) * (130.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`

const ORBIT_SPARK_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float starCore = exp(-d * d * 28.0);
    float flare = exp(-abs(uv.x) * 14.0) * exp(-abs(uv.y) * 5.0)
                + exp(-abs(uv.y) * 14.0) * exp(-abs(uv.x) * 5.0);
    float intensity = clamp(starCore * 0.85 + flare * 0.42 + smoothstep(0.5, 0.0, d) * 0.3, 0.0, 1.0);
    gl_FragColor = vec4(vColor + vec3(0.32) * starCore, intensity * vAlpha);
  }
`

function seeded(index, salt) {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

function springOvershoot(u) {
  const t = THREE.MathUtils.clamp(u, 0, 1)
  if (t <= 0) return 0
  if (t >= 1) return 1
  return 1 - Math.exp(-6.2 * t) * Math.cos(t * Math.PI * 2.35)
}

function createBannerHeartGeometry() {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0.24)
  shape.bezierCurveTo(0.14, 0.58, 0.58, 0.6, 0.6, 0.18)
  shape.bezierCurveTo(0.61, -0.14, 0.27, -0.42, 0, -0.62)
  shape.bezierCurveTo(-0.27, -0.42, -0.61, -0.14, -0.6, 0.18)
  shape.bezierCurveTo(-0.58, 0.6, -0.14, 0.58, 0, 0.24)

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.075,
    bevelSize: 0.055,
    bevelSegments: 8,
    curveSegments: 28,
  })
  geo.center()
  geo.computeVertexNormals()
  return geo
}

function createMiniBalloonGeometry() {
  const geo = new THREE.SphereGeometry(0.145, 20, 16)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const ny = THREE.MathUtils.clamp((y + 0.145) / 0.29, 0, 1)
    const taper = 0.6 + 0.5 * Math.sin(ny * Math.PI * 0.88)
    pos.setXYZ(i, x * taper, y * 1.24, z * taper)
  }
  geo.computeVertexNormals()
  return geo
}

function createMiniStringGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.18, 0),
    new THREE.Vector3(0.025, -0.34, 0.02),
    new THREE.Vector3(-0.025, -0.5, -0.02),
    new THREE.Vector3(0.015, -0.66, 0.01),
  ])
  return new THREE.TubeGeometry(curve, 14, 0.005, 5, false)
}

function createBannerGlowTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size / 2
    const grad = ctx.createRadialGradient(c, c, 8, c, c, c)
    grad.addColorStop(0, 'rgba(255, 198, 238, 0.62)')
    grad.addColorStop(0.32, 'rgba(255, 130, 212, 0.34)')
    grad.addColorStop(0.65, 'rgba(255, 214, 146, 0.12)')
    grad.addColorStop(1, 'rgba(20, 10, 42, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const HEART_DECORS = [
  // Prominent flanking hearts on both sides of "PORI"
  { pos: [-1.42, -0.22, 0.05], scale: 0.36, color: '#ff5eb8', rotZ: 0.16, phase: 0.3, delay: 0.18 },
  { pos: [1.42, -0.22, 0.05], scale: 0.36, color: '#ffd07a', rotZ: -0.16, phase: 1.4, delay: 0.22 },
  // Arching floating mini-hearts crowning "HAPPY BIRTHDAY"
  { pos: [-1.86, 0.62, -0.04], scale: 0.19, color: '#d4a6ff', rotZ: 0.24, phase: 2.1, delay: 0.28 },
  { pos: [-0.74, 0.7, -0.02], scale: 0.16, color: '#ff8ad6', rotZ: 0.1, phase: 3.0, delay: 0.33 },
  { pos: [0.74, 0.7, -0.02], scale: 0.16, color: '#ffe09c', rotZ: -0.1, phase: 3.9, delay: 0.36 },
  { pos: [1.86, 0.62, -0.04], scale: 0.19, color: '#ff70c8', rotZ: -0.24, phase: 4.8, delay: 0.3 },
]

const BANNER_BALLOONS = [
  // Left miniature celebration bouquet framing the text
  { pos: [-2.46, 0.42, -0.08], scale: 1.24, color: '#ff70c8', rotZ: 0.14, phase: 0.5, delay: 0.24 },
  { pos: [-2.74, 0.06, -0.16], scale: 1.05, color: '#ffd485', rotZ: 0.22, phase: 1.6, delay: 0.32 },
  { pos: [-2.34, -0.02, -0.22], scale: 0.95, color: '#c89eff', rotZ: 0.08, phase: 2.7, delay: 0.38 },
  // Right miniature celebration bouquet framing the text
  { pos: [2.46, 0.42, -0.08], scale: 1.24, color: '#ffd485', rotZ: -0.14, phase: 1.1, delay: 0.26 },
  { pos: [2.74, 0.06, -0.16], scale: 1.05, color: '#ff78cf', rotZ: -0.22, phase: 2.2, delay: 0.34 },
  { pos: [2.34, -0.02, -0.22], scale: 0.95, color: '#ffe6f6', rotZ: -0.08, phase: 3.3, delay: 0.4 },
]

/**
 * Extruded 3D "HAPPY BIRTHDAY PORI" title centerpiece revealed when the user clicks
 * "Make a Wish", decorated with beveled 3D hearts, miniature balloon clusters,
 * animated shimmer light, and an orbiting enchanted fairy-dust halo.
 */
export default function WishBirthdayText3D({
  visible,
  cakePosition,
  cakeScale,
  isMobile,
  reducedMotion,
}) {
  const { viewport, gl } = useThree()

  const rootGroupRef = useRef(null)
  const line1GroupRef = useRef(null)
  const line2GroupRef = useRef(null)
  const heartRefs = useRef([])
  const balloonRefs = useRef([])
  const line1MatRef = useRef(null)
  const line2MatRef = useRef(null)
  const glowMatRef = useRef(null)
  const sparkMatRef = useRef(null)

  const shimmerUniformRef = useRef({ uShimmerTime: { value: 0 } })
  const revealRef = useRef(visible ? 1 : 0)
  const animElapsedRef = useRef(0)

  const sparkUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
      uReducedMotion: { value: reducedMotion ? 1 : 0 },
    }),
    [gl, reducedMotion],
  )

  // Build crisp beveled 3D geometries from the local bundled serif font subset
  const { topTextGeo, nameTextGeo, heartGeo, miniBalloonGeo, miniStringGeo, glowTex, orbitSparkGeo } =
    useMemo(() => {
      const font = new FontLoader().parse(birthdaySerifFontData)

      const topGeo = new TextGeometry('HAPPY BIRTHDAY', {
        font,
        size: 0.31,
        depth: 0.085,
        curveSegments: 8,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.015,
        bevelOffset: 0,
        bevelSegments: 4,
      })
      topGeo.center()
      topGeo.computeVertexNormals()

      const poriGeo = new TextGeometry('PORI', {
        font,
        size: 0.48,
        depth: 0.125,
        curveSegments: 10,
        bevelEnabled: true,
        bevelThickness: 0.026,
        bevelSize: 0.018,
        bevelOffset: 0,
        bevelSegments: 4,
      })
      poriGeo.center()
      poriGeo.computeVertexNormals()

      const sparkCount = isMobile ? 54 : 96
      const positions = new Float32Array(sparkCount * 3)
      const colors = new Float32Array(sparkCount * 3)
      const sizes = new Float32Array(sparkCount)
      const phases = new Float32Array(sparkCount)
      const speeds = new Float32Array(sparkCount)
      const radii = new Float32Array(sparkCount)
      const tilts = new Float32Array(sparkCount)
      const palette = ['#ffe6a3', '#ff8cd8', '#e5c6ff', '#ffffff'].map((h) => new THREE.Color(h))

      for (let i = 0; i < sparkCount; i++) {
        positions[i * 3] = 0
        positions[i * 3 + 1] = 0
        positions[i * 3 + 2] = 0
        const c = palette[i % palette.length]
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
        sizes[i] = 0.2 + seeded(i, 41) * 0.36
        phases[i] = seeded(i, 42) * Math.PI * 2
        speeds[i] = 0.55 + seeded(i, 43) * 0.85
        radii[i] = seeded(i, 44)
        tilts[i] = (seeded(i, 45) - 0.5) * 2
      }

      const sGeo = new THREE.BufferGeometry()
      sGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      sGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
      sGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
      sGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
      sGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
      sGeo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1))
      sGeo.setAttribute('aTilt', new THREE.BufferAttribute(tilts, 1))

      return {
        topTextGeo: topGeo,
        nameTextGeo: poriGeo,
        heartGeo: createBannerHeartGeometry(),
        miniBalloonGeo: createMiniBalloonGeometry(),
        miniStringGeo: createMiniStringGeometry(),
        glowTex: createBannerGlowTexture(),
        orbitSparkGeo: sGeo,
      }
    }, [isMobile])

  useEffect(() => {
    return () => {
      topTextGeo.dispose()
      nameTextGeo.dispose()
      heartGeo.dispose()
      miniBalloonGeo.dispose()
      miniStringGeo.dispose()
      glowTex.dispose()
      orbitSparkGeo.dispose()
    }
  }, [topTextGeo, nameTextGeo, heartGeo, miniBalloonGeo, miniStringGeo, glowTex, orbitSparkGeo])

  useEffect(() => {
    if (visible) {
      animElapsedRef.current = 0
    }
  }, [visible])

  // Inject animated champagne-gold light glint wave gliding across the extruded letters
  const attachShimmerCompile = (shader) => {
    shader.uniforms.uShimmerTime = shimmerUniformRef.current.uShimmerTime
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLetterLocalPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLetterLocalPos = position;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uShimmerTime;
        varying vec3 vLetterLocalPos;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float sweepPos = mod(uShimmerTime * 1.45, 5.2) - 2.6;
        float band = exp(-pow((vLetterLocalPos.x - vLetterLocalPos.y * 0.55 - sweepPos) * 2.8, 2.0));
        totalEmissiveRadiance += vec3(1.0, 0.86, 0.58) * band * 0.65;`,
      )
  }

  useFrame((state, delta) => {
    const grp = rootGroupRef.current
    if (!grp) return

    const safeDelta = Math.min(delta, 0.08)
    const t = state.clock.elapsedTime
    shimmerUniformRef.current.uShimmerTime.value = reducedMotion ? 0.8 : t

    if (visible) {
      animElapsedRef.current += safeDelta
      revealRef.current = reducedMotion
        ? THREE.MathUtils.damp(revealRef.current, 1, 10, safeDelta)
        : Math.min(1, revealRef.current + safeDelta / 0.85)
    } else {
      revealRef.current = THREE.MathUtils.damp(revealRef.current, 0, 9, safeDelta)
    }

    const r = revealRef.current
    if (r < 0.01 && !visible) {
      grp.visible = false
      return
    }
    grp.visible = true

    const floatY = reducedMotion ? 0 : Math.sin(t * 1.45) * 0.042
    const gentleYaw = reducedMotion ? 0 : Math.sin(t * 0.72) * 0.055
    const responsiveWidthScale = isMobile
      ? Math.min(0.62, viewport.width * 0.155)
      : Math.min(1.36, viewport.width * 0.13)
    const finalScale = Math.max(0.45, responsiveWidthScale) * (0.45 + 0.55 * r)

    grp.position.set(
      cakePosition[0],
      cakePosition[1] + (isMobile ? 2.04 : 2.3) * cakeScale + floatY - (1 - r) * 0.24,
      cakePosition[2] + 0.06,
    )
    grp.rotation.set(0.1 - (1 - r) * 0.26, gentleYaw, 0)
    grp.scale.setScalar(finalScale)

    // Line 1 & Line 2 elastic staggered entrance
    const elapsed = animElapsedRef.current
    if (line1GroupRef.current) {
      const s1 = reducedMotion ? r : springOvershoot(elapsed / 0.75) * r
      line1GroupRef.current.scale.setScalar(Math.max(0.001, s1))
      line1GroupRef.current.position.y = 0.36 + (1 - s1) * -0.14
    }
    if (line2GroupRef.current) {
      const s2 = reducedMotion ? r : springOvershoot(Math.max(0, elapsed - 0.14) / 0.8) * r
      line2GroupRef.current.scale.setScalar(Math.max(0.001, s2))
      line2GroupRef.current.position.y = -0.22 + (1 - s2) * -0.18
    }

    if (line1MatRef.current) {
      line1MatRef.current.opacity = r
      line1MatRef.current.emissiveIntensity =
        0.44 + (reducedMotion ? 0 : Math.sin(t * 2.2) * 0.08)
    }
    if (line2MatRef.current) {
      line2MatRef.current.opacity = r
      line2MatRef.current.emissiveIntensity =
        0.58 + (reducedMotion ? 0 : Math.sin(t * 2.4 + 0.8) * 0.12)
    }
    if (glowMatRef.current) {
      glowMatRef.current.opacity = r * (0.64 + (reducedMotion ? 0 : Math.sin(t * 1.9) * 0.08))
    }
    if (sparkMatRef.current) {
      sparkMatRef.current.uniforms.uTime.value = t
      sparkMatRef.current.uniforms.uReveal.value = r
      sparkMatRef.current.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0
    }

    // Floating decorative 3D hearts around the lettering
    for (let i = 0; i < HEART_DECORS.length; i++) {
      const hRef = heartRefs.current[i]
      const spec = HEART_DECORS[i]
      if (!hRef || !spec) continue
      const popT = reducedMotion ? r : springOvershoot(Math.max(0, elapsed - spec.delay) / 0.72) * r
      const pulse = reducedMotion ? 1 : 1 + Math.sin(t * 2.8 + spec.phase) * 0.075
      const bob = reducedMotion ? 0 : Math.sin(t * 1.85 + spec.phase) * 0.045
      hRef.position.set(spec.pos[0], spec.pos[1] + bob, spec.pos[2])
      hRef.rotation.set(
        reducedMotion ? 0 : Math.sin(t * 1.2 + spec.phase) * 0.1,
        reducedMotion ? 0 : Math.cos(t * 1.5 + spec.phase) * 0.28,
        spec.rotZ + (reducedMotion ? 0 : Math.sin(t * 1.4 + spec.phase) * 0.06),
      )
      hRef.scale.setScalar(Math.max(0.001, spec.scale * popT * pulse))
    }

    // Flanking mini balloon clusters tied beside the text
    for (let i = 0; i < BANNER_BALLOONS.length; i++) {
      const bRef = balloonRefs.current[i]
      const spec = BANNER_BALLOONS[i]
      if (!bRef || !spec) continue
      const popT = reducedMotion ? r : springOvershoot(Math.max(0, elapsed - spec.delay) / 0.78) * r
      const bob = reducedMotion ? 0 : Math.sin(t * 1.45 + spec.phase) * 0.055
      const sway = reducedMotion ? 0 : Math.sin(t * 1.05 + spec.phase) * 0.075
      bRef.position.set(spec.pos[0], spec.pos[1] + bob, spec.pos[2])
      bRef.rotation.set(0, reducedMotion ? 0 : Math.sin(t * 0.7 + spec.phase) * 0.18, spec.rotZ + sway)
      bRef.scale.setScalar(Math.max(0.001, spec.scale * popT))
    }
  })

  return (
    <group ref={rootGroupRef} visible={false} raycast={() => null}>
      {/* Soft warm halo aura illuminating the area behind HAPPY BIRTHDAY PORI */}
      <mesh position={[0, 0.1, -0.2]} scale={[6.2, 3.1, 1]} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={glowMatRef}
          map={glowTex}
          transparent
          opacity={0}
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Extruded beveled Line 1: HAPPY BIRTHDAY */}
      <group ref={line1GroupRef} position={[0, 0.36, 0]}>
        <mesh geometry={topTextGeo} raycast={() => null}>
          <meshPhysicalMaterial
            ref={line1MatRef}
            color="#fff1e4"
            metalness={0.46}
            roughness={0.2}
            clearcoat={0.78}
            clearcoatRoughness={0.18}
            emissive="#ff9cd6"
            emissiveIntensity={0.34}
            transparent
            onBeforeCompile={attachShimmerCompile}
            customProgramCacheKey={() => 'pori-banner-shimmer-top'}
          />
        </mesh>
      </group>

      {/* Extruded beveled Line 2: PORI */}
      <group ref={line2GroupRef} position={[0, -0.22, 0.05]}>
        <mesh geometry={nameTextGeo} raycast={() => null}>
          <meshPhysicalMaterial
            ref={line2MatRef}
            color="#ff72cb"
            metalness={0.5}
            roughness={0.16}
            clearcoat={0.86}
            clearcoatRoughness={0.14}
            emissive="#ff4ab2"
            emissiveIntensity={0.46}
            transparent
            onBeforeCompile={attachShimmerCompile}
            customProgramCacheKey={() => 'pori-banner-shimmer-name'}
          />
        </mesh>
      </group>

      {/* Sculpted glossy 3D hearts crowning & flanking the text */}
      {HEART_DECORS.map((spec, idx) => (
        <mesh
          key={`banner-heart-${spec.pos.join(',')}`}
          ref={(el) => {
            heartRefs.current[idx] = el
          }}
          geometry={heartGeo}
          position={spec.pos}
          scale={spec.scale}
          raycast={() => null}
        >
          <meshPhysicalMaterial
            color={spec.color}
            roughness={0.18}
            metalness={0.18}
            clearcoat={0.88}
            clearcoatRoughness={0.14}
            emissive={spec.color}
            emissiveIntensity={0.34}
          />
        </mesh>
      ))}

      {/* Miniature festive balloon bouquets framing both ends of HAPPY BIRTHDAY PORI */}
      {BANNER_BALLOONS.map((spec, idx) => (
        <group
          key={`banner-balloon-${spec.pos.join(',')}`}
          ref={(el) => {
            balloonRefs.current[idx] = el
          }}
          position={spec.pos}
          scale={spec.scale}
          raycast={() => null}
        >
          <mesh geometry={miniBalloonGeo} raycast={() => null}>
            <meshPhysicalMaterial
              color={spec.color}
              roughness={0.24}
              metalness={0.1}
              clearcoat={0.68}
              clearcoatRoughness={0.2}
              emissive={spec.color}
              emissiveIntensity={0.2}
            />
          </mesh>
          <mesh position={[0, -0.18, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[0.014, 0.005, 6, 12]} />
            <meshStandardMaterial color="#f8e2be" metalness={0.65} roughness={0.28} />
          </mesh>
          <mesh geometry={miniStringGeo} raycast={() => null}>
            <meshStandardMaterial color="#f2dcfb" metalness={0.45} roughness={0.32} />
          </mesh>
        </group>
      ))}

      {/* Enchanted fairy-dust & starlight halo spiraling around the text */}
      <points geometry={orbitSparkGeo} raycast={() => null} frustumCulled={false}>
        <shaderMaterial
          ref={sparkMatRef}
          uniforms={sparkUniforms}
          vertexShader={ORBIT_SPARK_VERTEX}
          fragmentShader={ORBIT_SPARK_FRAGMENT}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  )
}
