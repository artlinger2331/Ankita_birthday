import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createChocolateMaps } from './letterTextures.js'

function createChocolateBarShardGeometry(w, d, seed) {
  const s = new THREE.Shape()
  const hw = w * 0.5
  const hd = d * 0.5
  s.moveTo(-hw, -hd * 0.85)
  s.lineTo(hw * (0.75 + Math.sin(seed) * 0.18), -hd)
  s.lineTo(hw, hd * (0.65 + Math.cos(seed * 1.4) * 0.22))
  s.lineTo(-hw * (0.68 + Math.sin(seed * 2.1) * 0.16), hd)
  s.closePath()

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.038,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  })
  geo.center()
  geo.computeVertexNormals()
  return geo
}

function createCocoaSquarePipGeometry() {
  const s = new THREE.Shape()
  const r = 0.056
  s.moveTo(-r, -r)
  s.lineTo(r, -r)
  s.lineTo(r, r)
  s.lineTo(-r, r)
  s.closePath()
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.008,
    bevelThickness: 0.008,
  })
  geo.center()
  geo.computeVertexNormals()
  return geo
}

function createChocolateDrizzleRibbon(radius, twistOffset, loops) {
  const pts = []
  const segs = 64
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const phi = t * Math.PI * 2 * loops + twistOffset
    const theta = Math.PI * 0.24 + Math.sin(t * Math.PI * 2 + twistOffset) * 0.42
    const r = radius + 0.012 + Math.sin(t * Math.PI * 6) * 0.006
    pts.push(
      new THREE.Vector3(
        r * Math.sin(theta) * Math.cos(phi),
        r * Math.cos(theta),
        r * Math.sin(theta) * Math.sin(phi),
      ),
    )
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false), 72, 0.024, 8, false)
}

const CHOC_SPARK_VERTEX = `
  attribute float aPhase;
  attribute float aRad;
  uniform float uTime;
  uniform float uBurst;
  varying float vAlpha;
  void main() {
    float ang = aPhase * 6.2831853 + uTime * (0.55 + uBurst * 2.4);
    float r = aRad * (1.0 + uBurst * 0.45 * sin(aPhase * 9.0 + uTime * 3.0));
    vec3 p = vec3(
      cos(ang) * r,
      position.y + sin(uTime * 1.8 + aPhase * 5.0) * (0.06 + uBurst * 0.16),
      sin(ang) * r * 0.82
    );
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vAlpha = (0.14 + uBurst * 0.78) * (0.65 + 0.35 * sin(uTime * 3.2 + aPhase * 6.0));
    gl_PointSize = clamp((18.0 + uBurst * 16.0) / max(1.2, -mvPos.z), 1.5, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

const CHOC_SPARK_FRAGMENT = `
  uniform sampler2D uTex;
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(uColor, t.a * vAlpha);
  }
