import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * Builds a sleek, tapered stainless-steel cake knife blade using ExtrudeGeometry
 * with a bevelled spine and flat cutting edge.
 * Local coordinates: bolster at x = 0, blade tip extends toward -X (length ~1.28).
 */
function createBladeGeometry() {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0.024)
  shape.lineTo(1.14, 0.014)
  shape.quadraticCurveTo(1.26, 0.008, 1.3, -0.05)
  shape.quadraticCurveTo(1.18, -0.132, 0.88, -0.136)
  shape.lineTo(0, -0.122)
  shape.closePath()

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    curveSegments: 16,
  })
  geometry.translate(0, 0, -0.007)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Builds a thin specular highlight strip along the upper bevel of the blade.
 */
function createBladeHighlightGeometry() {
  const shape = new THREE.Shape()
  shape.moveTo(0.06, 0.018)
  shape.lineTo(1.12, 0.009)
  shape.lineTo(1.1, -0.004)
  shape.lineTo(0.06, 0.004)
  shape.closePath()

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: false,
    steps: 1,
  })
  geometry.translate(0, 0, -0.009)
  return geometry
}

/**
 * Builds an ergonomic sculpted handle via LatheGeometry rotated along +X.
 */
function createHandleGeometry() {
  const points = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.048, 0.01),
    new THREE.Vector2(0.06, 0.15),
    new THREE.Vector2(0.052, 0.39),
    new THREE.Vector2(0.064, 0.64),
    new THREE.Vector2(0.045, 0.74),
    new THREE.Vector2(0, 0.76),
  ]
  const geometry = new THREE.LatheGeometry(points, 20)
  geometry.rotateZ(-Math.PI / 2)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Real 3D cake knife controlled directly by pointer raycasting via `knifeStateRef`.
 * Positioned close to the cake surface with the blade angled toward the cake.
 */
export default function CakeKnife({ visible, knifeStateRef }) {
  const knifeGroupRef = useRef(null)

  const bladeGeometry = useMemo(() => createBladeGeometry(), [])
  const highlightGeometry = useMemo(() => createBladeHighlightGeometry(), [])
  const handleGeometry = useMemo(() => createHandleGeometry(), [])

  useEffect(() => {
    return () => {
      bladeGeometry.dispose()
      highlightGeometry.dispose()
      handleGeometry.dispose()
    }
  }, [bladeGeometry, highlightGeometry, handleGeometry])

  useFrame((_, delta) => {
    const group = knifeGroupRef.current
    if (!group) return

    if (!visible) {
      group.visible = false
      return
    }

    const st = knifeStateRef?.current
    if (!st) {
      group.visible = false
      return
    }

    group.visible = true
    const safeDelta = Math.min(delta, 0.05)

    // Smoothly follow the pointer intersection while keeping immediate responsiveness
    const hoverOffset = st.plunging ? -0.08 : 0.14
    const targetX = st.x
    const targetY = st.y + hoverOffset
    const targetZ = st.z

    group.position.x = THREE.MathUtils.damp(group.position.x, targetX, 24, safeDelta)
    group.position.y = THREE.MathUtils.damp(group.position.y, targetY, 24, safeDelta)
    group.position.z = THREE.MathUtils.damp(group.position.z, targetZ, 24, safeDelta)

    // Orient blade tip (-X in local space) toward the cake center / cutting direction
    // With ry = phi - Math.PI / 2, local +X points radially outward along (sin(phi), 0, cos(phi))
    // and local -X (the blade) points inward toward the cake center.
    const targetRotY = st.phi - Math.PI / 2
    // Shortest-angle interpolation for rotY
    let diff = targetRotY - group.rotation.y
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    group.rotation.y += diff * (1 - Math.exp(-20 * safeDelta))

    // Pitch blade tip downward toward the cake surface (negative Z rotation tilts -X upward, positive Z tilts -X downward)
    // Wait: rotating around +Z by +angle moves +X up and -X (blade tip) DOWN toward the cake!
    const targetPitchZ = st.plunging ? 0.34 : 0.24
    group.rotation.z = THREE.MathUtils.damp(group.rotation.z, targetPitchZ, 18, safeDelta)
  })

  return (
    <group ref={knifeGroupRef} visible={false}>
      {/* Thin metallic blade extending inward (-X) toward the cake surface */}
      <mesh
        geometry={bladeGeometry}
        position={[-1.28, 0, 0]}
        castShadow
      >
        <meshPhysicalMaterial
          color="#edf0f7"
          metalness={0.92}
          roughness={0.14}
          clearcoat={0.8}
          clearcoatRoughness={0.1}
          envMapIntensity={1.15}
        />
      </mesh>

      {/* Subtle bright specular highlight strip along the blade spine */}
      <mesh
        geometry={highlightGeometry}
        position={[-1.28, 0, 0]}
      >
        <meshStandardMaterial
          color="#ffffff"
          metalness={0.95}
          roughness={0.06}
          emissive="#f6e6ff"
          emissiveIntensity={0.22}
        />
      </mesh>

      {/* Rose-gold bolster collar */}
      <mesh position={[0.03, -0.05, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.05, 0.046, 0.075, 18]} />
        <meshStandardMaterial
          color="#d99eb4"
          metalness={0.78}
          roughness={0.22}
        />
      </mesh>

      {/* Contrasting warm-plum / rosewood ergonomic handle extending outward (+X) */}
      <mesh geometry={handleGeometry} position={[0.055, -0.05, 0]} castShadow>
        <meshPhysicalMaterial
          color="#5c2a4a"
          roughness={0.34}
          metalness={0.05}
          clearcoat={0.45}
          clearcoatRoughness={0.24}
        />
      </mesh>
    </group>
  )
}
