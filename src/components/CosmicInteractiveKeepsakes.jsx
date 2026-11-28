import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { CELESTIAL_CRYSTALS, ROSE_DISCOVERY } from '../data/memories.js'

function smoothstepJS(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function hash2D(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function noise2D(x, y) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2D(ix, iy)
  const b = hash2D(ix + 1, iy)
  const c = hash2D(ix, iy + 1)
  const d = hash2D(ix + 1, iy + 1)
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy
}

function fbm2D(x, y, octaves = 3) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, y * freq)
    freq *= 2.04
    amp *= 0.5
  }
  return sum
}

/**
 * Generates coordinated botanical rose-petal PBR maps:
 * - albedoMap: subtle anthocyanin vein & cellular variation (multiplied with vertexColors)
 * - normalMap: Sobel tangent-space map with curving palmate veins & velvet papillae micro-grain
 * - roughnessMap: velvety matte adaxial face with smoother rolled cuticle margins
 * - translucencyMap: delicate backlit rim margin glow (deep black core for rich inner-fold shadows)
 */
function createRosePetalMaps(size = 256) {
  if (typeof document === 'undefined') {
    return { albedoMap: null, normalMap: null, roughnessMap: null, translucencyMap: null }
  }
  const albedoCanvas = document.createElement('canvas')
  const normalCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  const transCanvas = document.createElement('canvas')
  for (const c of [albedoCanvas, normalCanvas, roughCanvas, transCanvas]) {
    c.width = size
    c.height = size
  }
  const aCtx = albedoCanvas.getContext('2d')
  const nCtx = normalCanvas.getContext('2d')
  const rCtx = roughCanvas.getContext('2d')
  const tCtx = transCanvas.getContext('2d')
  if (!aCtx || !nCtx || !rCtx || !tCtx) {
    return { albedoMap: null, normalMap: null, roughnessMap: null, translucencyMap: null }
  }

  const aImg = aCtx.createImageData(size, size)
  const nImg = nCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const tImg = tCtx.createImageData(size, size)
  const heightField = new Float32Array(size * size)

  for (let y = 0; y < size; y++) {
    const v = 1 - y / (size - 1)
    for (let x = 0; x < size; x++) {
      const u = (x / (size - 1)) * 2 - 1
      const absU = Math.abs(u)

      // Palmate diverging vascular veins fanning naturally from the petal claw (u=0, v=0)
      const spread = Math.atan2(u * 0.78, Math.max(0.06, v + 0.08))
      const warp = (fbm2D(u * 4.5 + 3.1, v * 4.5 + 7.2, 2) - 0.5) * 0.24
      const primaryVeins = Math.pow(0.5 + 0.5 * Math.cos((spread + warp) * 18.0), 4.5) * (1 - v * 0.35)
      const secondaryVeins = Math.pow(0.5 + 0.5 * Math.sin((spread * 2.1 - warp * 1.4) * 21.0), 3.0) * 0.42
      const crossFlute = Math.sin(u * Math.PI * 3.0 + v * 2.4) * 0.14 * smoothstepJS(0.35, 0.92, v)
      const papillae = hash2D(x * 0.93, y * 0.93) * 0.09 + fbm2D(u * 26.0, v * 26.0, 2) * 0.14

      const h = THREE.MathUtils.clamp(
        0.44 + primaryVeins * 0.26 + secondaryVeins * 0.14 + crossFlute + papillae * 0.22,
        0,
        1,
      )
      heightField[y * size + x] = h

      const idx = (y * size + x) * 4

      // Albedo: near-white neutral tint so deep vertexColors remain true while veins & organic mottle show cleanly
      const mottle = fbm2D(u * 5.2 + 11.4, v * 5.2 + 2.8, 3)
      const veinDarken = primaryVeins * 0.09 + secondaryVeins * 0.04
      const rimLift = smoothstepJS(0.72, 0.99, v) * 0.06 + smoothstepJS(0.74, 0.99, absU) * 0.04
      const baseLum = THREE.MathUtils.clamp(0.89 + (mottle - 0.5) * 0.09 - veinDarken + rimLift, 0.72, 1.0)
      aImg.data[idx] = Math.round(baseLum * 255)
      aImg.data[idx + 1] = Math.round(THREE.MathUtils.clamp(baseLum - veinDarken * 0.25, 0.65, 1.0) * 255)
      aImg.data[idx + 2] = Math.round(THREE.MathUtils.clamp(baseLum + rimLift * 0.25, 0.68, 1.0) * 255)
      aImg.data[idx + 3] = 255

      // Roughness: velvety matte body (0.76..0.86) softening slightly along outer rolled rim & veins (0.56)
      const rimSmooth = smoothstepJS(0.68, 0.98, Math.max(v, absU * 0.94)) * 0.18
      const roughVal = THREE.MathUtils.clamp(
        0.84 - rimSmooth - primaryVeins * 0.1 + (mottle - 0.5) * 0.08 + papillae * 0.06,
        0.48,
        0.92,
      )
      const rByte = Math.round(roughVal * 255)
      rImg.data[idx] = rByte
      rImg.data[idx + 1] = rByte
      rImg.data[idx + 2] = rByte
      rImg.data[idx + 3] = 255

      // Translucency/Emissive mask: strictly thin outer margins & fine upper veins; base & inner cup stay black
      const edgeMask = Math.max(
        smoothstepJS(0.68, 0.99, v),
        smoothstepJS(0.7, 0.99, absU) * smoothstepJS(0.28, 0.65, v),
      )
      const glow = THREE.MathUtils.clamp(edgeMask * (0.45 + primaryVeins * 0.45 + 0.15 * rimLift), 0, 1)
      tImg.data[idx] = Math.round(glow * 245)
      tImg.data[idx + 1] = Math.round(glow * 145)
      tImg.data[idx + 2] = Math.round(glow * 205)
      tImg.data[idx + 3] = 255
    }
  }

  // Sobel tangent-space normal pass
  const strength = 2.6
  for (let y = 0; y < size; y++) {
    const ym1 = Math.max(0, y - 1)
    const yp1 = Math.min(size - 1, y + 1)
    for (let x = 0; x < size; x++) {
      const xm1 = Math.max(0, x - 1)
      const xp1 = Math.min(size - 1, x + 1)
      const tl = heightField[ym1 * size + xm1]
      const tc = heightField[ym1 * size + x]
      const tr = heightField[ym1 * size + xp1]
      const ml = heightField[y * size + xm1]
      const mr = heightField[y * size + xp1]
      const bl = heightField[yp1 * size + xm1]
      const bc = heightField[yp1 * size + x]
      const br = heightField[yp1 * size + xp1]
      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl)
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr)
      let nx = -dx * strength
      let ny = dy * strength
      let nz = 1.0
      const inv = 1 / Math.hypot(nx, ny, nz)
      nx *= inv
      ny *= inv
      nz *= inv
      const idx = (y * size + x) * 4
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255)
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      nImg.data[idx + 3] = 255
    }
  }

  aCtx.putImageData(aImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)
  tCtx.putImageData(tImg, 0, 0)

  const albedoMap = new THREE.CanvasTexture(albedoCanvas)
  albedoMap.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.CanvasTexture(normalCanvas)
  const roughnessMap = new THREE.CanvasTexture(roughCanvas)
  const translucencyMap = new THREE.CanvasTexture(transCanvas)
  translucencyMap.colorSpace = THREE.SRGBColorSpace

  return { albedoMap, normalMap, roughnessMap, translucencyMap }
}

/**
 * Generates botanical compound rose leaf PBR maps (rich dark green + subtle plum margin tint,
 * crisp pinnate lateral veins & midrib normal relief, and waxy satin cuticle roughness).
 */
function createLeafMaps(size = 256) {
  if (typeof document === 'undefined') {
    return { albedoMap: null, normalMap: null, roughnessMap: null }
  }
  const aCanvas = document.createElement('canvas')
  const nCanvas = document.createElement('canvas')
  const rCanvas = document.createElement('canvas')
  for (const c of [aCanvas, nCanvas, rCanvas]) {
    c.width = size
    c.height = size
  }
  const aCtx = aCanvas.getContext('2d')
  const nCtx = nCanvas.getContext('2d')
  const rCtx = rCanvas.getContext('2d')
  if (!aCtx || !nCtx || !rCtx) {
    return { albedoMap: null, normalMap: null, roughnessMap: null }
  }

  const aImg = aCtx.createImageData(size, size)
  const nImg = nCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const hf = new Float32Array(size * size)

  for (let y = 0; y < size; y++) {
    const v = 1 - y / (size - 1)
    for (let x = 0; x < size; x++) {
      const u = (x / (size - 1)) * 2 - 1
      const absU = Math.abs(u)
      const midrib = Math.exp(-absU * absU * 260) * (1 - v * 0.25)

      // Pinnate lateral veins curving outward & upward from midrib
      const chevronV = v - absU * 0.42
      const lateralWave = Math.sin(chevronV * Math.PI * 14.0)
      const lateral = Math.pow(Math.max(0, lateralWave), 5.0) * smoothstepJS(0.03, 0.14, absU) * (1 - absU * 0.35)
      const micro = fbm2D(u * 14.0 + 4.1, v * 14.0 + 9.3, 3)

      const h = THREE.MathUtils.clamp(0.5 + midrib * 0.3 + lateral * 0.22 + (micro - 0.5) * 0.12, 0, 1)
      hf[y * size + x] = h

      const idx = (y * size + x) * 4
      const marginFlush = smoothstepJS(0.68, 0.98, absU) * 0.55
      const veinLight = midrib * 0.28 + lateral * 0.18
      const baseR = 32 + veinLight * 42 + marginFlush * 38 + (micro - 0.5) * 14
      const baseG = 72 + veinLight * 56 - marginFlush * 10 + (micro - 0.5) * 18
      const baseB = 56 + veinLight * 34 + marginFlush * 18 + (micro - 0.5) * 12

      aImg.data[idx] = Math.round(THREE.MathUtils.clamp(baseR, 14, 150))
      aImg.data[idx + 1] = Math.round(THREE.MathUtils.clamp(baseG, 24, 175))
      aImg.data[idx + 2] = Math.round(THREE.MathUtils.clamp(baseB, 20, 150))
      aImg.data[idx + 3] = 255

      // Rose leaves have a smooth, subtly waxy upper cuticle (roughness ~ 0.36..0.52)
      const rough = THREE.MathUtils.clamp(0.42 + lateral * 0.12 + midrib * 0.08 + (micro - 0.5) * 0.08, 0.3, 0.62)
      const rb = Math.round(rough * 255)
      rImg.data[idx] = rb
      rImg.data[idx + 1] = rb
      rImg.data[idx + 2] = rb
      rImg.data[idx + 3] = 255
    }
  }

  const strength = 2.8
  for (let y = 0; y < size; y++) {
    const ym1 = Math.max(0, y - 1)
    const yp1 = Math.min(size - 1, y + 1)
    for (let x = 0; x < size; x++) {
      const xm1 = Math.max(0, x - 1)
      const xp1 = Math.min(size - 1, x + 1)
      const dx =
        (hf[ym1 * size + xp1] + 2 * hf[y * size + xp1] + hf[yp1 * size + xp1]) -
        (hf[ym1 * size + xm1] + 2 * hf[y * size + xm1] + hf[yp1 * size + xm1])
      const dy =
        (hf[yp1 * size + xm1] + 2 * hf[yp1 * size + x] + hf[yp1 * size + xp1]) -
        (hf[ym1 * size + xm1] + 2 * hf[ym1 * size + x] + hf[ym1 * size + xp1])
      let nx = -dx * strength
      let ny = dy * strength
      let nz = 1.0
      const inv = 1 / Math.hypot(nx, ny, nz)
      nx *= inv
      ny *= inv
      nz *= inv
      const idx = (y * size + x) * 4
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255)
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      nImg.data[idx + 3] = 255
    }
  }

  aCtx.putImageData(aImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const albedoMap = new THREE.CanvasTexture(aCanvas)
  albedoMap.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.CanvasTexture(nCanvas)
  const roughnessMap = new THREE.CanvasTexture(rCanvas)

  return { albedoMap, normalMap, roughnessMap }
}

