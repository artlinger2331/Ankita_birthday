import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Float } from '@react-three/drei'
import * as THREE from 'three'
import { getHeartLayout } from '../utils/sceneLayout.js'

/**
 * Generates an in-memory soft radial glow texture for the heart's halo sprite
 * so no external image assets are needed.
 */
function createGlowTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const center = size / 2
    const gradient = ctx.createRadialGradient(center, center, 10, center, center, center)
    gradient.addColorStop(0, 'rgba(214, 78, 168, 0.44)')
    gradient.addColorStop(0.35, 'rgba(155, 93, 229, 0.22)')
    gradient.addColorStop(0.68, 'rgba(84, 32, 114, 0.07)')
    gradient.addColorStop(1, 'rgba(8, 7, 21, 0)')

    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * Builds symmetrical vertex colors across the beveled heart geometry, blending
 * deep rose-magenta along lower tapers and flanks into luminous pink and
 * subtle lavender across the upper curved lobes and bevel shoulders.
 */
function applyGemstoneVertexColors(geometry) {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  const posAttr = geometry.attributes.position
  const colors = new Float32Array(posAttr.count * 3)

  const minY = box ? box.min.y : -1.11
  const maxY = box ? box.max.y : 1.11
  const halfX = box ? Math.max(Math.abs(box.min.x), Math.abs(box.max.x), 0.001) : 1.18
  const halfZ = box ? Math.max(Math.abs(box.min.z), Math.abs(box.max.z), 0.001) : 0.39

  const deepMagenta = new THREE.Color('#ad2c7b')
  const luminousPink = new THREE.Color('#ff70c8')
  const lavenderKiss = new THREE.Color('#d894ff')
  const workingColor = new THREE.Color()

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i)
    const y = posAttr.getY(i)
    const z = posAttr.getZ(i)

    const ny = THREE.MathUtils.clamp((y - minY) / (maxY - minY), 0, 1)
    const nx = THREE.MathUtils.clamp(Math.abs(x) / halfX, 0, 1)
    const nz = THREE.MathUtils.clamp(Math.abs(z) / halfZ, 0, 1)

    const pinkMix = THREE.MathUtils.smoothstep(ny * 0.74 + (1 - nx) * 0.26, 0.1, 0.88)
    const bevelEdge = 1 - THREE.MathUtils.smoothstep(nz, 0.45, 0.98)
    const lavenderMix =
      THREE.MathUtils.smoothstep(ny, 0.36, 0.95) * (0.22 + bevelEdge * 0.38)

    workingColor
      .copy(deepMagenta)
      .lerp(luminousPink, pinkMix)
      .lerp(lavenderKiss, lavenderMix)

    colors[i * 3] = workingColor.r
    colors[i * 3 + 1] = workingColor.g
    colors[i * 3 + 2] = workingColor.b
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