`

const CHOC_SHARDS = [
  { r: 0.68, y: 0.18, speed: 0.82, tilt: 0.42, phase: 0.3, w: 0.16, d: 0.13 },
  { r: 0.74, y: -0.14, speed: -0.74, tilt: -0.48, phase: 1.4, w: 0.14, d: 0.12 },
  { r: 0.64, y: 0.06, speed: 0.92, tilt: 0.24, phase: 2.5, w: 0.13, d: 0.11 },
  { r: 0.78, y: -0.22, speed: 0.64, tilt: -0.32, phase: 3.6, w: 0.17, d: 0.13 },
  { r: 0.7, y: 0.24, speed: -0.86, tilt: 0.54, phase: 4.7, w: 0.13, d: 0.12 },
  { r: 0.66, y: -0.02, speed: 0.78, tilt: -0.2, phase: 5.7, w: 0.15, d: 0.11 },
]

/**
 * Sculpted 3D Chocolate Planet with embossed cocoa squares, glossy ganache
 * drizzle, 6 orbiting broken chocolate bar shards, dynamic celebratory showcase
 * spin-lift impulse, expanding shard orbit arcs, and swirling cocoa sparkles.
 */
export default function ChocolatePlanet3D({
  visible,
  animStateRef,
  position,
  scale = 1,
  isActive,
  sparkleTex,
  reducedMotion,
  onActivate,
}) {
  const [hovered, setHovered] = useState(false)
  const rootRef = useRef(null)
  const spinGroupRef = useRef(null)
  const shardRefs = useRef([])
  const sparkMatRef = useRef(null)

  const activeMixRef = useRef(0)
  const impulseTRef = useRef(0)
  const wasInteractingRef = useRef(false)
  const shardSpinRef = useRef(0)

  const maps = useMemo(() => createChocolateMaps(256), [])

  const { coreGeo, drizzleAGeo, drizzleBGeo, pipGeo, shardGeos, sparkGeo, pips } = useMemo(() => {
    const r = 0.42
    const cGeo = new THREE.IcosahedronGeometry(r, 4)
    const pos = cGeo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const len = Math.hypot(x, y, z) || 1
      const nx = x / len
      const ny = y / len
      const nz = z / len
      const truffleWave =
        Math.sin(nx * 6.0 + ny * 4.2) * 0.02 +
        Math.cos(nz * 5.4 - nx * 4.0) * 0.016
      const nextR = r * (1 + truffleWave)
      pos.setXYZ(i, nx * nextR, ny * nextR * 0.96, nz * nextR)
    }
    cGeo.computeVertexNormals()

    const dA = createChocolateDrizzleRibbon(r, 0.2, 1.35)
    const dB = createChocolateDrizzleRibbon(r, 2.35, 1.1)
    const pGeo = createCocoaSquarePipGeometry()
    const sGeos = CHOC_SHARDS.map((s, i) => createChocolateBarShardGeometry(s.w, s.d, i * 1.7 + 0.8))

    const spCount = 30
    const spPos = new Float32Array(spCount * 3)
    const spPhase = new Float32Array(spCount)
    const spRad = new Float32Array(spCount)
    for (let i = 0; i < spCount; i++) {
      const a = (i / spCount) * Math.PI * 2
      const rad = 0.54 + (i % 5) * 0.095
      spPos[i * 3] = Math.cos(a) * rad
      spPos[i * 3 + 1] = ((i % 7) - 3) * 0.1
      spPos[i * 3 + 2] = Math.sin(a) * rad
      spPhase[i] = i / spCount
      spRad[i] = rad
    }
    const spGeo = new THREE.BufferGeometry()
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3))
    spGeo.setAttribute('aPhase', new THREE.BufferAttribute(spPhase, 1))
    spGeo.setAttribute('aRad', new THREE.BufferAttribute(spRad, 1))

    const pipArr = Array.from({ length: 10 }, (_, idx) => {
      const a = (idx / 10) * Math.PI * 2
      return {
        pos: [Math.cos(a) * 0.415, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.415],
        rotY: -a + Math.PI * 0.5,
      }
    })

    return {
      coreGeo: cGeo,
      drizzleAGeo: dA,
      drizzleBGeo: dB,
      pipGeo: pGeo,
      shardGeos: sGeos,
      sparkGeo: spGeo,
      pips: pipArr,
    }
  }, [])

  const coreMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: maps.albedoMap,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: maps.roughnessMap,
        roughness: 1.0,
        metalness: 0.03,
        clearcoat: 0.36,
        clearcoatRoughness: 0.34,
        emissive: '#291008',
        emissiveIntensity: 0.1,
        envMapIntensity: 1.1,
      }),
    [maps],
  )

  const temperedMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#4c2214',
        roughness: 0.16,
        metalness: 0.08,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08,
        emissive: '#2e1108',
        emissiveIntensity: 0.09,
        envMapIntensity: 1.45,
      }),
    [],
  )

  const shardMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#3a180d',
        roughness: 0.22,
        metalness: 0.06,
        clearcoat: 0.78,
        clearcoatRoughness: 0.14,
        emissive: '#260e07',
        emissiveIntensity: 0.08,
        envMapIntensity: 1.35,
      }),
    [],
  )

  const sparkUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uTex: { value: sparkleTex },
      uColor: { value: new THREE.Color('#ffd09e') },
    }),
    [sparkleTex],
  )

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto'
      coreGeo.dispose()
      drizzleAGeo.dispose()
      drizzleBGeo.dispose()
      pipGeo.dispose()
      shardGeos.forEach((g) => g.dispose())
      sparkGeo.dispose()
      coreMat.dispose()
      temperedMat.dispose()
      shardMat.dispose()
      if (maps.albedoMap) maps.albedoMap.dispose()
      if (maps.normalMap) maps.normalMap.dispose()
      if (maps.roughnessMap) maps.roughnessMap.dispose()
    }
  }, [coreGeo, drizzleAGeo, drizzleBGeo, pipGeo, shardGeos, sparkGeo, coreMat, temperedMat, shardMat, maps])

  useFrame((state, delta) => {
    if (!rootRef.current) return
    const warming = Boolean(animStateRef?.current?.warmingUp)
    const shouldShow = Boolean(visible)
    rootRef.current.visible = warming || shouldShow
    if (warming && !shouldShow) {
      rootRef.current.position.set(0, 0, -2)
      rootRef.current.scale.setScalar(0.0001)
      return
    }
    if (!shouldShow) return
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const interacting = hovered || isActive

    if (interacting && !wasInteractingRef.current) {
      impulseTRef.current = 0.001
    }
    wasInteractingRef.current = interacting

    if (impulseTRef.current > 0) {
      impulseTRef.current += safeDelta * 0.65
      if (impulseTRef.current >= 1) impulseTRef.current = 0
    }
    const impulseWave = impulseTRef.current > 0 ? Math.sin(impulseTRef.current * Math.PI) : 0

    activeMixRef.current = THREE.MathUtils.damp(
      activeMixRef.current,
      interacting ? 1 : 0,
      5.5,
      safeDelta,
    )
    const am = activeMixRef.current
    const energy = Math.max(am, impulseWave)

    const floatY = reducedMotion ? 0 : Math.sin(t * 1.15 + 0.6) * 0.055 + impulseWave * 0.14
    rootRef.current.position.set(position[0], position[1] + floatY, position[2])
    rootRef.current.scale.setScalar(scale * (1 + am * 0.08 + impulseWave * 0.12))

    if (spinGroupRef.current && !reducedMotion) {
      // Smooth continuous spin accelerating gracefully during interaction/tap impulse
      spinGroupRef.current.rotation.y += safeDelta * (0.34 + am * 1.2 + impulseWave * 2.8)
      spinGroupRef.current.rotation.x = THREE.MathUtils.damp(
        spinGroupRef.current.rotation.x,
        0.24 + energy * 0.22,
        5,
        safeDelta,
      )
      spinGroupRef.current.rotation.z = THREE.MathUtils.damp(
        spinGroupRef.current.rotation.z,
        -0.14 + Math.sin(t * 0.9) * 0.04,
        5,
        safeDelta,
      )
    }

    if (!reducedMotion) {
      shardSpinRef.current += safeDelta * (0.38 + am * 1.35 + impulseWave * 3.1)
    }
    for (let i = 0; i < CHOC_SHARDS.length; i++) {
      const mesh = shardRefs.current[i]
      if (!mesh) continue
      const c = CHOC_SHARDS[i]
      const ang = c.phase + shardSpinRef.current * Math.sign(c.speed) * (0.85 + (i % 3) * 0.15)
      const rad = c.r * (1 + am * 0.18 + impulseWave * 0.34)
      mesh.position.set(
        Math.cos(ang) * rad,
        c.y * (1 + energy * 0.3) + Math.sin(ang + c.phase) * 0.11 * (0.55 + energy),
        Math.sin(ang) * rad * 0.82,
      )
      if (!reducedMotion) {
        mesh.rotation.x += safeDelta * (0.45 + energy * 1.8) * Math.sign(c.speed)
        mesh.rotation.y += safeDelta * (0.55 + energy * 1.6)
      }
    }

    if (sparkMatRef.current) {
      sparkMatRef.current.uniforms.uTime.value = reducedMotion ? 0 : t
      sparkMatRef.current.uniforms.uBurst.value = reducedMotion ? 0 : energy
    }
  })

  return (
    <group ref={rootRef} position={position} scale={scale} visible={Boolean(visible)}>
      <mesh
        onClick={(e) => {
          e.stopPropagation()
          impulseTRef.current = 0.001
          onActivate?.('chocolate')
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
        <sphereGeometry args={[0.88, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      <group ref={spinGroupRef} rotation={[0.24, 0.4, -0.14]}>
        <mesh geometry={coreGeo} material={coreMat} castShadow receiveShadow />
        <mesh geometry={drizzleAGeo} material={temperedMat} castShadow />
        <mesh geometry={drizzleBGeo} material={temperedMat} castShadow />
        {pips.map((p, idx) => (
          <mesh
            key={`choc-pip-${idx}`}
            geometry={pipGeo}
            material={temperedMat}
            position={p.pos}
            rotation={[0, p.rotY, 0]}
            castShadow
          />
        ))}
      </group>

      {CHOC_SHARDS.map((c, idx) => (
        <mesh
          key={`choc-shard-${idx}`}
          ref={(el) => {
            shardRefs.current[idx] = el
          }}
          geometry={shardGeos[idx]}
          material={shardMat}
          castShadow
        />
      ))}

      {sparkleTex ? (
        <points geometry={sparkGeo} raycast={() => null}>
          <shaderMaterial
            ref={sparkMatRef}
            uniforms={sparkUniforms}
            vertexShader={CHOC_SPARK_VERTEX}
            fragmentShader={CHOC_SPARK_FRAGMENT}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      ) : null}
    </group>
  )
}