/**
 * Generates coordinated procedural crystal PBR maps without harsh repetitive stripes:
 * - albedoMap: subtle natural phantom zoning & delicate mineral wisps
 * - normalMap: irregular stepped quartz growth striations + faint conchoidal micro-etching
 * - roughnessMap: mirror-like polished main facets broken up by subtle striated micro-roughness
 */
function createCrystalMineralMaps(size = 256) {
  if (typeof document === 'undefined') {
    return { albedoMap: null, normalMap: null, roughnessMap: null }
  }
  const aCanvas = document.createElement('canvas')
  const nCanvas = document.createElement('canvas')
  const rCanvas = document.createElement('canvas')
  for (const c of [aCanvas, nCanvas, rCanvas]) {
    c.width = size
    c.height = size
  }
  const aCtx = aCanvas.getContext('2d')
  const nCtx = nCanvas.getContext('2d')
  const rCtx = rCanvas.getContext('2d')
  if (!aCtx || !nCtx || !rCtx) {
    return { albedoMap: null, normalMap: null, roughnessMap: null }
  }

  const aImg = aCtx.createImageData(size, size)
  const nImg = nCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const hf = new Float32Array(size * size)

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1)
    // Domain-warped non-periodic horizontal quartz growth ledges (irregular natural spacing)
    const ledge =
      Math.sin(v * Math.PI * 13.0 + fbm2D(2.1, v * 5.0, 2) * 2.4) * 0.45 +
      Math.cos(v * Math.PI * 29.0 + fbm2D(7.3, v * 9.0, 2) * 1.8) * 0.25
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1)
      const warp = fbm2D(u * 4.5 + 1.3, v * 4.5 + 8.7, 3)
      const micro = fbm2D(u * 18.0 + 5.2, v * 11.0 + 3.1, 2)
      const inclusion = smoothstepJS(0.68, 0.88, fbm2D(u * 6.5 + 12.1, v * 6.5 + 2.4, 3))

      const striation = THREE.MathUtils.clamp(0.5 + ledge * (0.14 + 0.14 * warp) + (micro - 0.5) * 0.12, 0, 1)
      hf[y * size + x] = striation

      const idx = (y * size + x) * 4

      // Albedo: near-neutral luminous mineral base with gentle smoky-mineral phantom inclusions
      const lum = THREE.MathUtils.clamp(0.92 + (warp - 0.5) * 0.12 - inclusion * 0.22 - (1 - v) * 0.08, 0.58, 1.0)
      aImg.data[idx] = Math.round(lum * 246)
      aImg.data[idx + 1] = Math.round(THREE.MathUtils.clamp(lum - inclusion * 0.04, 0.52, 1.0) * 242)
      aImg.data[idx + 2] = Math.round(THREE.MathUtils.clamp(lum + 0.03, 0.62, 1.0) * 255)
      aImg.data[idx + 3] = 255

      // Roughness: crisp glassy facets (0.09..0.18) with slightly rougher growth-ledge crevices (up to 0.36)
      const ledgeRough = Math.abs(ledge) * 0.12
      const baseRough = THREE.MathUtils.clamp(0.11 + ledgeRough + inclusion * 0.16 + (micro - 0.5) * 0.05, 0.07, 0.42)
      const rb = Math.round(baseRough * 255)
      rImg.data[idx] = rb
      rImg.data[idx + 1] = rb
      rImg.data[idx + 2] = rb
      rImg.data[idx + 3] = 255
    }
  }

  const strength = 1.45
  for (let y = 0; y < size; y++) {
    const ym1 = Math.max(0, y - 1)
    const yp1 = Math.min(size - 1, y + 1)
    for (let x = 0; x < size; x++) {
      const xm1 = Math.max(0, x - 1)
      const xp1 = Math.min(size - 1, x + 1)
      const dx =
        (hf[ym1 * size + xp1] + 2 * hf[y * size + xp1] + hf[yp1 * size + xp1]) -
        (hf[ym1 * size + xm1] + 2 * hf[y * size + xm1] + hf[yp1 * size + xm1])
      const dy =
        (hf[yp1 * size + xm1] + 2 * hf[yp1 * size + x] + hf[yp1 * size + xp1]) -
        (hf[ym1 * size + xm1] + 2 * hf[ym1 * size + x] + hf[ym1 * size + xp1])
      let nx = -dx * strength
      let ny = dy * strength
      let nz = 1.0
      const inv = 1 / Math.hypot(nx, ny, nz)
      nx *= inv
      ny *= inv
      nz *= inv
      const idx = (y * size + x) * 4
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255)
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      nImg.data[idx + 3] = 255
    }
  }

  aCtx.putImageData(aImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const albedoMap = new THREE.CanvasTexture(aCanvas)
  albedoMap.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.CanvasTexture(nCanvas)
  const roughnessMap = new THREE.CanvasTexture(rCanvas)

  return { albedoMap, normalMap, roughnessMap }
}

/**
 * Generates an organically sculpted, doubly-curved 3D rose petal BufferGeometry with:
 * - Cylindrical spiral wrapping around the rose core (-Z concave inward, +Z convex belly)
 * - Outward reflexed lip & scrolled corner quilling (+Z outward curl at upper margin)
 * - Subtle seed-driven asymmetry, delicate edge taper, and anthocyanin + cavity AO vertex colors
 */
