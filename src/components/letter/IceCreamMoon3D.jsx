import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createIceCreamMaps, createWaffleWaferMaps } from './letterTextures.js'

function createSwirledIceCreamScoopGeometry() {
  const geo = new THREE.SphereGeometry(0.36, 44, 36)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const angle = Math.atan2(z, x)
    const rHoriz = Math.hypot(x, z)
    const normY = y / 0.36

    let nextY = y
    let radialMult = 1.0

    if (normY < -0.22) {
      const skirtT = THREE.MathUtils.clamp((-normY - 0.22) / 0.78, 0, 1)
      const ruffles =
        Math.sin(angle * 7 + 0.4) * 0.085 +
        Math.cos(angle * 11 - 0.8) * 0.045
      radialMult = 1 + skirtT * (0.28 + ruffles) * (1 - skirtT * 0.36)
      nextY = THREE.MathUtils.lerp(y, -0.1 - ruffles * 0.14, skirtT * 0.54)
    } else {
      const upT = THREE.MathUtils.clamp((normY + 0.22) / 1.22, 0, 1)
      const swirlTwist = angle + upT * Math.PI * 2.8
      const ridge = Math.sin(swirlTwist * 3) * 0.055 * (1 - upT * 0.45)
      radialMult = (1 + ridge) * (1 - Math.pow(upT, 3.2) * 0.32)
      nextY = y + Math.pow(upT, 2.4) * 0.14 + Math.cos(swirlTwist * 3) * 0.015 * (1 - upT)
    }

    const scaleR = rHoriz > 0.0001 ? radialMult : 1.0
    pos.setXYZ(i, x * scaleR, nextY, z * scaleR)
  }
  geo.computeVertexNormals()
  return geo
}

function createWaffleCupGeometry() {
  const pts = [
    new THREE.Vector2(0.01, -0.52),
    new THREE.Vector2(0.11, -0.46),
    new THREE.Vector2(0.24, -0.27),
    new THREE.Vector2(0.325, -0.1),
    new THREE.Vector2(0.345, -0.075),
    new THREE.Vector2(0.305, -0.085),
    new THREE.Vector2(0.22, -0.25),
    new THREE.Vector2(0.01, -0.46),
  ]
  const geo = new THREE.LatheGeometry(pts, 36)
  geo.computeVertexNormals()
  return geo
}

const ICE_SPARK_VERTEX = `
  attribute float aPhase;
  attribute float aRad;
  uniform float uTime;
  uniform float uBurst;
  varying float vAlpha;
  void main() {
    float ang = -aPhase * 6.2831853 + uTime * (0.65 + uBurst * 2.6);
    float r = aRad * (1.0 + uBurst * 0.38 * cos(aPhase * 7.0 - uTime * 2.6));
    vec3 p = vec3(
      cos(ang) * r,
      position.y + cos(uTime * 2.0 + aPhase * 6.0) * (0.06 + uBurst * 0.18),
      sin(ang) * r * 0.85
    );
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vAlpha = (0.16 + uBurst * 0.78) * (0.65 + 0.35 * sin(uTime * 3.5 + aPhase * 8.0));
    gl_PointSize = clamp((16.0 + uBurst * 16.0) / max(1.2, -mvPos.z), 1.5, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

const ICE_SPARK_FRAGMENT = `
  uniform sampler2D uTex;
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(uColor, t.a * vAlpha);
  }
