import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import {
  computeCardScrollPose,
  computeScrollCameraPose,
  getChapterTimelineState,
} from '../utils/memoriesTimeline.js'

const FRAME_BORDER = 0.1
const FRAME_DEPTH = 0.054
const MAX_PHOTO_W = 0.96
const MAX_PHOTO_H = 1.12

let sharedShadowTexture = null
function getShadowTexture() {
  if (sharedShadowTexture) return sharedShadowTexture
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(6, 4, 16, 0.55)')
    grad.addColorStop(0.6, 'rgba(8, 7, 21, 0.24)')
    grad.addColorStop(1, 'rgba(8, 7, 21, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  sharedShadowTexture = new THREE.CanvasTexture(canvas)
  return sharedShadowTexture
}

let sharedPaperBumpTexture = null
function getPaperBumpTexture() {
  if (sharedPaperBumpTexture) return sharedPaperBumpTexture
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const img = ctx.createImageData(size, size)
    const d = img.data
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const grain = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1
        const weave = (Math.sin(x * 0.95) * 0.5 + 0.5) * 0.25 + (Math.cos(y * 0.95) * 0.5 + 0.5) * 0.25
        const v = Math.round((0.45 + grain * 0.35 + weave * 0.2) * 255)
        const idx = (y * size + x) * 4
        d[idx] = v
        d[idx + 1] = v
        d[idx + 2] = v
        d[idx + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 3)
  sharedPaperBumpTexture = tex
  return sharedPaperBumpTexture
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

/**
 * Creates a paper-like keepsake back texture displaying the memory's optional date,
 * title, personal caption, and a readable excerpt of its longer story.
 */
function createCardBackTexture(memory) {
  if (typeof document === 'undefined') return null
  const w = 512
  const h = 640
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Warm cream/blush archival paper surface
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, '#fcf6f1')
  bg.addColorStop(0.55, '#f6ece8')
  bg.addColorStop(1, '#efe0e5')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Subtle paper border & inner constellation rule
  ctx.strokeStyle = 'rgba(206, 154, 138, 0.68)'
  ctx.lineWidth = 3
  ctx.strokeRect(24, 24, w - 48, h - 48)

  ctx.strokeStyle = 'rgba(155, 93, 229, 0.22)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(34, 34, w - 68, h - 68)

  // Decorative constellation ornament
  ctx.fillStyle = '#b9729e'
  ctx.font = '500 22px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.fillText('✦', w / 2, 78)

  let cursorY = 116
  if (memory.date) {
    ctx.fillStyle = '#9a5d8e'
    ctx.font = '600 17px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(String(memory.date).toUpperCase(), w / 2, cursorY)
    cursorY += 40
  }

  // Memory title
  ctx.fillStyle = '#24143a'
  ctx.font = '400 30px Georgia, "Times New Roman", serif'
  const titleLines = wrapLines(ctx, memory.title, w - 108)
  for (const line of titleLines.slice(0, 2)) {
    ctx.fillText(line, w / 2, cursorY)
    cursorY += 36
  }

  // Delicate divider
  cursorY += 8
  ctx.strokeStyle = 'rgba(206, 154, 138, 0.72)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(w / 2 - 44, cursorY)
  ctx.lineTo(w / 2 + 44, cursorY)
  ctx.stroke()
  cursorY += 40

  // Personal caption (or neutral fallback)
  const captionText = memory.caption || 'A quiet moment kept among the stars.'
  ctx.fillStyle = '#47305e'
  ctx.font = 'italic 22px Georgia, "Times New Roman", serif'
  const captionLines = wrapLines(ctx, captionText, w - 112)
  for (const line of captionLines.slice(0, 3)) {
    ctx.fillText(line, w / 2, cursorY)
    cursorY += 30
  }

  // Readable excerpt of the longer personal story if supplied
  if (memory.text) {
    cursorY += 16
    ctx.fillStyle = '#5c4673'
    ctx.font = '400 18px "Segoe UI", system-ui, sans-serif'
    const storyLines = wrapLines(ctx, memory.text, w - 108)
    const maxLines = Math.min(5, Math.max(1, Math.floor((h - 90 - cursorY) / 26)))
    for (let i = 0; i < Math.min(storyLines.length, maxLines); i++) {
      let line = storyLines[i]
      if (i === maxLines - 1 && storyLines.length > maxLines) {
        line = `${line.replace(/[.,;:\s]+$/, '')}…`
      }
      ctx.fillText(line, w / 2, cursorY)
      cursorY += 26
    }
  }

  // Subtle footer label
  ctx.fillStyle = 'rgba(122, 88, 148, 0.75)'
  ctx.font = '500 13px "Segoe UI", system-ui, sans-serif'
  ctx.fillText('OUR LITTLE UNIVERSE', w / 2, h - 54)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

const DIMMED_PHOTO_COLOR = new THREE.Color('#9e92ad')
const FULL_PHOTO_COLOR = new THREE.Color('#ffffff')
const DIMMED_FRAME_COLOR = new THREE.Color('#b6abc4')
const NORMAL_FRAME_COLOR = new THREE.Color('#f6eff2')
const SELECTED_FRAME_COLOR = new THREE.Color('#fcf7f4')

/**
 * Luxury 3D floating photograph card with a matte ivory beveled frame,
 * champagne/rose-gold trim, recessed inner mat AO, subtle glass sheen,
 * brief selection light sweep, 3D paper-back flip, hover tilt, and focal spotlight.
 */
export default function MemoryCard3D({
  memory,
  index,
  position,
  finalePosition,
  layout,
  isMobile = false,
  rotation,
  baseScale = 1,
  isSelected,
  isFlipped = false,
  hasSelection,
  memoriesScrollRef,
  reducedMotion,
  onSelect,
}) {
  const groupRef = useRef(null)
  const flipGroupRef = useRef(null)
  const photoMatRef = useRef(null)
  const frameMatRef = useRef(null)
  const shadowMatRef = useRef(null)
  const hoverTiltRef = useRef({ x: 0, y: 0 })
  const flipAngleRef = useRef(0)
  const releaseBlendRef = useRef(0)
  const dimBlendRef = useRef(0)

  const [texture, setTexture] = useState(null)
  const [aspect, setAspect] = useState(0.85)
  const [loadFailed, setLoadFailed] = useState(false)
  const [hovered, setHovered] = useState(false)

  const shadowTex = useMemo(() => getShadowTexture(), [])
  const paperBumpTex = useMemo(() => getPaperBumpTexture(), [])
  const backTexture = useMemo(() => createCardBackTexture(memory), [memory])

  useEffect(() => {
    return () => {
      if (backTexture) backTexture.dispose()
    }
  }, [backTexture])

  useEffect(() => {
    let active = true
    const loader = new THREE.TextureLoader()
    let loadedTex = null

    loader.load(
      encodeURI(memory.image),
      (tex) => {
        if (!active) {
          tex.dispose()
          return
        }
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = 8
        tex.minFilter = THREE.LinearMipmapLinearFilter
        tex.magFilter = THREE.LinearFilter
        tex.generateMipmaps = true
        tex.needsUpdate = true
        loadedTex = tex

        if (tex.image && tex.image.width && tex.image.height) {
          const ratio = tex.image.width / tex.image.height
          setAspect(THREE.MathUtils.clamp(ratio, 0.45, 1.95))
        }
        setLoadFailed(false)
        setTexture(tex)
      },
      undefined,
      () => {
        if (!active) return
        if (import.meta.env.DEV) {
          console.warn(`[Our Memories] Could not load image for "${memory.title}": ${memory.image}`)
        }
        setLoadFailed(true)
        setTexture(null)
      },
    )

    return () => {
      active = false
      if (loadedTex) {
        loadedTex.dispose()
      }
    }
  }, [memory.image, memory.title])

  useEffect(() => {
    return () => {
      if (hovered) {
        document.body.style.cursor = 'auto'
      }
    }
  }, [hovered])

  const { photoW, photoH, frameW, frameH } = useMemo(() => {
    let w = MAX_PHOTO_W
    let h = w / aspect
    if (h > MAX_PHOTO_H) {
      h = MAX_PHOTO_H
      w = h * aspect
    }
    return {
      photoW: w,
      photoH: h,
      frameW: w + FRAME_BORDER * 2,
      frameH: h + FRAME_BORDER * 2 + 0.095,
    }
  }, [aspect])

  useFrame((state, delta) => {
    if (!groupRef.current || (typeof document !== 'undefined' && document.hidden)) return
    const safeDelta = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const p = memoriesScrollRef?.current?.progress ?? 0
    const timeline = getChapterTimelineState(p)

    const effectiveLayout = layout || {
      spreadX: 1.0,
      spreadY: 0.88,
      spreadZ: 1.0,
      offsetY: -0.18,
      cardScale: baseScale,
      cameraDistance: 11.6,
    }
    const cameraPose = computeScrollCameraPose(p, effectiveLayout, isMobile)
    const cardPose = computeCardScrollPose({
      memory,
      index,
      basePosition: position,
      finalePosition,
      timeline,
      cameraPose,
      layout: effectiveLayout,
      isMobile,
      isSelected,
    })

    const isScrollFocused = Boolean(!hasSelection && cardPose.isShowcaseFocused)
    const soloBlend = cardPose.soloBlend
    const worldBlend = cardPose.worldBlend
    const finaleBlend = cardPose.heartBlend

    const dimmed =
      (hasSelection && !isSelected) ||
      (!hasSelection && cardPose.recede > 0.35)

    // Smooth continuous dim weight prevents sudden single-frame pops on card selection or recede thresholds
    dimBlendRef.current = THREE.MathUtils.damp(
      dimBlendRef.current,
      dimmed ? 1 : 0,
      reducedMotion ? 24 : 5.5,
      safeDelta,
    )
    const dimWeight = isSelected || hovered ? 0 : dimBlendRef.current

    const idleAmp = reducedMotion ? 0 : 1 - cardPose.heartBlend * 0.45
    const floatY = Math.sin(t * 0.62 + index * 1.23) * 0.038 * idleAmp
    const floatX = Math.cos(t * 0.46 + index * 0.97) * 0.016 * idleAmp

    const targetX = cardPose.x
    const targetY = cardPose.y
    const targetZ =
      cardPose.z +
      (isSelected ? 0.42 : hovered ? 0.16 : -dimWeight * 0.24)

    const targetScale =
      baseScale *
      cardPose.chapterBaseScale *
      cardPose.focusScaleMult *
      (isSelected ? 1.07 : hovered ? 1.055 : 1 - dimWeight * 0.09)
    const dampSpeed = reducedMotion ? 24 : isSelected ? 4.8 : hovered ? 8.5 : 5.2

    if (isSelected || hovered) {
      releaseBlendRef.current = 1
    } else if (releaseBlendRef.current > 0) {
      releaseBlendRef.current = Math.max(0, releaseBlendRef.current - safeDelta * (reducedMotion ? 6 : 1.15))
    }

    if (isSelected || hovered || releaseBlendRef.current > 0.001) {
      groupRef.current.position.x = THREE.MathUtils.damp(
        groupRef.current.position.x,
        targetX + floatX,
        dampSpeed,
        safeDelta,
      )
      groupRef.current.position.y = THREE.MathUtils.damp(
        groupRef.current.position.y,
        targetY + floatY,
        dampSpeed,
        safeDelta,
      )
      groupRef.current.position.z = THREE.MathUtils.damp(
        groupRef.current.position.z,
        targetZ,
        dampSpeed,
        safeDelta,
      )
      const nextScale = THREE.MathUtils.damp(groupRef.current.scale.x, targetScale, dampSpeed, safeDelta)
      groupRef.current.scale.setScalar(nextScale)
    } else {
      // Directly follow GSAP-scrubbed curve so cards stay locked with camera without double-lag
      groupRef.current.position.set(targetX + floatX, targetY + floatY, targetZ)
      groupRef.current.scale.setScalar(targetScale)
    }

    const tiltX = hovered && !isSelected && !reducedMotion ? hoverTiltRef.current.x : 0
    const tiltY = hovered && !isSelected && !reducedMotion ? hoverTiltRef.current.y : 0

    const flattenFactor =
      isSelected
        ? 0.9
        : Math.min(0.88, cardPose.featBlend * 0.85 + soloBlend * 0.55 + worldBlend * 0.55 + finaleBlend * 0.45)
    const rotMult = Math.max(0.08, 1 - flattenFactor)
    const targetRotX = rotation[0] * rotMult + tiltX
    const targetRotY = rotation[1] * rotMult + tiltY
    const targetRotZ = rotation[2] * rotMult

    groupRef.current.rotation.x = THREE.MathUtils.damp(groupRef.current.rotation.x, targetRotX, dampSpeed, safeDelta)
    groupRef.current.rotation.y = THREE.MathUtils.damp(groupRef.current.rotation.y, targetRotY, dampSpeed, safeDelta)
    groupRef.current.rotation.z = THREE.MathUtils.damp(groupRef.current.rotation.z, targetRotZ, dampSpeed, safeDelta)

    // Smooth genuine 180-degree 3D card flip around vertical axis
    if (flipGroupRef.current) {
      const targetFlip = isSelected && isFlipped ? Math.PI : 0
      flipAngleRef.current = THREE.MathUtils.damp(
        flipAngleRef.current,
        targetFlip,
        reducedMotion ? 24 : 7.5,
        safeDelta,
      )
      flipGroupRef.current.rotation.y = flipAngleRef.current
    }

    // Hide drop shadow while flipped; enhance depth shadow calmly when card is focal
    if (shadowMatRef.current) {
      const targetShadow =
        isFlipped || flipAngleRef.current > 0.12
          ? 0
          : isSelected
            ? 0.68
            : isScrollFocused
              ? 0.54
              : hovered
                ? 0.5
                : hasSelection
                  ? 0.16
                  : 0.34
      shadowMatRef.current.opacity = THREE.MathUtils.damp(
        shadowMatRef.current.opacity,
        targetShadow,
        14,
        safeDelta,
      )
    }

    // Subtle specular lighting & shadow hierarchy on featured memory without bloom clipping
    if (photoMatRef.current) {
      const baseEmissive = dimmed ? 0.11 : isScrollFocused ? 0.4 : 0.34
      const targetEmissive = isSelected
        ? baseEmissive
        : baseEmissive * (1 - Math.min(0.45, cardPose.recede * 0.25))
      photoMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        photoMatRef.current.emissiveIntensity,
        targetEmissive,
        dampSpeed,
        safeDelta,
      )
      photoMatRef.current.color.lerp(
        dimmed ? DIMMED_PHOTO_COLOR : FULL_PHOTO_COLOR,
        1 - Math.exp(-dampSpeed * safeDelta),
      )
    }

    if (frameMatRef.current) {
      frameMatRef.current.emissiveIntensity = 0
      frameMatRef.current.color.lerp(
        isSelected ? SELECTED_FRAME_COLOR : dimmed ? DIMMED_FRAME_COLOR : NORMAL_FRAME_COLOR,
        1 - Math.exp(-dampSpeed * safeDelta),
      )
    }
  })

  const handlePointerOver = (e) => {
    e.stopPropagation()
    setHovered(true)
    document.body.style.cursor = 'pointer'
  }

  const handlePointerMove = (e) => {
    if (!groupRef.current || e.pointerType === 'touch') return
    const localPoint = groupRef.current.worldToLocal(e.point.clone())
    const nx = THREE.MathUtils.clamp(localPoint.x / (frameW * 0.5), -1, 1)
    const ny = THREE.MathUtils.clamp(localPoint.y / (frameH * 0.5), -1, 1)
    hoverTiltRef.current.x = -ny * 0.1
    hoverTiltRef.current.y = nx * 0.12
  }

  const handlePointerOut = (e) => {
    e.stopPropagation()
    setHovered(false)
    hoverTiltRef.current.x = 0
    hoverTiltRef.current.y = 0
    document.body.style.cursor = 'auto'
  }

  const handleClick = (e) => {
    e.stopPropagation()
    onSelect(memory.id)
  }

  const photoYOffset = 0.042

  return (
    <group
      ref={groupRef}
      position={position}
      rotation={rotation}
      scale={baseScale * (memory.tierScale ?? 1.0)}
      onClick={handleClick}
      onPointerOver={handlePointerOver}
      onPointerMove={handlePointerMove}
      onPointerOut={handlePointerOut}
    >
      {/* Soft atmospheric drop shadow behind card */}
      {shadowTex ? (
        <mesh position={[0.04, -0.05, -FRAME_DEPTH * 0.5 - 0.04]}>
          <planeGeometry args={[frameW * 1.24, frameH * 1.22]} />
          <meshBasicMaterial
            ref={shadowMatRef}
            map={shadowTex}
            transparent
            opacity={isSelected ? 0.68 : hovered ? 0.5 : 0.34}
            depthWrite={false}
          />
        </mesh>
      ) : null}

      {/* Flippable physical card assembly */}
      <group ref={flipGroupRef}>
        {/* Matte ivory / warm-white beveled photographic frame */}
        <RoundedBox
          args={[frameW, frameH, FRAME_DEPTH]}
          radius={0.034}
          smoothness={2}
        >
          <meshStandardMaterial
            ref={frameMatRef}
            color={isSelected ? '#FCF7F4' : '#F6EFF2'}
            roughnessMap={paperBumpTex}
            roughness={0.62}
            metalness={0.05}
            envMapIntensity={0.68}
            emissive="#000000"
            emissiveIntensity={0}
          />
        </RoundedBox>

        {/* Fine archival rose-gold foil inlay framing the recessed photograph window */}
        <mesh position={[0, photoYOffset, FRAME_DEPTH * 0.5 + 0.0012]}>
          <planeGeometry args={[photoW + 0.036, photoH + 0.036]} />
          <meshStandardMaterial
            color={isSelected ? '#E9C4B1' : '#DEC0B0'}
            metalness={0.82}
            roughness={0.26}
            envMapIntensity={0.95}
            side={THREE.FrontSide}
          />
        </mesh>

        {/* Restrained champagne / rose-gold metallic trim along bottom edge */}
        <mesh position={[0, -frameH * 0.5 + 0.054, FRAME_DEPTH * 0.5 + 0.002]}>
          <planeGeometry args={[photoW * 0.44, 0.014]} />
          <meshStandardMaterial
            color={isSelected ? '#E6B8A2' : '#DFB39B'}
            metalness={0.8}
            roughness={0.24}
            emissive="#000000"
            emissiveIntensity={0}
            side={THREE.FrontSide}
          />
        </mesh>

        {/* Subtle recessed inner mat / ambient occlusion border around photo */}
        <mesh position={[0, photoYOffset, FRAME_DEPTH * 0.5 + 0.0022]}>
          <planeGeometry args={[photoW + 0.022, photoH + 0.022]} />
          <meshStandardMaterial
            color="#1D132E"
            roughness={0.85}
            metalness={0.05}
            side={THREE.FrontSide}
          />
        </mesh>

        {/* Crisp single-sided front photograph plane */}
        <mesh position={[0, photoYOffset, FRAME_DEPTH * 0.5 + 0.0045]}>
          <planeGeometry args={[photoW, photoH]} />
          {texture && !loadFailed ? (
            <meshStandardMaterial
              key={`photo-${memory.id}`}
              ref={photoMatRef}
              map={texture}
              roughness={0.92}
              metalness={0.0}
              emissive="#ffffff"
              emissiveMap={texture}
              emissiveIntensity={0.34}
              toneMapped={false}
              side={THREE.FrontSide}
            />
          ) : (
            <meshStandardMaterial
              key={`fallback-${memory.id}`}
              ref={photoMatRef}
              color="#2a1c4a"
              roughness={0.7}
              metalness={0.08}
              emissive="#9b5de5"
              emissiveIntensity={0.22}
              side={THREE.FrontSide}
            />
          )}
        </mesh>

        {/* Subtle protective glass sheen catching angled environment highlights */}
        <mesh position={[0, photoYOffset, FRAME_DEPTH * 0.5 + 0.0075]}>
          <planeGeometry args={[photoW, photoH]} />
          <meshStandardMaterial
            color="#ffffff"
            transparent
            opacity={hovered || isSelected ? 0.072 : 0.036}
            roughness={0.08}
            metalness={0.32}
            envMapIntensity={0.95}
            depthWrite={false}
            side={THREE.FrontSide}
          />
        </mesh>

        {/* Tasteful paper-like back surface showing date, title, caption & story excerpt */}
        {backTexture ? (
          <mesh
            position={[0, 0, -FRAME_DEPTH * 0.5 - 0.004]}
            rotation={[0, Math.PI, 0]}
          >
            <planeGeometry args={[frameW - 0.04, frameH - 0.04]} />
            <meshStandardMaterial
              map={backTexture}
              roughness={0.9}
              metalness={0.02}
              emissive="#fff7f4"
              emissiveMap={backTexture}
              emissiveIntensity={0.22}
              side={THREE.FrontSide}
            />
          </mesh>
        ) : null}
      </group>
    </group>
  )
}