function createSculptedPetalGeometry({
  width = 0.24,
  height = 0.30,
  wrapAngle = 0.78,
  cup = 0.065,
  reflexCurl = 0.065,
  cornerScroll = 0.028,
  spiralTwist = 0.026,
  ruffle = 0.014,
  thickness = 0.011,
  cavityDarken = 0.72,
  seed = 1.0,
  segU = 16,
  segV = 18,
}) {
  const cols = segU + 1
  const rows = segV + 1
  const baseFront = []
  const normalsTemp = []

  const wrapR = Math.max(0.055, (width * 0.5) / Math.max(0.28, wrapAngle))

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    // Broad obovate botanical rose petal profile: narrow claw at base, fullest around v=0.68, gracefully rounded top
    const lowerExpand = smoothstepJS(0.0, 0.64, v)
    const upperRound = v > 0.64 ? Math.cos(((v - 0.64) / 0.36) * (Math.PI * 0.44)) : 1.0
    const widthEnv = THREE.MathUtils.lerp(0.16, 1.0, Math.pow(lowerExpand, 0.72)) * upperRound

    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * 2 - 1
      const absU = Math.abs(u)
      const asym = Math.sin(u * 2.4 + v * 3.2 + seed * 3.7) * 0.008 * smoothstepJS(0.25, 0.95, v)

      // Cylindrical horizontal wrap around bud axis: flanks wrap inward (-Z), belly bulges outward (+Z)
      const theta = u * wrapAngle * widthEnv
      const xRaw = wrapR * Math.sin(theta) + spiralTwist * v * (1 - absU * 0.35) + asym * 0.7
      const wrapInwardZ = -wrapR * (1 - Math.cos(theta)) * (0.45 + 0.55 * smoothstepJS(0.1, 0.75, v))

      // Subtle apical cleft/point + organic marginal wave
      const tipArch = (1 - u * u * 0.16) * v
      const cleftDip = v > 0.74 ? Math.exp(-u * u * 18.0) * 0.016 * ((v - 0.74) / 0.26) : 0
      const marginWave =
        v > 0.65
          ? Math.sin(u * Math.PI * 2.3 + seed * 1.9) * ruffle * ((v - 0.65) / 0.35)
          : 0
      const y = (tipArch - cleftDip) * height + marginWave

      // Cupped mid-belly (+Z convex outer) + outward reflexed lip curl (+Z) + scrolled upper corners
      const bellyZ = (1 - u * u * 0.62) * Math.sin(v * Math.PI * 0.84) * cup
      const reflexT = Math.max(0, (v - 0.58) / 0.42)
      const reflexZ = Math.pow(reflexT, 1.75) * reflexCurl * (0.65 + 0.35 * Math.cos(u * Math.PI * 0.35))
      const cornerCurlT = Math.max(0, (v - 0.64) / 0.36) * smoothstepJS(0.25, 0.95, absU)
      const cornerZ = Math.pow(cornerCurlT, 1.45) * cornerScroll
      const imbricateZ = u * spiralTwist * v * 0.85

      const z = wrapInwardZ + bellyZ + reflexZ + cornerZ + imbricateZ + asym

      baseFront.push(new THREE.Vector3(xRaw, y, z))
    }
  }

  for (let iv = 0; iv <= segV; iv++) {
    for (let iu = 0; iu <= segU; iu++) {
      const left = baseFront[iv * cols + Math.max(0, iu - 1)]
      const right = baseFront[iv * cols + Math.min(segU, iu + 1)]
      const down = baseFront[Math.max(0, iv - 1) * cols + iu]
      const up = baseFront[Math.min(segV, iv + 1) * cols + iu]
      const du = new THREE.Vector3().subVectors(right, left)
      const dv = new THREE.Vector3().subVectors(up, down)
      const n = new THREE.Vector3().crossVectors(du, dv).normalize()
      if (n.lengthSq() < 0.0001) n.set(0, 0, 1)
      normalsTemp.push(n)
    }
  }

  const totalPerSide = cols * rows
  const positions = []
  const colors = []
  const uvs = []
  const indices = []

  // Rich botanical crimson-magenta-to-blush anthocyanin palette scaled per tier cavity occlusion
  const deepHeart = new THREE.Color('#470823')
  const carmineRose = new THREE.Color('#9c1b52')
  const petalPink = new THREE.Color('#de5f99')
  const blushMargin = new THREE.Color('#f7bedf')
  const cMix = new THREE.Color()

  const emitVertex = (sideSign, iu, iv) => {
    const idx = iv * cols + iu
    const p = baseFront[idx]
    const n = normalsTemp[idx]
    const u = (iu / segU) * 2 - 1
    const v = iv / segV
    const absU = Math.abs(u)

    // Delicate taper toward the petal rim so edges read razor-thin like real rose tissue
    const rimTaper = Math.max(0.14, (1 - absU * 0.58) * (1 - Math.max(0, v - 0.55) * 0.72))
    const offset = sideSign * thickness * 0.5 * rimTaper

    positions.push(p.x + n.x * offset, p.y + n.y * offset, p.z + n.z * offset)
    uvs.push(iu / segU, v)

    if (v < 0.34) {
      cMix.copy(deepHeart).lerp(carmineRose, v / 0.34)
    } else if (v < 0.76) {
      cMix.copy(carmineRose).lerp(petalPink, (v - 0.34) / 0.42)
    } else {
      cMix.copy(petalPink).lerp(blushMargin, ((v - 0.76) / 0.24) * (0.45 + 0.55 * absU))
    }

    // Subtle pocket AO at lower base & inner spiral side + tier depth darkening
    const pocketAO = THREE.MathUtils.lerp(cavityDarken, 1.0, smoothstepJS(0.06, 0.72, v))
    const backWarm = sideSign < 0 ? 0.94 : 1.0
    cMix.multiplyScalar(pocketAO * backWarm)

    colors.push(cMix.r, cMix.g, cMix.b)
  }

  for (let iv = 0; iv <= segV; iv++) {
    for (let iu = 0; iu <= segU; iu++) {
      emitVertex(1, iu, iv)
    }
  }
  for (let iv = 0; iv <= segV; iv++) {
    for (let iu = 0; iu <= segU; iu++) {
      emitVertex(-1, iu, iv)
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu
      const b = a + 1
      const c = (iv + 1) * cols + iu
      const d = c + 1
      indices.push(a, b, d, a, d, c)

      const ba = totalPerSide + a
      const bb = totalPerSide + b
      const bc = totalPerSide + c
      const bd = totalPerSide + d
      indices.push(ba, bd, bb, ba, bc, bd)
    }
  }

  const stitchEdge = (a0, a1) => {
    const b0 = totalPerSide + a0
    const b1 = totalPerSide + a1
    indices.push(a0, b0, b1, a0, b1, a1)
  }
  for (let iu = 0; iu < segU; iu++) {
    stitchEdge(iu + 1, iu)
    const topStart = segV * cols
    stitchEdge(topStart + iu, topStart + iu + 1)
  }
  for (let iv = 0; iv < segV; iv++) {
    stitchEdge((iv + 1) * cols, iv * cols)
    stitchEdge(iv * cols + segU, (iv + 1) * cols + segU)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Generates a curved lanceolate calyx sepal with broad cupping base and sinuous pointed tip.
 */
function createSepalGeometry(seed = 1.0) {
  const segU = 6
  const segV = 12
  const cols = segU + 1
  const rows = segV + 1
  const pts = []
  const uvs = []
  const thickness = 0.009

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    // Broad base cupping the receptacle, tapering cleanly to an acuminate foliaceous tip
    const widthEnv = (1 - Math.pow(v, 0.92)) * (0.048 + Math.sin(v * Math.PI) * 0.014) + 0.003
    const fringe = v > 0.35 && v < 0.78 ? Math.sin(v * Math.PI * 6 + seed) * 0.005 : 0
    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * 2 - 1
      const x = u * (widthEnv + fringe * Math.abs(u)) + Math.sin(v * 3.1 + seed) * 0.008 * v
      const y = v * 0.22
      const arch = Math.pow(v, 1.5) * 0.095 - (1 - u * u) * 0.016 * (1 - v * 0.6)
      pts.push(new THREE.Vector3(x, y, arch))
      uvs.push(iu / segU, v)
    }
  }

  const positions = []
  const uvArr = []
  const indices = []
  const totalSide = cols * rows
  for (let s = 1; s >= -1; s -= 2) {
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV
      const tScale = Math.max(0.18, 1 - v * 0.78)
      for (let iu = 0; iu <= segU; iu++) {
        const i = iv * cols + iu
        const p = pts[i]
        positions.push(p.x, p.y, p.z + s * thickness * 0.5 * tScale)
        uvArr.push(uvs[i * 2], uvs[i * 2 + 1])
      }
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu
      const b = a + 1
      const c = (iv + 1) * cols + iu
      const d = c + 1
      indices.push(a, b, d, a, d, c)
      const ba = totalSide + a
      const bb = totalSide + b
      const bc = totalSide + c
      const bd = totalSide + d
      indices.push(ba, bd, bb, ba, bc, bd)
    }
  }
  const stitchEdge = (a0, a1) => {
    const b0 = totalSide + a0
    const b1 = totalSide + a1
    indices.push(a0, b0, b1, a0, b1, a1)
  }
  for (let iu = 0; iu < segU; iu++) {
    stitchEdge(iu + 1, iu)
    const topStart = segV * cols
    stitchEdge(topStart + iu, topStart + iu + 1)
  }
  for (let iv = 0; iv < segV; iv++) {
    stitchEdge((iv + 1) * cols, iv * cols)
    stitchEdge(iv * cols + segU, (iv + 1) * cols + segU)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Generates an urn-shaped botanical receptacle / rose hip seamlessly joining stem to calyx.
 */
function createReceptacleGeometry() {
  const profile = [
    new THREE.Vector2(0.022, -0.14),
    new THREE.Vector2(0.028, -0.115),
    new THREE.Vector2(0.056, -0.082),
    new THREE.Vector2(0.072, -0.052),
    new THREE.Vector2(0.068, -0.026),
    new THREE.Vector2(0.044, -0.008),
    new THREE.Vector2(0.0, -0.005),
  ]
  const geo = new THREE.LatheGeometry(profile, 20)
  geo.computeVertexNormals()
  return geo
}

/**
 * Generates a curved sickle-shaped botanical rose prickle (thorn) rather than a stiff cone.
 */
function createCurvedThornGeometry() {
  const rings = 7
  const radSegs = 6
  const positions = []
  const indices = []

  for (let i = 0; i <= rings; i++) {
    const t = i / rings
    const rx = (1 - t * 0.92) * 0.011
    const rz = (1 - t * 0.92) * 0.018 * (1 + (1 - t) * 0.35)
    const cy = -Math.pow(t, 1.85) * 0.019
    const cz = t * 0.044
    for (let j = 0; j < radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2
      positions.push(Math.cos(ang) * rx, cy + Math.sin(ang) * rz, cz)
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radSegs; j++) {
      const nextJ = (j + 1) % radSegs
      const a = i * radSegs + j
      const b = i * radSegs + nextJ
      const c = (i + 1) * radSegs + j
      const d = (i + 1) * radSegs + nextJ
      indices.push(a, c, d, a, d, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Creates a closed, double-sided sculpted serrated 3D rose leaflet with midrib V-channel and arch.
 */
function createSculptedLeafGeometry(length = 0.28, width = 0.145) {
  const segU = 10
  const segV = 14
  const cols = segU + 1
  const rows = segV + 1
  const pts = []
  const uvs = []
  const thickness = 0.008

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    const serration = 1 + (v > 0.16 && v < 0.93 ? Math.sin(v * Math.PI * 14) * 0.085 : 0)
    const env = Math.sin(Math.pow(v, 0.85) * Math.PI) * Math.pow(1 - v * 0.22, 0.55) * serration
    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * 2 - 1
      const x = u * (width * 0.5) * env
      const y = v * length
      const vCrease = Math.abs(u) * 0.022 * env
      const arch = -Math.pow(v, 1.6) * 0.072
      pts.push(new THREE.Vector3(x, y, arch + vCrease))
      uvs.push(iu / segU, v)
    }
  }

  const positions = []
  const uvArr = []
  const indices = []
  const totalSide = cols * rows
  for (let s = 1; s >= -1; s -= 2) {
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV
      const tScale = Math.max(0.2, 1 - v * 0.65)
      for (let iu = 0; iu <= segU; iu++) {
        const i = iv * cols + iu
        const p = pts[i]
        positions.push(p.x, p.y, p.z + s * thickness * 0.5 * tScale)
        uvArr.push(uvs[i * 2], uvs[i * 2 + 1])
      }
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu
      const b = a + 1
      const c = (iv + 1) * cols + iu
      const d = c + 1
      indices.push(a, b, d, a, d, c)
      const ba = totalSide + a
      const bb = totalSide + b
      const bc = totalSide + c
      const bd = totalSide + d
      indices.push(ba, bd, bb, ba, bc, bd)
    }
  }
  const stitchEdge = (a0, a1) => {
    const b0 = totalSide + a0
    const b1 = totalSide + a1
    indices.push(a0, b0, b1, a0, b1, a1)
  }
  for (let iu = 0; iu < segU; iu++) {
    stitchEdge(iu + 1, iu)
    const topStart = segV * cols
    stitchEdge(topStart + iu, topStart + iu + 1)
  }
  for (let iv = 0; iv < segV; iv++) {
    stitchEdge((iv + 1) * cols, iv * cols)
    stitchEdge(iv * cols + segU, (iv + 1) * cols + segU)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a single chamfered, irregularly faceted crystal point into target position/color/uv arrays.
 * Uses true narrow vertical arris bevel strips + rhombohedral termination bevel collar so
 * chamfered edges catch sharp specular highlights without uniform hexagonal monotony.
 */
function appendFacetedCrystalPoint({
  positions,
  colors,
  uvs,
  sp,
  scale,
  seed,
  baseTint,
  midTint,
  tipTint,
  inclusionScale = 1.0,
}) {
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...sp.rot))
  m.compose(
    new THREE.Vector3(sp.off[0] * scale, sp.off[1] * scale, sp.off[2] * scale),
    q,
    new THREE.Vector3(scale, scale, scale),
  )

  const sides = sp.sides || 6
  const corners = []
  for (let i = 0; i < sides; i++) {
    const baseAngle = (i / sides) * Math.PI * 2
    // Alternating broad r and narrow z quartz face habit + subtle deterministic asymmetry
    const angleJitter = Math.sin(i * 4.7 + seed) * (0.28 / sides)
    const rAsym = 0.78 + 0.34 * (0.5 + 0.5 * Math.sin(i * 3.1 + seed * 1.7))
    corners.push({
      ang: baseAngle + angleJitter,
      rAsym,
      hyBias: Math.sin(i * 5.3 + seed * 2.1) * 0.032,
    })
  }

  // Generate 2 verts per corner (left & right chamfer edges) so every vertical edge has a crisp bevel facet
  const chamferHalf = 0.065
  const baseRing = []
  const shoulderRing = []
  const bevelRing = []

  const taper = sp.taper ?? 0.94
  const bevelDrop = sp.tip * 0.28
  const bevelInset = 0.74

  for (let i = 0; i < sides; i++) {
    const c = corners[i]
    const prev = corners[(i - 1 + sides) % sides]
    const next = corners[(i + 1) % sides]
    const nextAng = i === sides - 1 ? next.ang + Math.PI * 2 : next.ang
    const prevAng = i === 0 ? prev.ang - Math.PI * 2 : prev.ang

    const angA = THREE.MathUtils.lerp(c.ang, prevAng, chamferHalf)
    const angB = THREE.MathUtils.lerp(c.ang, nextAng, chamferHalf)

    const rb = sp.r * 0.88 * c.rAsym * inclusionScale
    const rs = sp.r * taper * c.rAsym * inclusionScale
    const rbev = rs * bevelInset

    const yBase = -sp.h * 0.36
    const yShoulder = (sp.h + c.hyBias * sp.h) * (0.85 + 0.15 * inclusionScale)
    const yBevel = yShoulder + bevelDrop

    for (const ang of [angA, angB]) {
      baseRing.push(new THREE.Vector3(Math.cos(ang) * rb, yBase, Math.sin(ang) * rb).applyMatrix4(m))
      shoulderRing.push(new THREE.Vector3(Math.cos(ang) * rs, yShoulder, Math.sin(ang) * rs).applyMatrix4(m))
      bevelRing.push(new THREE.Vector3(Math.cos(ang) * rbev, yBevel, Math.sin(ang) * rbev).applyMatrix4(m))
    }
  }

  const bottomCenter = new THREE.Vector3(0, -sp.h * 0.44, 0).applyMatrix4(m)
  const apexOffset = sp.apexOff || [sp.r * 0.14, 0, -sp.r * 0.1]
  const apex = new THREE.Vector3(
    apexOffset[0] * inclusionScale,
    sp.h + sp.tip * inclusionScale,
    apexOffset[2] * inclusionScale,
  ).applyMatrix4(m)

  const pushTri = (a, b, c, ca, cb, cc, ua, ub, uc) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b)
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1])
  }

  const totalVerts = sides * 2
  const darkSide = new THREE.Color()
  const cBase = new THREE.Color()
  const cMid = new THREE.Color()
  const cBev = new THREE.Color()
  const cTip = new THREE.Color()

  for (let k = 0; k < totalVerts; k++) {
    const next = (k + 1) % totalVerts
    const isChamfer = k % 2 === 0
    const u0 = k / totalVerts
    const u1 = (k + 1) / totalVerts
    // Subtle mineral zoning modulation across faces + smoky base root
    const faceShade = isChamfer ? 1.06 : 0.92 + 0.14 * Math.sin(k * 2.7 + seed)
    cBase.copy(baseTint).multiplyScalar(faceShade * 0.78)
    cMid.copy(midTint).multiplyScalar(faceShade)
    cBev.copy(midTint).lerp(tipTint, 0.58).multiplyScalar(Math.min(1.12, faceShade * 1.04))
    cTip.copy(tipTint)
    darkSide.copy(baseTint).multiplyScalar(0.62)

    // Prism shaft quad
    pushTri(baseRing[k], baseRing[next], shoulderRing[next], cBase, cBase, cMid, [u0, 0], [u1, 0], [u1, 0.68])
    pushTri(baseRing[k], shoulderRing[next], shoulderRing[k], cBase, cMid, cMid, [u0, 0], [u1, 0.68], [u0, 0.68])

    // Rhombohedral bevel shoulder collar quad
    pushTri(shoulderRing[k], shoulderRing[next], bevelRing[next], cMid, cMid, cBev, [u0, 0.68], [u1, 0.68], [u1, 0.84])
    pushTri(shoulderRing[k], bevelRing[next], bevelRing[k], cMid, cBev, cBev, [u0, 0.68], [u1, 0.84], [u0, 0.84])

    // Tapered asymmetric crown termination face
    pushTri(bevelRing[k], bevelRing[next], apex, cBev, cBev, cTip, [u0, 0.84], [u1, 0.84], [(u0 + u1) * 0.5, 1])

    // Base cap
    pushTri(bottomCenter, baseRing[next], baseRing[k], darkSide, cBase, cBase, [0.5, 0], [u1, 0], [u0, 0])
  }
}