`

/**
 * Sculpted 3D Ice-Cream Moon: swirled soft-serve dome + fluted waffle wafer base
 * with lively showcase pirouette twirl, orbiting crystal halo flare, frosted ripple
 * wave, and swirling crystal sparkles on hover or click/tap.
 */
export default function IceCreamMoon3D({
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
  const tiltGroupRef = useRef(null)
  const scoopMatRef = useRef(null)
  const sparkMatRef = useRef(null)
  const crystalRefs = useRef([])
  const pulseRingRef = useRef(null)
  const pulseMatRef = useRef(null)

  const activeMixRef = useRef(0)
  const impulseTRef = useRef(0)
  const wasInteractingRef = useRef(false)
  const crystalOrbitRef = useRef(0)

  const scoopMaps = useMemo(() => createIceCreamMaps(256), [])
  const waferMaps = useMemo(() => createWaffleWaferMaps(256), [])

  const { scoopGeo, cupGeo, crystalGeo, trailGeo, crystals } = useMemo(() => {
    const sGeo = createSwirledIceCreamScoopGeometry()
    const wGeo = createWaffleCupGeometry()
    const cGeo = new THREE.OctahedronGeometry(0.04, 0)

    const count = 30
    const pos = new Float32Array(count * 3)
    const phases = new Float32Array(count)
    const rads = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const t = i / count
      const ang = t * Math.PI * 2
      const r = 0.5 + (i % 4) * 0.075
      pos[i * 3] = Math.cos(ang) * r
      pos[i * 3 + 1] = -0.02 + Math.sin(ang * 2) * 0.18
      pos[i * 3 + 2] = Math.sin(ang) * r
      phases[i] = t
      rads[i] = r
    }
    const tGeo = new THREE.BufferGeometry()
    tGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    tGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    tGeo.setAttribute('aRad', new THREE.BufferAttribute(rads, 1))

    const crysArr = Array.from({ length: 6 }, (_, idx) => ({
      angle: (idx / 6) * Math.PI * 2,
      rad: 0.5 + (idx % 2) * 0.1,
      y: 0.05 + ((idx % 3) - 1) * 0.15,
      speed: idx % 2 === 0 ? 0.85 : -0.78,
    }))

    return {
      scoopGeo: sGeo,
      cupGeo: wGeo,
      crystalGeo: cGeo,
      trailGeo: tGeo,
      crystals: crysArr,
    }
  }, [])

  const scoopMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: scoopMaps.albedoMap,
        normalMap: scoopMaps.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: scoopMaps.roughnessMap,
        roughness: 0.92,
        metalness: 0.02,
        sheen: 0.55,
        sheenRoughness: 0.45,
        sheenColor: new THREE.Color('#ffe8f6'),
        clearcoat: 0.24,
        clearcoatRoughness: 0.32,
        emissive: '#34203b',
        emissiveIntensity: 0.14,
        envMapIntensity: 0.98,
      }),
    [scoopMaps],
  )

  const waferMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: waferMaps.albedoMap,
        normalMap: waferMaps.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: waferMaps.roughnessMap,
        roughness: 0.95,
        metalness: 0.02,
        emissive: '#2c1708',
        emissiveIntensity: 0.08,
        envMapIntensity: 0.85,
      }),
    [waferMaps],
  )

  const crystalMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#f7ecff',
        emissive: '#d8b4ff',
        emissiveIntensity: 0.34,
        roughness: 0.1,
        metalness: 0.12,
        clearcoat: 0.92,
        transparent: true,
        opacity: 0.88,
      }),
    [],
  )

  const pulseUniforms = useMemo(
    () => ({
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#ffe5f5') },
    }),
    [],
  )

  const sparkUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uTex: { value: sparkleTex },
      uColor: { value: new THREE.Color('#f7ebff') },
    }),
    [sparkleTex],
  )

  useEffect(() => {
    scoopMatRef.current = scoopMat
  }, [scoopMat])

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto'
      scoopGeo.dispose()
      cupGeo.dispose()
      crystalGeo.dispose()
      trailGeo.dispose()
      scoopMat.dispose()
      waferMat.dispose()
      crystalMat.dispose()
      for (const m of [scoopMaps, waferMaps]) {
        if (m.albedoMap) m.albedoMap.dispose()
        if (m.normalMap) m.normalMap.dispose()
        if (m.roughnessMap) m.roughnessMap.dispose()
      }
    }
  }, [scoopGeo, cupGeo, crystalGeo, trailGeo, scoopMat, waferMat, crystalMat, scoopMaps, waferMaps])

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

    const floatY = reducedMotion ? 0 : Math.sin(t * 1.05 + 2.1) * 0.055 + impulseWave * 0.15
    rootRef.current.position.set(position[0], position[1] + floatY, position[2])
    rootRef.current.scale.setScalar(scale * (1 + am * 0.08 + impulseWave * 0.12))

    if (tiltGroupRef.current && !reducedMotion) {
      tiltGroupRef.current.rotation.y -= safeDelta * (0.32 + am * 1.15 + impulseWave * 2.8)
      tiltGroupRef.current.rotation.z = THREE.MathUtils.damp(
        tiltGroupRef.current.rotation.z,
        0.16 - energy * 0.12 + Math.cos(t * 0.85) * 0.035,
        5,
        safeDelta,
      )
      tiltGroupRef.current.rotation.x = THREE.MathUtils.damp(
        tiltGroupRef.current.rotation.x,
        0.18 + energy * 0.08,
        5,
        safeDelta,
      )
    }

    if (scoopMatRef.current) {
      scoopMatRef.current.emissiveIntensity = 0.14 + energy * 0.18
    }

    if (!reducedMotion) {
      crystalOrbitRef.current += safeDelta * (0.42 + am * 1.45 + impulseWave * 3.0)
    }
    for (let i = 0; i < crystals.length; i++) {
      const cMesh = crystalRefs.current[i]
      if (!cMesh) continue
      const c = crystals[i]
      const ang = c.angle + crystalOrbitRef.current * Math.sign(c.speed) * (0.85 + (i % 3) * 0.15)
      const rad = c.rad * (1 + am * 0.16 + impulseWave * 0.34)
      cMesh.position.set(
        Math.cos(ang) * rad,
        c.y * (1 + energy * 0.25) + Math.sin(ang * 2) * 0.075,
        Math.sin(ang) * rad * 0.82,
      )
      if (!reducedMotion) {
        cMesh.rotation.y += safeDelta * (0.9 + energy * 1.8)
        cMesh.rotation.x += safeDelta * (0.6 + energy * 1.1)
      }
      cMesh.scale.setScalar(0.8 + energy * 0.55)
    }

    if (sparkMatRef.current) {
      sparkMatRef.current.uniforms.uTime.value = reducedMotion ? 0 : t
      sparkMatRef.current.uniforms.uBurst.value = reducedMotion ? 0 : energy
    }

    if (pulseRingRef.current && pulseMatRef.current) {
      const pt = impulseTRef.current
      pulseRingRef.current.visible = pt > 0 && !reducedMotion
      if (pt > 0) {
        pulseRingRef.current.scale.setScalar(0.58 + pt * 1.45)
        pulseMatRef.current.uniforms.uOpacity.value = Math.sin(pt * Math.PI) * 0.5
      }
    }
  })

  return (
    <group ref={rootRef} position={position} scale={scale} visible={Boolean(visible)}>
      <mesh
        onClick={(e) => {
          e.stopPropagation()
          impulseTRef.current = 0.001
          onActivate?.('icecream')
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

      <group ref={tiltGroupRef} rotation={[0.18, -0.35, 0.16]}>
        <mesh geometry={scoopGeo} material={scoopMat} castShadow receiveShadow />
        <mesh geometry={cupGeo} material={waferMat} castShadow receiveShadow />
      </group>

      {crystals.map((_, idx) => (
        <mesh
          key={`ice-crystal-${idx}`}
          ref={(el) => {
            crystalRefs.current[idx] = el
          }}
          geometry={crystalGeo}
          material={crystalMat}
        />
      ))}

      <mesh ref={pulseRingRef} rotation={[Math.PI * 0.38, 0.18, 0]} visible={false} raycast={() => null}>
        <planeGeometry args={[1.6, 1.6]} />
        <shaderMaterial
          ref={pulseMatRef}
          uniforms={pulseUniforms}
          vertexShader={`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
          fragmentShader={`uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv; void main(){ float r = length(vUv - 0.5)*2.0; float f = exp(-pow((r-0.78)*24.0,2.0))*(1.0-smoothstep(0.86,1.0,r)); gl_FragColor = vec4(uColor, f * uOpacity); }`}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {sparkleTex ? (
        <points geometry={trailGeo} raycast={() => null}>
          <shaderMaterial
            ref={sparkMatRef}
            uniforms={sparkUniforms}
            vertexShader={ICE_SPARK_VERTEX}
            fragmentShader={ICE_SPARK_FRAGMENT}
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
