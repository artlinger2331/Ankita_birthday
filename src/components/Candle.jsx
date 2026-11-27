import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * Generates an in-memory warm amber-gold radial glow texture for lit candle flames.
 */
function createFlameHaloTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const center = size / 2
    const gradient = ctx.createRadialGradient(center, center, 2, center, center, center)
    gradient.addColorStop(0, 'rgba(255, 240, 175, 0.92)')
    gradient.addColorStop(0.28, 'rgba(255, 168, 66, 0.52)')
    gradient.addColorStop(0.62, 'rgba(255, 120, 207, 0.16)')
    gradient.addColorStop(1, 'rgba(8, 7, 21, 0)')

    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * Builds a smooth teardrop LatheGeometry profile for the inner/outer flame.
 */
function createFlameGeometry(radius, height) {
  const points = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius * 0.72, height * 0.14),
    new THREE.Vector2(radius, height * 0.34),
    new THREE.Vector2(radius * 0.74, height * 0.62),
    new THREE.Vector2(radius * 0.28, height * 0.86),
    new THREE.Vector2(0, height),
  ]
  const geometry = new THREE.LatheGeometry(points, 20)
  geometry.computeVertexNormals()
  return geometry
}

export default function Candle({
  index,
  position,
  height = 0.42,
  color = '#fff2f7',
  lit,
  reducedMotion,
  onToggle,
}) {
  const candleGroupRef = useRef(null)
  const flameGroupRef = useRef(null)
  const outerFlameMatRef = useRef(null)
  const innerFlameMatRef = useRef(null)
  const haloMatRef = useRef(null)

  const litProgressRef = useRef(lit ? 1 : 0)
  const [isHovered, setIsHovered] = useState(false)

  const haloTexture = useMemo(() => createFlameHaloTexture(), [])
  const outerFlameGeometry = useMemo(() => createFlameGeometry(0.044, 0.155), [])
  const innerFlameGeometry = useMemo(() => createFlameGeometry(0.025, 0.1), [])

  useEffect(() => {
    return () => {
      haloTexture.dispose()
      outerFlameGeometry.dispose()
      innerFlameGeometry.dispose()
    }
  }, [haloTexture, outerFlameGeometry, innerFlameGeometry])

  useEffect(() => {
    if (!isHovered) return undefined
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = ''
    }
  }, [isHovered])

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime

    // Smooth scale/opacity transition when a candle is lit or extinguished
    const targetLit = lit ? 1 : 0
    litProgressRef.current = THREE.MathUtils.damp(
      litProgressRef.current,
      targetLit,
      10,
      safeDelta,
    )

    const progress = litProgressRef.current

    if (flameGroupRef.current) {
      const visible = progress > 0.015
      flameGroupRef.current.visible = visible

      if (visible) {
        const flickerA = reducedMotion
          ? 0
          : Math.sin(elapsed * 7.8 + index * 2.15) * 0.055
        const flickerB = reducedMotion
          ? 0
          : Math.cos(elapsed * 12.6 + index * 3.4) * 0.04
        const lean = reducedMotion
          ? 0
          : Math.sin(elapsed * 5.2 + index * 1.7) * 0.065

        const sx = progress * (1 + flickerB * 0.6)
        const sy = progress * (1 + flickerA)
        flameGroupRef.current.scale.set(sx, sy, sx)
        flameGroupRef.current.rotation.z = lean
      }
    }

    if (outerFlameMatRef.current) {
      outerFlameMatRef.current.opacity = progress * 0.68
    }

    if (innerFlameMatRef.current) {
      innerFlameMatRef.current.opacity = progress * 0.96
    }

    if (haloMatRef.current) {
      const glowPulse = reducedMotion
        ? 1
        : 0.94 + Math.sin(elapsed * 6.4 + index * 1.9) * 0.06
      haloMatRef.current.opacity = progress * 0.65 * glowPulse
    }

    if (candleGroupRef.current) {
      const targetHoverScale = isHovered ? 1.06 : 1
      const nextScale = THREE.MathUtils.damp(
        candleGroupRef.current.scale.x,
        targetHoverScale,
        10,
        safeDelta,
      )
      candleGroupRef.current.scale.setScalar(nextScale)
    }
  })

  const handlePointerOver = (event) => {
    event.stopPropagation()
    if (event.pointerType === 'touch') return
    setIsHovered(true)
  }

  const handlePointerOut = (event) => {
    if (event.pointerType === 'touch') return
    setIsHovered(false)
  }

  const handleClick = (event) => {
    event.stopPropagation()
    if (event.delta > 6) return
    if (onToggle) {
      onToggle(index)
    }
  }

  const wickBaseY = height
  const flameBaseY = height + 0.038

  return (
    <group ref={candleGroupRef} position={position}>
      {/* Rose-gold decorative candle holder ring */}
      <mesh position={[0, 0.012, 0]}>
        <cylinderGeometry args={[0.048, 0.054, 0.024, 20]} />
        <meshStandardMaterial
          color="#e8b6c7"
          roughness={0.28}
          metalness={0.55}
        />
      </mesh>

      {/* Wax candle body */}
      <mesh position={[0, height / 2 + 0.01, 0]}>
        <cylinderGeometry args={[0.036, 0.039, height, 24]} />
        <meshPhysicalMaterial
          color={color}
          roughness={0.34}
          metalness={0.04}
          clearcoat={0.28}
          clearcoatRoughness={0.26}
        />
      </mesh>

      {/* Subtle pastel spiral accent ring around the wax */}
      <mesh position={[0, height * 0.52, 0]} rotation={[0.18, 0, 0.14]}>
        <torusGeometry args={[0.038, 0.0045, 10, 24]} />
        <meshStandardMaterial color="#d8a8ff" roughness={0.35} metalness={0.2} />
      </mesh>

      {/* Soft domed candle top */}
      <mesh position={[0, height + 0.008, 0]}>
        <sphereGeometry args={[0.0355, 18, 12]} />
        <meshPhysicalMaterial
          color={color}
          roughness={0.32}
          metalness={0.02}
        />
      </mesh>

      {/* Wick */}
      <mesh position={[0, wickBaseY + 0.028, 0]}>
        <cylinderGeometry args={[0.0055, 0.0065, 0.045, 10]} />
        <meshStandardMaterial color="#271934" roughness={0.9} />
      </mesh>

      {/* Animated candle flame */}
      <group ref={flameGroupRef} position={[0, flameBaseY, 0]} visible={false}>
        <sprite position={[0, 0.075, 0]} scale={0.44}>
          <spriteMaterial
            ref={haloMatRef}
            map={haloTexture}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>

        <mesh geometry={outerFlameGeometry}>
          <meshStandardMaterial
            ref={outerFlameMatRef}
            color="#ff993b"
            emissive="#ff7221"
            emissiveIntensity={1.25}
            transparent
            opacity={0}
            roughness={0.25}
            depthWrite={false}
          />
        </mesh>

        <mesh geometry={innerFlameGeometry} position={[0, 0.012, 0]}>
          <meshStandardMaterial
            ref={innerFlameMatRef}
            color="#fff6cf"
            emissive="#ffd675"
            emissiveIntensity={1.85}
            transparent
            opacity={0}
            roughness={0.15}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Generous invisible hit cylinder for reliable desktop & touch candle targeting */}
      <mesh
        position={[0, (height + 0.24) / 2, 0]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <cylinderGeometry args={[0.095, 0.095, height + 0.28, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}