/**
 * Generates an organic faceted mineral crystal cluster (`crystalGeo`), nested smoky-phantom
 * internal inclusion geometry (`inclusionGeo`), and craggy multi-shelf host matrix (`baseGeo`).
 */
function createCrystalGeodeGeometry(scale = 1.0, variant = 'amethyst') {
  const spireSpecs =
    variant === 'amethyst'
      ? [
        // Regal Cathedral Amethyst cluster: 1 tall asymmetrical hero point + 5 secondary + 3 basal drusy buds
        { r: 0.084, h: 0.41, tip: 0.16, sides: 6, taper: 0.9, rot: [0.06, 0.14, -0.07], off: [0, 0.02, 0] },
        { r: 0.066, h: 0.27, tip: 0.125, sides: 5, taper: 0.94, rot: [0.3, 0.88, -0.36], off: [0.078, -0.02, 0.044] },
        { r: 0.056, h: 0.23, tip: 0.1, sides: 7, taper: 0.92, rot: [-0.34, -0.58, 0.4], off: [-0.072, -0.03, -0.036] },
        { r: 0.048, h: 0.18, tip: 0.09, sides: 6, taper: 0.86, rot: [0.42, -1.18, -0.22], off: [0.042, -0.045, -0.07] },
        { r: 0.042, h: 0.15, tip: 0.074, sides: 5, taper: 0.9, rot: [-0.26, 1.42, 0.48], off: [-0.058, -0.052, 0.064] },
        { r: 0.036, h: 0.135, tip: 0.068, sides: 6, taper: 0.84, rot: [0.48, 0.25, 0.42], off: [-0.02, -0.06, 0.082] },
        { r: 0.028, h: 0.09, tip: 0.05, sides: 5, taper: 0.88, rot: [-0.52, 0.55, -0.35], off: [0.092, -0.072, -0.024] },
        { r: 0.025, h: 0.082, tip: 0.046, sides: 6, taper: 0.85, rot: [0.58, -0.45, -0.46], off: [0.022, -0.076, 0.095] },
        { r: 0.024, h: 0.076, tip: 0.044, sides: 5, taper: 0.86, rot: [-0.46, -1.35, 0.44], off: [-0.088, -0.078, 0.014] },
      ]
      : variant === 'lavender'
        ? [
          // Radiating twin-crown Lavender Quartz spray
          { r: 0.078, h: 0.36, tip: 0.15, sides: 6, taper: 0.92, rot: [-0.08, 0.24, 0.1], off: [-0.015, 0.01, 0] },
          { r: 0.068, h: 0.31, tip: 0.135, sides: 7, taper: 0.9, rot: [0.16, -0.48, -0.26], off: [0.042, -0.005, 0.022] },
          { r: 0.056, h: 0.22, tip: 0.105, sides: 5, taper: 0.94, rot: [-0.28, 0.95, 0.42], off: [-0.074, -0.025, 0.05] },
          { r: 0.05, h: 0.19, tip: 0.092, sides: 6, taper: 0.88, rot: [0.36, -0.62, -0.36], off: [0.07, -0.036, -0.044] },
          { r: 0.042, h: 0.15, tip: 0.074, sides: 5, taper: 0.92, rot: [0.28, 1.35, 0.3], off: [-0.034, -0.05, -0.066] },
          { r: 0.036, h: 0.125, tip: 0.066, sides: 6, taper: 0.86, rot: [-0.4, -1.08, -0.38], off: [0.056, -0.056, 0.058] },
          { r: 0.028, h: 0.095, tip: 0.052, sides: 5, taper: 0.88, rot: [0.54, 0.18, 0.44], off: [-0.086, -0.074, -0.02] },
          { r: 0.024, h: 0.08, tip: 0.045, sides: 6, taper: 0.84, rot: [-0.48, 0.8, -0.44], off: [0.018, -0.076, -0.088] },
        ]
        : [
          // Elestial Smoky-Moonlight Quartz cluster: stepped twin spire + angular mineral splinters
          { r: 0.078, h: 0.37, tip: 0.165, sides: 7, taper: 0.88, rot: [0.05, -0.18, 0.06], off: [0, 0.015, 0] },
          { r: 0.056, h: 0.28, tip: 0.12, sides: 6, taper: 0.93, rot: [0.08, -0.22, -0.09], off: [0.054, -0.01, -0.022] },
          { r: 0.056, h: 0.22, tip: 0.1, sides: 5, taper: 0.9, rot: [0.36, -0.82, 0.38], off: [0.062, -0.028, -0.052] },
          { r: 0.05, h: 0.19, tip: 0.088, sides: 6, taper: 0.92, rot: [-0.32, 0.65, -0.4], off: [-0.068, -0.03, 0.042] },
          { r: 0.042, h: 0.145, tip: 0.074, sides: 5, taper: 0.86, rot: [-0.42, 1.12, 0.26], off: [-0.04, -0.05, -0.06] },
          { r: 0.036, h: 0.128, tip: 0.064, sides: 6, taper: 0.9, rot: [0.26, 1.44, -0.44], off: [0.06, -0.054, 0.054] },
          { r: 0.029, h: 0.096, tip: 0.052, sides: 5, taper: 0.84, rot: [-0.52, -0.36, 0.48], off: [-0.088, -0.072, -0.012] },
          { r: 0.024, h: 0.082, tip: 0.046, sides: 6, taper: 0.86, rot: [0.54, 0.48, 0.34], off: [-0.016, -0.076, 0.088] },
        ]

  const toneSet =
    variant === 'amethyst'
      ? {
        base: new THREE.Color('#27124a'),
        mid: new THREE.Color('#6b3fc2'),
        tip: new THREE.Color('#d2baff'),
        incBase: new THREE.Color('#130728'),
        incMid: new THREE.Color('#341969'),
        incTip: new THREE.Color('#6945b0'),
      }
      : variant === 'lavender'
        ? {
          base: new THREE.Color('#34235c'),
          mid: new THREE.Color('#8a6fd4'),
          tip: new THREE.Color('#e8ddff'),
          incBase: new THREE.Color('#1a1036'),
          incMid: new THREE.Color('#4a3488'),
          incTip: new THREE.Color('#8e75cc'),
        }
        : {
          base: new THREE.Color('#363c5e'),
          mid: new THREE.Color('#8f9bc7'),
          tip: new THREE.Color('#eef2ff'),
          incBase: new THREE.Color('#191e36'),
          incMid: new THREE.Color('#465078'),
          incTip: new THREE.Color('#8c98c2'),
        }

  const positions = []
  const colors = []
  const uvs = []

  const incPositions = []
  const incColors = []
  const incUvs = []

  for (let i = 0; i < spireSpecs.length; i++) {
    const sp = spireSpecs[i]
    const seed = i * 3.7 + variant.length * 1.9
    appendFacetedCrystalPoint({
      positions,
      colors,
      uvs,
      sp,
      scale,
      seed,
      baseTint: toneSet.base,
      midTint: toneSet.mid,
      tipTint: toneSet.tip,
      inclusionScale: 1.0,
    })
    // Nested phantom / smoky mineral inclusion lattice inside primary crystal points only
    if (i < 5) {
      appendFacetedCrystalPoint({
        positions: incPositions,
        colors: incColors,
        uvs: incUvs,
        sp,
        scale: scale * 0.56,
        seed: seed + 5.1,
        baseTint: toneSet.incBase,
        midTint: toneSet.incMid,
        tipTint: toneSet.incTip,
        inclusionScale: 0.92,
      })
    }
  }

  const crystalGeo = new THREE.BufferGeometry()
  crystalGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  crystalGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  crystalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  crystalGeo.computeVertexNormals()

  const inclusionGeo = new THREE.BufferGeometry()
  inclusionGeo.setAttribute('position', new THREE.Float32BufferAttribute(incPositions, 3))
  inclusionGeo.setAttribute('color', new THREE.Float32BufferAttribute(incColors, 3))
  inclusionGeo.setAttribute('uv', new THREE.Float32BufferAttribute(incUvs, 2))
  inclusionGeo.computeVertexNormals()

  // Craggy faceted bedrock matrix with cleavage planes & vertex AO (never a uniform sphere/dodecahedron)
  const rawBase = new THREE.IcosahedronGeometry(0.165 * scale, 2)
  const baseGeo = rawBase.toNonIndexed()
  rawBase.dispose()

  const bPos = baseGeo.attributes.position
  const bCols = new Float32Array(bPos.count * 3)
  const cleaveDirs = [
    new THREE.Vector3(0.75, 0.52, 0.4).normalize(),
    new THREE.Vector3(-0.68, 0.58, -0.45).normalize(),
    new THREE.Vector3(0.24, -0.82, 0.52).normalize(),
  ]
  const tmpV = new THREE.Vector3()
  const rockDark = new THREE.Color('#130e24')
  const rockLit = new THREE.Color('#342a52')
  const rockMix = new THREE.Color()

  for (let i = 0; i < bPos.count; i++) {
    tmpV.set(bPos.getX(i), bPos.getY(i), bPos.getZ(i))
    const dir = tmpV.clone().normalize()
    const ridge = Math.abs(Math.sin(dir.x * 7.2 + dir.z * 5.8 + variant.length)) * 0.16
    const n = fbm2D(dir.x * 3.8 + 4.1, dir.z * 3.8 + dir.y * 2.7 + variant.length, 3)
    let rMult = 0.88 + (n - 0.5) * 0.36 + ridge * 0.42
    for (const cDir of cleaveDirs) {
      const d = dir.dot(cDir)
      if (d > 0.48) rMult -= (d - 0.48) * 0.42
    }
    const sx = tmpV.x * rMult * 1.24
    const sy = tmpV.y * rMult * 0.58 - 0.118 * scale
    const sz = tmpV.z * rMult * 1.18
    bPos.setXYZ(i, sx, sy, sz)

    const ao = THREE.MathUtils.clamp(0.45 + (rMult - 0.72) * 1.15 + Math.max(0, dir.y) * 0.25, 0.25, 1.0)
    rockMix.copy(rockDark).lerp(rockLit, ao)
    bCols[i * 3] = rockMix.r
    bCols[i * 3 + 1] = rockMix.g
    bCols[i * 3 + 2] = rockMix.b
  }
  baseGeo.setAttribute('color', new THREE.BufferAttribute(bCols, 3))
  baseGeo.computeVertexNormals()

  return { crystalGeo, inclusionGeo, baseGeo }
}