export default function Heart({
  active = true,
  phase,
  pulseSignal,
  reducedMotion,
  onHeartClick,
}) {
  const anchorGroupRef = useRef(null)
  const spinGroupRef = useRef(null)
  const materialRef = useRef(null)
  const haloRef = useRef(null)
  const heartLightRef = useRef(null)

  const pointerRef = useRef({ x: 0, y: 0 })
  const hoveredRef = useRef(false)
  const [isHovered, setIsHovered] = useState(false)
  const pulseRef = useRef(0)
  const lastSignalRef = useRef(pulseSignal)
  const visibilityRef = useRef(active ? 1 : 0)

  const { viewport, size } = useThree()

  // Preserve exact sculpted heart silhouette, extrusion depth, and rounded bevels
  const geometry = useMemo(() => {
    const shape = new THREE.Shape()
    shape.moveTo(0, 0.42)
    shape.bezierCurveTo(0.22, 1.04, 1.02, 1.08, 1.05, 0.32)
    shape.bezierCurveTo(1.07, -0.22, 0.48, -0.68, 0, -1.04)
    shape.bezierCurveTo(-0.48, -0.68, -1.07, -0.22, -1.05, 0.32)
    shape.bezierCurveTo(-1.02, 1.08, -0.22, 1.04, 0, 0.42)

    const extrudeGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelSegments: 16,
      steps: 2,
      bevelSize: 0.13,
      bevelThickness: 0.21,
      curveSegments: 64,
    })

    extrudeGeometry.center()
    extrudeGeometry.computeVertexNormals()
    applyGemstoneVertexColors(extrudeGeometry)
    return extrudeGeometry
  }, [])

  const glowTexture = useMemo(() => createGlowTexture(), [])

  // Concentrate restrained luminescence along curved bevels rather than flatly across the face
  const handleBeforeCompile = useCallback((shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float gemFresnel = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.35);
      totalEmissiveRadiance = totalEmissiveRadiance * (0.24 + 1.35 * gemFresnel) + vec3(0.44, 0.26, 0.76) * gemFresnel * 0.15;`,
    )
  }, [])

  useEffect(() => {
    return () => {
      geometry.dispose()
      glowTexture.dispose()
    }
  }, [geometry, glowTexture])

  // Trigger a smooth luminous pulse when the primary/secondary CTA or heart is activated
  useEffect(() => {
    if (pulseSignal !== lastSignalRef.current) {
      lastSignalRef.current = pulseSignal
      pulseRef.current = 1
    }
  }, [pulseSignal])

  // Subtle pointer tracking on fine pointers, returning smoothly to rest when pointer leaves
  useEffect(() => {
    const resetPointer = () => {
      pointerRef.current.x = 0
      pointerRef.current.y = 0
    }

    const handlePointerMove = (event) => {
      if (event.pointerType === 'touch') return
      const nx = (event.clientX / window.innerWidth) * 2 - 1
      const ny = -(event.clientY / window.innerHeight) * 2 + 1
      pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1)
      pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1)
    }

    const handlePointerOut = (event) => {
      if (!event.relatedTarget) {
        resetPointer()
      }
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('pointerout', handlePointerOut)
    window.addEventListener('blur', resetPointer)
    document.addEventListener('mouseleave', resetPointer)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerout', handlePointerOut)
      window.removeEventListener('blur', resetPointer)
      document.removeEventListener('mouseleave', resetPointer)
    }
  }, [])

  // Sync pointer cursor purely via effect instead of mutating R3F's gl handle
  useEffect(() => {
    if (!isHovered || !active) return undefined
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = ''
    }
  }, [isHovered, active])

  const layout = useMemo(
    () => getHeartLayout(viewport, size, phase),
    [viewport, size, phase],
  )

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime

    // Smoothly transition heart visibility between Day 1 phases and Day 2 cake scene
    const targetVisibility = active ? 1 : 0
    visibilityRef.current =
      !active && phase !== 'cake'
        ? 0
        : THREE.MathUtils.damp(
            visibilityRef.current,
            targetVisibility,
            reducedMotion ? 16 : 8,
            safeDelta,
          )
    const vis = visibilityRef.current

    if (anchorGroupRef.current) {
      const visible = vis > 0.008
      anchorGroupRef.current.visible = visible
      if (!visible) return
    }

    // Smooth exponential decay of click/transition pulse
    if (pulseRef.current > 0.001) {
      pulseRef.current = Math.max(0, pulseRef.current - safeDelta * 1.35)
    } else {
      pulseRef.current = 0
    }

    const pulseWave = Math.sin(pulseRef.current * Math.PI)

    // Smoothly interpolate responsive anchor position & scale
    if (anchorGroupRef.current) {
      const targetX = layout.position[0]
      const targetY = layout.position[1]
      const targetZ = layout.position[2]

      anchorGroupRef.current.position.x = THREE.MathUtils.damp(
        anchorGroupRef.current.position.x,
        targetX,
        6,
        safeDelta,
      )
      anchorGroupRef.current.position.y = THREE.MathUtils.damp(
        anchorGroupRef.current.position.y,
        targetY,
        6,
        safeDelta,
      )
      anchorGroupRef.current.position.z = THREE.MathUtils.damp(
        anchorGroupRef.current.position.z,
        targetZ,
        6,
        safeDelta,
      )

      const hoverBoost = hoveredRef.current && active ? 1.04 : 1
      const pulseBoost = reducedMotion ? 1 + pulseWave * 0.035 : 1 + pulseWave * 0.13
      const targetScale = layout.scale * hoverBoost * pulseBoost * vis

      const currentScale = anchorGroupRef.current.scale.x
      const nextScale = THREE.MathUtils.damp(currentScale, targetScale, 8, safeDelta)
      anchorGroupRef.current.scale.setScalar(nextScale)
    }

    // Restrained vertical-axis sway + smooth pointer-responsive tilt
    if (spinGroupRef.current) {
      const idleYaw = reducedMotion ? -0.16 : Math.sin(elapsed * 0.42) * 0.34 - 0.1
      const idlePitch = reducedMotion ? 0.03 : Math.cos(elapsed * 0.34) * 0.04 + 0.03
      const tiltScale = reducedMotion ? 0.05 : 0.22

      const targetRotY = idleYaw + pointerRef.current.x * tiltScale
      const targetRotX = idlePitch - pointerRef.current.y * (tiltScale * 0.65)
      const targetRotZ = pointerRef.current.x * -0.045

      spinGroupRef.current.rotation.y = THREE.MathUtils.damp(
        spinGroupRef.current.rotation.y,
        targetRotY,
        4.2,
        safeDelta,
      )
      spinGroupRef.current.rotation.x = THREE.MathUtils.damp(
        spinGroupRef.current.rotation.x,
        targetRotX,
        4.2,
        safeDelta,
      )
      spinGroupRef.current.rotation.z = THREE.MathUtils.damp(
        spinGroupRef.current.rotation.z,
        targetRotZ,
        4.2,
        safeDelta,
      )
    }

    // Restrained gemstone emissive & rim response
    if (materialRef.current) {
      const baseEmissive = phase === 'entered' ? 0.22 : 0.14
      const hoverEmissive = hoveredRef.current ? 0.08 : 0
      const targetEmissive = baseEmissive + hoverEmissive + pulseWave * 0.48
      materialRef.current.emissiveIntensity = THREE.MathUtils.damp(
        materialRef.current.emissiveIntensity,
        targetEmissive,
        9,
        safeDelta,
      )
    }

    if (haloRef.current) {
      const baseHaloScale = phase === 'entered' ? 4.25 : 3.85
      const haloScale = baseHaloScale + pulseWave * 1.05 + (hoveredRef.current ? 0.22 : 0)
      haloRef.current.scale.setScalar(
        THREE.MathUtils.damp(haloRef.current.scale.x, haloScale, 7, safeDelta),
      )
      haloRef.current.material.opacity = THREE.MathUtils.damp(
        haloRef.current.material.opacity,
        (0.52 + pulseWave * 0.28 + (hoveredRef.current ? 0.08 : 0)) * vis,
        7,
        safeDelta,
      )
    }

    if (heartLightRef.current) {
      const targetLight = ((phase === 'entered' ? 1.12 : 0.8) + pulseWave * 1.65) * vis
      heartLightRef.current.intensity = THREE.MathUtils.damp(
        heartLightRef.current.intensity,
        targetLight,
        8,
        safeDelta,
      )
    }
  })

  const handlePointerOver = (event) => {
    event.stopPropagation()
    if (!active || event.pointerType === 'touch') return
    hoveredRef.current = true
    setIsHovered(true)
  }

  const handlePointerOut = (event) => {
    if (event.pointerType === 'touch') return
    hoveredRef.current = false
    setIsHovered(false)
  }

  const handleClick = (event) => {
    event.stopPropagation()
    if (!active || event.delta > 6) return
    pulseRef.current = 1
    if (onHeartClick) {
      onHeartClick()
    }
  }

  return (
    <group
      ref={anchorGroupRef}
      position={layout.position}
      scale={layout.scale}
    >
      {/* Subtle plum-magenta glow centered behind the heart */}
      <sprite ref={haloRef} position={[0, 0, -0.55]} scale={3.85}>
        <spriteMaterial
          map={glowTexture}
          transparent
          opacity={0.52}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>

      <pointLight
        ref={heartLightRef}
        position={[0.2, 0.3, 1.55]}
        color="#f06ec4"
        intensity={0.8}
        distance={6}
        decay={2}
      />

      <Float
        enabled={!reducedMotion}
        speed={1.18}
        rotationIntensity={0.08}
        floatIntensity={0.3}
        floatingRange={[-0.08, 0.09]}
      >
        <group ref={spinGroupRef}>
          <mesh
            geometry={geometry}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
            onClick={handleClick}
          >
            <meshPhysicalMaterial
              ref={materialRef}
              color="#ffffff"
              vertexColors
              emissive="#5c1e86"
              emissiveIntensity={0.14}
              roughness={0.22}
              metalness={0.08}
              clearcoat={0.72}
              clearcoatRoughness={0.22}
              reflectivity={0.76}
              ior={1.52}
              specularIntensity={0.58}
              specularColor="#e4c2ff"
              sheen={0.8}
              sheenColor="#c6a2ff"
              sheenRoughness={0.38}
              iridescence={0.3}
              iridescenceIOR={1.32}
              iridescenceThicknessRange={[180, 400]}
              onBeforeCompile={handleBeforeCompile}
              customProgramCacheKey={() => 'gemstone-heart-fresnel-v1'}
            />
          </mesh>
        </group>
      </Float>
    </group>
  )
}