function createMiniPetalTexture() {
  if (typeof document === 'undefined') return null
  const size = 96
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const cx = size * 0.5
    const cy = size * 0.52
    ctx.translate(cx, cy)
    ctx.rotate(-0.28)
    // Delicate asymmetric rose micro-petal silhouette rather than a round dot
    ctx.beginPath()
    ctx.moveTo(0, size * 0.3)
    ctx.bezierCurveTo(-size * 0.24, size * 0.16, -size * 0.27, -size * 0.22, -size * 0.04, -size * 0.31)
    ctx.quadraticCurveTo(0, -size * 0.26, size * 0.05, -size * 0.31)
    ctx.bezierCurveTo(size * 0.25, -size * 0.21, size * 0.23, size * 0.17, 0, size * 0.3)
    ctx.closePath()

    const grad = ctx.createRadialGradient(0, -size * 0.04, 2, 0, 0, size * 0.34)
    grad.addColorStop(0.0, 'rgba(255, 224, 242, 0.92)')
    grad.addColorStop(0.5, 'rgba(240, 134, 194, 0.72)')
    grad.addColorStop(0.88, 'rgba(186, 86, 152, 0.24)')
    grad.addColorStop(1.0, 'rgba(155, 70, 140, 0.0)')
    ctx.fillStyle = grad
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createSparkleTexture() {
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size / 2
    const grad = ctx.createRadialGradient(c, c, 0.5, c, c, c)
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)')
    grad.addColorStop(0.24, 'rgba(248, 220, 255, 0.8)')
    grad.addColorStop(0.62, 'rgba(184, 149, 255, 0.2)')
    grad.addColorStop(1.0, 'rgba(23, 16, 45, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const CRYSTAL_PALETTE = {
  amethyst: {
    color: '#c9b4ff',
    emissive: '#1e0b42',
    specular: '#e4d6ff',
    sheen: '#9d6ef5',
    core: '#c29eff',
    restRot: [0.16, -0.34, -0.09],
  },
  lavender: {
    color: '#dcd2ff',
    emissive: '#221445',
    specular: '#eff2ff',
    sheen: '#b99cff',
    core: '#e5d8ff',
    restRot: [0.14, 0.42, 0.11],
  },
  starlight: {
    color: '#dde5ff',
    emissive: '#18203c',
    specular: '#ffffff',
    sheen: '#c4d2ff',
    core: '#e8efff',
    restRot: [0.18, 0.28, -0.08],
  },
}

const GOLDEN_ANGLE = 2.39996323

/**
 * 31 phyllotactically arranged rose petals across 5 morphological zones forming
 * a tightly coiled high-centered heart bud surrounded by cupped, reflexed outer petals.
 */
const ROSE_PETAL_TIERS = Array.from({ length: 31 }, (_, i) => {
  const jitterA = Math.sin(i * 12.9898 + 1.7) * 0.065
  const jitterS = Math.cos(i * 7.233 + 0.9) * 0.025
  const jitterT = Math.sin(i * 5.41 + 2.1) * 0.018
  const roll = Math.sin(i * 9.17 + 0.4) * 0.045

  if (i < 5) {
    const k = i
    return {
      zone: 0,
      variant: 0,
      angle: i * GOLDEN_ANGLE + 0.15 + jitterA * 0.5,
      scale: 0.6 + k * 0.03 + jitterS * 0.5,
      radius: 0.01 + k * 0.0038,
      y: 0.032 - k * 0.004,
      restTilt: -0.22 + k * 0.032 + jitterT * 0.4,
      openDelta: 0.24 + k * 0.024,
      roll,
    }
  }
  if (i < 11) {
    const k = i - 5
    return {
      zone: 1,
      variant: k % 2 === 0 ? 1 : 2,
      angle: i * GOLDEN_ANGLE + 0.15 + jitterA * 0.7,
      scale: 0.76 + k * 0.026 + jitterS,
      radius: 0.028 + k * 0.0038,
      y: 0.012 - k * 0.003,
      restTilt: -0.02 + k * 0.028 + jitterT,
      openDelta: 0.34 + k * 0.018,
      roll,
    }
  }
  if (i < 18) {
    const k = i - 11
    return {
      zone: 2,
      variant: k % 2 === 0 ? 3 : 4,
      angle: i * GOLDEN_ANGLE + 0.15 + jitterA,
      scale: 0.91 + k * 0.018 + jitterS,
      radius: 0.048 + k * 0.0035,
      y: -0.005 - k * 0.0024,
      restTilt: 0.16 + k * 0.024 + jitterT,
      openDelta: 0.42 + k * 0.015,
      roll,
    }
  }
  if (i < 25) {
    const k = i - 18
    return {
      zone: 3,
      variant: 5,
      angle: i * GOLDEN_ANGLE + 0.15 + jitterA,
      scale: 1.02 + k * 0.015 + jitterS,
      radius: 0.068 + k * 0.003,
      y: -0.022 - k * 0.002,
      restTilt: 0.33 + k * 0.022 + jitterT,
      openDelta: 0.44 + k * 0.014,
      roll,
    }
  }
  const k = i - 25
  return {
    zone: 4,
    variant: 6,
    angle: i * GOLDEN_ANGLE + 0.15 + jitterA,
    scale: 1.1 + k * 0.013 + jitterS,
    radius: 0.084 + k * 0.0026,
    y: -0.036 - k * 0.002,
    restTilt: 0.49 + k * 0.024 + jitterT,
    openDelta: 0.38 + k * 0.014,
    roll,
  }
})

/**
 * Generates a smoothly tapered 3D botanical cane/petiole along a CatmullRomCurve3.
 */
function createTaperedCurveGeometry(curve, tubularSegments = 20, radialSegments = 8, rStart = 0.023, rEnd = 0.015) {
  const frames = curve.computeFrenetFrames(tubularSegments, false)
  const positions = []
  const normals = []
  const uvs = []
  const indices = []
  const P = new THREE.Vector3()
  const N = new THREE.Vector3()
  const vertex = new THREE.Vector3()

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments
    curve.getPointAt(t, P)
    const nVec = frames.normals[i]
    const bVec = frames.binormals[i]
    const radius = THREE.MathUtils.lerp(rStart, rEnd, t)

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2
      const sin = Math.sin(v)
      const cos = -Math.cos(v)
      N.x = cos * nVec.x + sin * bVec.x
      N.y = cos * nVec.y + sin * bVec.y
      N.z = cos * nVec.z + sin * bVec.z
      N.normalize()
      normals.push(N.x, N.y, N.z)

      vertex.x = P.x + radius * N.x
      vertex.y = P.y + radius * N.y
      vertex.z = P.z + radius * N.z
      positions.push(vertex.x, vertex.y, vertex.z)
      uvs.push(i / tubularSegments, j / radialSegments)
    }
  }

  for (let j = 1; j <= tubularSegments; j++) {
    for (let i = 1; i <= radialSegments; i++) {
      const a = (radialSegments + 1) * (j - 1) + (i - 1)
      const b = (radialSegments + 1) * j + (i - 1)
      const c = (radialSegments + 1) * j + i
      const d = (radialSegments + 1) * (j - 1) + i
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

const SPARK_VERTEX = `
  attribute float aSize;
  attribute float aSeed;
  uniform float uMix;
  uniform float uTime;
  varying float vAlpha;
  void main() {
    float wave = mod(uTime * 0.28 + aSeed, 1.0);
    vec3 p = position;
    p.y += wave * 0.56 * uMix;
    p.x += sin(uTime * 1.15 + aSeed * 12.0) * 0.068 * uMix;
    p.z += cos(uTime * 0.98 + aSeed * 9.0) * 0.068 * uMix;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float env = sin(wave * 3.14159265);
    vAlpha = uMix * env * 0.72;
    gl_PointSize = max(1.0, aSize * (155.0 / max(1.5, -mvPos.z)));
    gl_Position = projectionMatrix * mvPos;
  }
`

const SPARK_FRAGMENT = `
  uniform sampler2D uTex;
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(uColor, t.a * vAlpha);
  }
`

/**
 * Photorealistic botanical 3D floating Rose with 31 Fibonacci-spiraled velvety petals across
 * 5 morphological zones, Sobel veined normal & roughness maps, physical velvet sheen,
 * tucked core anthers, urn receptacle, curved calyx sepals, tapered thorny cane, compound
 * trifoliate serrated leaves, restrained petal particles, and nearby message reveal.
 */
export function CosmicRose3D({
  layout,
  isMobile,
  isActive,
  hasSelection,
  memoriesScrollRef,
  reducedMotion,
  onSelect,
}) {
  const { camera } = useThree()
  const [hovered, setHovered] = useState(false)

  const rootRef = useRef(null)
  const petalRefs = useRef([])
  const sepalRefs = useRef([])
  const petalMatRef = useRef(null)
  const stamenRef = useRef(null)
  const stamenMatRef = useRef(null)
  const roseLightRef = useRef(null)
  const sparkMatRef = useRef(null)
  const openBlendRef = useRef(0)
  const hoverBlendRef = useRef(0)
  const burstPowerRef = useRef(0)
  const wasActiveRef = useRef(false)
  const worldVecRef = useRef(null)

  const petalMaps = useMemo(() => createRosePetalMaps(isMobile ? 256 : 512), [isMobile])
  const leafMaps = useMemo(() => createLeafMaps(isMobile ? 128 : 256), [isMobile])

  const petalGeos = useMemo(() => {
    const su = isMobile ? 11 : 16
    const sv = isMobile ? 13 : 18
    return [
      // 0: Tightly spiraled inner bud core curling gently inward to form classic rose eye
      createSculptedPetalGeometry({
        width: 0.175,
        height: 0.265,
        wrapAngle: 1.16,
        cup: 0.062,
        reflexCurl: -0.026,
        cornerScroll: -0.008,
        spiralTwist: 0.042,
        ruffle: 0.003,
        thickness: 0.009,
        cavityDarken: 0.44,
        seed: 1.1,
        segU: su,
        segV: sv,
      }),
      // 1: Inner cup variant A
      createSculptedPetalGeometry({
        width: 0.21,
        height: 0.28,
        wrapAngle: 0.98,
        cup: 0.076,
        reflexCurl: 0.014,
        cornerScroll: 0.014,
        spiralTwist: 0.032,
        ruffle: 0.005,
        thickness: 0.01,
        cavityDarken: 0.58,
        seed: 2.3,
        segU: su,
        segV: sv,
      }),
      // 2: Inner cup variant B
      createSculptedPetalGeometry({
        width: 0.216,
        height: 0.282,
        wrapAngle: 0.95,
        cup: 0.074,
        reflexCurl: 0.018,
        cornerScroll: 0.016,
        spiralTwist: 0.028,
        ruffle: 0.006,
        thickness: 0.01,
        cavityDarken: 0.6,
        seed: 4.9,
        segU: su,
        segV: sv,
      }),
      // 3: Heart whorl variant A (deep cup + smooth reflexed rose lip)
      createSculptedPetalGeometry({
        width: 0.242,
        height: 0.292,
        wrapAngle: 0.84,
        cup: 0.082,
        reflexCurl: 0.042,
        cornerScroll: 0.024,
        spiralTwist: 0.024,
        ruffle: 0.008,
        thickness: 0.011,
        cavityDarken: 0.72,
        seed: 3.7,
        segU: su,
        segV: sv,
      }),
      // 4: Heart whorl variant B
      createSculptedPetalGeometry({
        width: 0.248,
        height: 0.295,
        wrapAngle: 0.81,
        cup: 0.08,
        reflexCurl: 0.048,
        cornerScroll: 0.026,
        spiralTwist: 0.022,
        ruffle: 0.009,
        thickness: 0.011,
        cavityDarken: 0.74,
        seed: 6.4,
        segU: su,
        segV: sv,
      }),
      // 5: Mid-outer cupped corolla with soft scrolled outer rim
      createSculptedPetalGeometry({
        width: 0.268,
        height: 0.3,
        wrapAngle: 0.74,
        cup: 0.076,
        reflexCurl: 0.068,
        cornerScroll: 0.03,
        spiralTwist: 0.018,
        ruffle: 0.01,
        thickness: 0.012,
        cavityDarken: 0.84,
        seed: 5.2,
        segU: su,
        segV: sv,
      }),
      // 6: Broad outer guard petals cradling silhouette smoothly
      createSculptedPetalGeometry({
        width: 0.288,
        height: 0.304,
        wrapAngle: 0.66,
        cup: 0.07,
        reflexCurl: 0.086,
        cornerScroll: 0.034,
        spiralTwist: 0.016,
        ruffle: 0.011,
        thickness: 0.012,
        cavityDarken: 0.9,
        seed: 8.1,
        segU: su,
        segV: sv,
      }),
    ]
  }, [isMobile])

  const sepalGeos = useMemo(() => [createSepalGeometry(1.4), createSepalGeometry(4.2)], [])
  const receptacleGeo = useMemo(() => createReceptacleGeometry(), [])
  const leafGeo = useMemo(() => createSculptedLeafGeometry(0.28, 0.145), [])
  const stemGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.1, 0),
      new THREE.Vector3(-0.042, -0.36, 0.028),
      new THREE.Vector3(0.032, -0.72, -0.02),
      new THREE.Vector3(-0.022, -1.06, 0.018),
    ])
    return createTaperedCurveGeometry(curve, 22, 10, 0.023, 0.015)
  }, [])
  const petioleLeftGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.08, 0.02, 0.03),
      new THREE.Vector3(-0.18, 0.005, 0.055),
    ])
    return createTaperedCurveGeometry(curve, 10, 6, 0.0075, 0.0045)
  }, [])
  const petioleRightGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.075, 0.018, -0.025),
      new THREE.Vector3(0.17, -0.005, -0.048),
    ])
    return createTaperedCurveGeometry(curve, 10, 6, 0.007, 0.0042)
  }, [])
  const thornGeo = useMemo(() => createCurvedThornGeometry(), [])
  const miniPetalTex = useMemo(() => createMiniPetalTexture(), [])

  const petalMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        map: petalMaps.albedoMap,
        normalMap: petalMaps.normalMap,
        normalScale: new THREE.Vector2(0.58, 0.58),
        roughnessMap: petalMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        sheen: 0.72,
        sheenRoughness: 0.52,
        sheenColor: new THREE.Color('#ffb8df'),
        clearcoat: 0.06,
        clearcoatRoughness: 0.48,
        emissiveMap: petalMaps.translucencyMap,
        emissive: new THREE.Color('#d6458e'),
        emissiveIntensity: 0.045,
        envMapIntensity: 0.65,
      }),
    [petalMaps],
  )
  const leafMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: leafMaps.albedoMap,
        normalMap: leafMaps.normalMap,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: leafMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.02,
        emissive: '#0c1f19',
        emissiveIntensity: 0.08,
        envMapIntensity: 0.55,
      }),
    [leafMaps],
  )
  const stemMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#2c4f41',
        roughness: 0.58,
        metalness: 0.02,
        emissive: '#0c1c16',
        emissiveIntensity: 0.06,
        envMapIntensity: 0.45,
      }),
    [],
  )
  const thornMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#5c2d39',
        roughness: 0.48,
        metalness: 0.04,
        emissive: '#1a0a10',
        emissiveIntensity: 0.04,
      }),
    [],
  )

  useEffect(() => {
    petalMatRef.current = petalMat
  }, [petalMat])

  const sparkGeo = useMemo(() => {
    const count = isMobile ? 12 : 22
    const pos = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const seeds = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 * 1.618
      const rad = 0.18 + ((i * 19) % 11) * 0.03
      pos[i * 3] = Math.cos(ang) * rad
      pos[i * 3 + 1] = -0.04 + ((i * 7) % 11) * 0.032
      pos[i * 3 + 2] = Math.sin(ang) * rad
      sizes[i] = 0.52 + (i % 4) * 0.085
      seeds[i] = i / count
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    return g
  }, [isMobile])

  const sparkUniforms = useMemo(
    () => ({
      uMix: { value: 0 },
      uTime: { value: 0 },
      uTex: { value: miniPetalTex },
      uColor: { value: new THREE.Color('#f7b5dc') },
    }),
    [miniPetalTex],
  )

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto'
      petalGeos.forEach((g) => g.dispose())
      sepalGeos.forEach((g) => g.dispose())
      receptacleGeo.dispose()
      leafGeo.dispose()
      stemGeo.dispose()
      petioleLeftGeo.dispose()
      petioleRightGeo.dispose()
      thornGeo.dispose()
      petalMat.dispose()
      leafMat.dispose()
      stemMat.dispose()
      thornMat.dispose()
      sparkGeo.dispose()
      if (miniPetalTex) miniPetalTex.dispose()
      if (leafMaps.albedoMap) leafMaps.albedoMap.dispose()
      if (leafMaps.normalMap) leafMaps.normalMap.dispose()
      if (leafMaps.roughnessMap) leafMaps.roughnessMap.dispose()
      if (petalMaps.albedoMap) petalMaps.albedoMap.dispose()
      if (petalMaps.normalMap) petalMaps.normalMap.dispose()
      if (petalMaps.roughnessMap) petalMaps.roughnessMap.dispose()
      if (petalMaps.translucencyMap) petalMaps.translucencyMap.dispose()
    }
  }, [
    petalGeos,
    sepalGeos,
    receptacleGeo,
    leafGeo,
    stemGeo,
    petioleLeftGeo,
    petioleRightGeo,
    thornGeo,
    petalMat,
    leafMat,
    stemMat,
    thornMat,
    sparkGeo,
    miniPetalTex,
    leafMaps,
    petalMaps,
  ])

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const p = memoriesScrollRef?.current?.progress ?? 0

    if (isActive && !wasActiveRef.current) {
      burstPowerRef.current = 1.0
    }
    wasActiveRef.current = isActive

    const openTarget = isActive ? 1.0 : 0.0
    const hoverTarget = hovered || isActive ? 1.0 : 0.0
    const dampSpeed = reducedMotion ? 22 : isActive ? 4.2 : 3.2

    openBlendRef.current = THREE.MathUtils.damp(openBlendRef.current, openTarget, dampSpeed, safeDelta)
    hoverBlendRef.current = THREE.MathUtils.damp(hoverBlendRef.current, hoverTarget, 6, safeDelta)
    burstPowerRef.current = Math.max(0, burstPowerRef.current - safeDelta * 0.55)

    const openMix = openBlendRef.current
    const hoverMix = hoverBlendRef.current

    if (rootRef.current) {
      const base = isMobile ? ROSE_DISCOVERY.mobilePosition : ROSE_DISCOVERY.position
      const floatY = reducedMotion ? 0 : Math.sin(t * 1.08 + 0.6) * 0.052
      const driftX = reducedMotion ? 0 : Math.cos(t * 0.74) * 0.02
      const swayX = reducedMotion ? 0 : Math.cos(t * 0.66) * 0.022
      const swayZ = reducedMotion ? 0 : Math.sin(t * 0.82 + 0.3) * 0.03
      const parallaxZ = Math.sin(p * Math.PI) * 0.25
      rootRef.current.position.set(
        base[0] + driftX,
        base[1] + floatY + (isMobile ? layout.offsetY * 0.5 : 0),
        base[2] + parallaxZ,
      )
      rootRef.current.rotation.set(
        0.44 - openMix * 0.06 + swayX,
        -0.34 + (reducedMotion ? 0 : Math.sin(t * 0.5) * 0.14) + hoverMix * 0.18,
        -0.14 + swayZ,
      )
      const s = (isMobile ? 0.74 : 1.04) * (1 + openMix * 0.075 + hoverMix * 0.035)
      rootRef.current.scale.setScalar(s)
    }

    for (let i = 0; i < ROSE_PETAL_TIERS.length; i++) {
      const pGrp = petalRefs.current[i]
      if (!pGrp) continue
      const spec = ROSE_PETAL_TIERS[i]
      const breath = reducedMotion ? 0 : Math.sin(t * 1.18 + i * 0.58) * 0.012
      pGrp.rotation.x = spec.restTilt + spec.openDelta * openMix + hoverMix * 0.045 + breath
    }

    for (let i = 0; i < 5; i++) {
      const sGrp = sepalRefs.current[i]
      if (!sGrp) continue
      const breath = reducedMotion ? 0 : Math.sin(t * 0.95 + i * 1.1) * 0.014
      sGrp.rotation.x = 1.06 + (i % 2) * 0.12 + openMix * 0.1 + breath
    }

    if (petalMatRef.current) {
      const emTarget = hasSelection && !isActive ? 0.02 : 0.045 + hoverMix * 0.065 + openMix * 0.05
      petalMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        petalMatRef.current.emissiveIntensity,
        emTarget,
        5,
        safeDelta,
      )
    }

    if (stamenRef.current) {
      stamenRef.current.scale.setScalar(0.58 + openMix * 0.45)
    }
    if (stamenMatRef.current) {
      const stamenTarget = hasSelection && !isActive ? 0.12 : 0.22 + openMix * 0.75 + hoverMix * 0.18
      stamenMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        stamenMatRef.current.emissiveIntensity,
        stamenTarget,
        5,
        safeDelta,
      )
    }
    if (roseLightRef.current) {
      const lightTarget = hasSelection && !isActive ? 0.05 : 0.12 + hoverMix * 0.3 + openMix * 0.32
      roseLightRef.current.intensity = THREE.MathUtils.damp(
        roseLightRef.current.intensity,
        lightTarget,
        5,
        safeDelta,
      )
    }

    if (sparkMatRef.current) {
      sparkMatRef.current.uniforms.uTime.value = t
      const particleMix = reducedMotion
        ? 0
        : Math.min(1, hoverMix * 0.42 + openMix * 0.78 + burstPowerRef.current * 0.52)
      sparkMatRef.current.uniforms.uMix.value = THREE.MathUtils.damp(
        sparkMatRef.current.uniforms.uMix.value,
        particleMix,
        5,
        safeDelta,
      )
    }

    if (isActive && rootRef.current && memoriesScrollRef?.current) {
      if (!worldVecRef.current) worldVecRef.current = new THREE.Vector3()
      const worldVec = worldVecRef.current
      rootRef.current.getWorldPosition(worldVec)
      worldVec.y += 0.18
      worldVec.project(camera)
      const visible = worldVec.z > -1 && worldVec.z < 1 && Math.abs(worldVec.x) <= 0.96 && Math.abs(worldVec.y) <= 0.96
      memoriesScrollRef.current.activeDiscoveryScreen = {
        id: ROSE_DISCOVERY.id,
        nx: (worldVec.x + 1) * 0.5,
        ny: (1 - worldVec.y) * 0.5,
        visible,
      }
    }
  })

  return (
    <group
      ref={rootRef}
      position={isMobile ? ROSE_DISCOVERY.mobilePosition : ROSE_DISCOVERY.position}
    >
      <mesh
        onClick={(e) => {
          e.stopPropagation()
          onSelect(ROSE_DISCOVERY.id)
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
        <sphereGeometry args={[0.56, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {/* Delicate golden-rose inner stamen cluster tucked deep inside the coiled core */}
      <group ref={stamenRef} position={[0, 0.042, 0]} scale={0.58}>
        <mesh>
          <sphereGeometry args={[0.024, 12, 10]} />
          <meshStandardMaterial
            ref={stamenMatRef}
            color="#f7c87e"
            emissive="#ff9cd2"
            emissiveIntensity={0.22}
            roughness={0.42}
          />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i / 6) * Math.PI * 2
          return (
            <mesh key={`stamen-tip-${i}`} position={[Math.cos(a) * 0.022, 0.014, Math.sin(a) * 0.022]}>
              <sphereGeometry args={[0.007, 8, 8]} />
              <meshStandardMaterial color="#f5d18c" emissive="#e88cc0" emissiveIntensity={0.18} roughness={0.5} />
            </mesh>
          )
        })}
      </group>

      <pointLight
        ref={roseLightRef}
        position={[0.06, 0.22, 0.26]}
        intensity={0.12}
        color="#ff9fd6"
        distance={1.9}
        decay={2}
      />

      {/* Sculpted urn-shaped calyx receptacle seamlessly joining stem & bloom */}
      <mesh geometry={receptacleGeo} material={stemMat} />

      {/* 31 Fibonacci-spiraled overlapping rose petals */}
      {ROSE_PETAL_TIERS.map((spec, idx) => (
        <group
          key={`rose-petal-${idx}`}
          rotation={[0, spec.angle, 0]}
          position={[0, spec.y, 0]}
        >
          <group
            ref={(el) => {
              petalRefs.current[idx] = el
            }}
            position={[0, 0, spec.radius]}
            rotation={[spec.restTilt, 0, spec.roll]}
            scale={spec.scale}
          >
            <mesh geometry={petalGeos[spec.variant]} material={petalMat} />
          </group>
        </group>
      ))}

      {/* 5 Pointed botanical calyx sepals cradling base of flower head */}
      {[0, 1, 2, 3, 4].map((idx) => (
        <group
          key={`rose-sepal-${idx}`}
          rotation={[0, (idx / 5) * Math.PI * 2 + 0.24, 0]}
          position={[0, -0.044, 0]}
        >
          <mesh
            ref={(el) => {
              sepalRefs.current[idx] = el
            }}
            geometry={sepalGeos[idx % 2]}
            material={stemMat}
            position={[0, 0, 0.056]}
            rotation={[1.06 + (idx % 2) * 0.12, 0, ((idx % 3) - 1) * 0.06]}
          />
        </group>
      ))}

      {/* Tapered curved organic cane + hooked rose prickles */}
      <mesh geometry={stemGeo} material={stemMat} />
      <mesh geometry={thornGeo} material={thornMat} position={[-0.022, -0.25, 0.018]} rotation={[0.1, -0.7, 0.15]} />
      <mesh geometry={thornGeo} material={thornMat} position={[0.012, -0.54, 0.014]} rotation={[-0.12, 0.9, -0.18]} />
      <mesh geometry={thornGeo} material={thornMat} position={[-0.008, -0.82, -0.016]} rotation={[0.15, -2.4, 0.1]} />

      {/* Upper compound rose leaf cluster attached cleanly via curved petiole */}
      <group position={[-0.032, -0.37, 0.022]}>
        <mesh geometry={petioleLeftGeo} material={stemMat} />
        <mesh
          geometry={leafGeo}
          material={leafMat}
          position={[-0.175, 0.004, 0.052]}
          rotation={[0.48, 0.28, 1.38]}
        />
        <mesh
          geometry={leafGeo}
          material={leafMat}
          position={[-0.095, 0.018, 0.032]}
          rotation={[0.35, 0.85, 0.96]}
          scale={0.68}
        />
        <mesh
          geometry={leafGeo}
          material={leafMat}
          position={[-0.098, 0.014, 0.028]}
          rotation={[-0.45, -0.35, 1.62]}
          scale={0.64}
        />
      </group>

      {/* Lower compound rose leaf cluster on opposite side */}
      <group position={[0.024, -0.63, -0.015]}>
        <mesh geometry={petioleRightGeo} material={stemMat} />
        <mesh
          geometry={leafGeo}
          material={leafMat}
          position={[0.165, -0.004, -0.045]}
          rotation={[-0.42, -0.32, -1.42]}
          scale={0.92}
        />
        <mesh
          geometry={leafGeo}
          material={leafMat}
          position={[0.088, 0.014, -0.026]}
          rotation={[-0.28, -0.9, -1.04]}
          scale={0.62}
        />
        <mesh
          geometry={leafGeo}
          material={leafMat}
          position={[0.092, 0.01, -0.024]}
          rotation={[0.42, 0.35, -1.68]}
          scale={0.58}
        />
      </group>

      {miniPetalTex ? (
        <points geometry={sparkGeo} raycast={() => null} frustumCulled={false}>
          <shaderMaterial
            ref={sparkMatRef}
            uniforms={sparkUniforms}
            vertexShader={SPARK_VERTEX}
            fragmentShader={SPARK_FRAGMENT}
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

function SingleCrystalNode({
  crystal,
  isMobile,
  isActive,
  isDiscovered,
  hasSelection,
  memoriesScrollRef,
  reducedMotion,
  sparkleTex,
  mineralMaps,
  onSelect,
}) {
  const { camera } = useThree()
  const [hovered, setHovered] = useState(false)
  const palette = CRYSTAL_PALETTE[crystal.variant] || CRYSTAL_PALETTE.amethyst

  const groupRef = useRef(null)
  const clusterRef = useRef(null)
  const outerMatRef = useRef(null)
  const inclusionMatRef = useRef(null)
  const sparkMatRef = useRef(null)
  const hoverMixRef = useRef(0)
  const burstRef = useRef(0)
  const wasActiveRef = useRef(false)
  const worldVecRef = useRef(null)

  const { crystalGeo, inclusionGeo, baseGeo } = useMemo(
    () => createCrystalGeodeGeometry(1.0, crystal.variant),
    [crystal.variant],
  )

  const sparkGeo = useMemo(() => {
    const count = isMobile ? 10 : 16
    const pos = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const seeds = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 * 1.4
      const rad = 0.16 + (i % 5) * 0.045
      pos[i * 3] = Math.cos(ang) * rad
      pos[i * 3 + 1] = -0.04 + (i % 6) * 0.045
      pos[i * 3 + 2] = Math.sin(ang) * rad
      sizes[i] = 0.24 + (i % 3) * 0.06
      seeds[i] = i / count
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    return g
  }, [isMobile])

  const sparkUniforms = useMemo(
    () => ({
      uMix: { value: 0 },
      uTime: { value: 0 },
      uTex: { value: sparkleTex },
      uColor: { value: new THREE.Color(palette.core) },
    }),
    [sparkleTex, palette.core],
  )

  const outerNormalScale = useMemo(() => new THREE.Vector2(0.32, 0.32), [])
  const outerSpecularColor = useMemo(() => new THREE.Color(palette.specular), [palette.specular])
  const outerSheenColor = useMemo(() => new THREE.Color(palette.sheen), [palette.sheen])

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto'
      crystalGeo.dispose()
      inclusionGeo.dispose()
      baseGeo.dispose()
      sparkGeo.dispose()
    }
  }, [crystalGeo, inclusionGeo, baseGeo, sparkGeo])

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const p = memoriesScrollRef?.current?.progress ?? 0

    // Click/tap particle effect triggers selectively when activated (not continuously on hover)
    if (isActive && !wasActiveRef.current) {
      burstRef.current = 1.0
    }
    wasActiveRef.current = isActive

    const hoverTarget = hovered || isActive ? 1.0 : 0.0
    hoverMixRef.current = THREE.MathUtils.damp(hoverMixRef.current, hoverTarget, 6, safeDelta)
    burstRef.current = Math.max(0, burstRef.current - safeDelta * 0.65)
    const hm = hoverMixRef.current

    if (groupRef.current) {
      const base = isMobile ? crystal.mobilePosition : crystal.position
      const phaseSeed = crystal.id.length * 1.37
      const bob = reducedMotion ? 0 : Math.sin(t * 0.72 + phaseSeed) * 0.044
      const driftX = reducedMotion ? 0 : Math.cos(t * 0.48 + phaseSeed) * 0.015
      const parallaxZ = Math.sin(p * Math.PI) * 0.22
      groupRef.current.position.set(base[0] + driftX, base[1] + bob, base[2] + parallaxZ)
    }

    if (clusterRef.current) {
      const phaseSeed = crystal.id.length * 1.13
      const swayY = reducedMotion ? 0 : Math.sin(t * 0.36 + phaseSeed) * 0.14
      const swayX = reducedMotion ? 0 : Math.cos(t * 0.44 + phaseSeed) * 0.045
      const swayZ = reducedMotion ? 0 : Math.sin(t * 0.3 + phaseSeed) * 0.035
      clusterRef.current.rotation.x = THREE.MathUtils.damp(
        clusterRef.current.rotation.x,
        palette.restRot[0] + swayX + hm * 0.07,
        5,
        safeDelta,
      )
      clusterRef.current.rotation.y = THREE.MathUtils.damp(
        clusterRef.current.rotation.y,
        palette.restRot[1] + swayY + hm * 0.18,
        5,
        safeDelta,
      )
      clusterRef.current.rotation.z = THREE.MathUtils.damp(
        clusterRef.current.rotation.z,
        palette.restRot[2] + swayZ,
        5,
        safeDelta,
      )
      const baseScale = isMobile ? 0.72 : 0.94
      clusterRef.current.scale.setScalar(baseScale * (1 + hm * 0.06))
    }

    if (outerMatRef.current) {
      outerMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        outerMatRef.current.emissiveIntensity,
        hasSelection && !isActive ? 0.02 : 0.045 + hm * 0.14 + (isDiscovered ? 0.02 : 0),
        5,
        safeDelta,
      )
      outerMatRef.current.envMapIntensity = THREE.MathUtils.damp(
        outerMatRef.current.envMapIntensity,
        hasSelection && !isActive ? 0.85 : 1.48 + hm * 0.55,
        5,
        safeDelta,
      )
      outerMatRef.current.opacity = THREE.MathUtils.damp(
        outerMatRef.current.opacity,
        hasSelection && !isActive ? 0.52 : 0.86 + hm * 0.08,
        5,
        safeDelta,
      )
    }

    if (inclusionMatRef.current) {
      inclusionMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        inclusionMatRef.current.emissiveIntensity,
        hasSelection && !isActive ? 0.02 : 0.06 + hm * 0.18,
        5,
        safeDelta,
      )
    }

    if (sparkMatRef.current) {
      sparkMatRef.current.uniforms.uTime.value = t
      const sparkTarget = reducedMotion ? 0 : Math.min(1, burstRef.current * 0.88 + (isActive ? 0.24 : 0))
      sparkMatRef.current.uniforms.uMix.value = THREE.MathUtils.damp(
        sparkMatRef.current.uniforms.uMix.value,
        sparkTarget,
        6,
        safeDelta,
      )
    }

    if (isActive && groupRef.current && memoriesScrollRef?.current) {
      if (!worldVecRef.current) worldVecRef.current = new THREE.Vector3()
      const worldVec = worldVecRef.current
      groupRef.current.getWorldPosition(worldVec)
      worldVec.y += 0.15
      worldVec.project(camera)
      const visible = worldVec.z > -1 && worldVec.z < 1 && Math.abs(worldVec.x) <= 0.96 && Math.abs(worldVec.y) <= 0.96
      memoriesScrollRef.current.activeDiscoveryScreen = {
        id: crystal.id,
        nx: (worldVec.x + 1) * 0.5,
        ny: (1 - worldVec.y) * 0.5,
        visible,
      }
    }
  })

  return (
    <group
      ref={groupRef}
      position={isMobile ? crystal.mobilePosition : crystal.position}
    >
      <mesh
        onClick={(e) => {
          e.stopPropagation()
          onSelect(crystal.id)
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
        <sphereGeometry args={[0.48, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      <group ref={clusterRef}>
        {/* Nested mineral phantom & smoky internal inclusion facets */}
        <mesh geometry={inclusionGeo}>
          <meshStandardMaterial
            ref={inclusionMatRef}
            vertexColors
            emissive={palette.emissive}
            emissiveIntensity={0.06}
            roughness={0.55}
            metalness={0.08}
            envMapIntensity={0.65}
            transparent
            opacity={0.72}
          />
        </mesh>

        {/* Chamfered translucent quartz/amethyst shell with IOR 1.54 Fresnel & clearcoat */}
        <mesh geometry={crystalGeo}>
          <meshPhysicalMaterial
            ref={outerMatRef}
            vertexColors
            color={palette.color}
            map={mineralMaps.albedoMap}
            normalMap={mineralMaps.normalMap}
            normalScale={outerNormalScale}
            roughnessMap={mineralMaps.roughnessMap}
            roughness={1.0}
            metalness={0.04}
            ior={1.54}
            reflectivity={0.9}
            specularIntensity={1.0}
            specularColor={outerSpecularColor}
            clearcoat={0.92}
            clearcoatRoughness={0.08}
            sheen={0.14}
            sheenRoughness={0.42}
            sheenColor={outerSheenColor}
            emissive={palette.emissive}
            emissiveIntensity={0.045}
            envMapIntensity={1.48}
            transparent
            opacity={0.86}
          />
        </mesh>

        {/* Fractured host bedrock matrix */}
        <mesh geometry={baseGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.92}
            metalness={0.06}
            envMapIntensity={0.45}
          />
        </mesh>
      </group>

      {sparkleTex ? (
        <points geometry={sparkGeo} raycast={() => null} frustumCulled={false}>
          <shaderMaterial
            ref={sparkMatRef}
            uniforms={sparkUniforms}
            vertexShader={SPARK_VERTEX}
            fragmentShader={SPARK_FRAGMENT}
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

export function CelestialCrystals({
  isMobile,
  activeDiscoveryId,
  discoveredStarIds,
  hasSelection,
  memoriesScrollRef,
  reducedMotion,
  onSelect,
}) {
  const sparkleTex = useMemo(() => createSparkleTexture(), [])
  const mineralMaps = useMemo(() => createCrystalMineralMaps(isMobile ? 128 : 256), [isMobile])

  useEffect(() => {
    return () => {
      if (sparkleTex) sparkleTex.dispose()
      if (mineralMaps.albedoMap) mineralMaps.albedoMap.dispose()
      if (mineralMaps.normalMap) mineralMaps.normalMap.dispose()
      if (mineralMaps.roughnessMap) mineralMaps.roughnessMap.dispose()
    }
  }, [sparkleTex, mineralMaps])

  return (
    <group>
      {CELESTIAL_CRYSTALS.map((crystal) => (
        <SingleCrystalNode
          key={crystal.id}
          crystal={crystal}
          isMobile={isMobile}
          isActive={activeDiscoveryId === crystal.id}
          isDiscovered={Boolean(discoveredStarIds?.includes(crystal.id))}
          hasSelection={hasSelection}
          memoriesScrollRef={memoriesScrollRef}
          reducedMotion={reducedMotion}
          sparkleTex={sparkleTex}
          mineralMaps={mineralMaps}
          onSelect={onSelect}
        />
      ))}
    </group>
  )
}
