import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getChapterTimelineState } from '../utils/memoriesTimeline.js'

/**
 * Deterministic PRNG so all star/dust placements and optical properties
 * remain reproducible across renders and scroll directions.
 */
function seededValue(index, salt) {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

function createStarLayerGeometry({
  count,
  minRadius,
  maxRadius,
  minSize,
  maxSize,
  minAlpha,
  maxAlpha,
  paletteHex,
  weights,
  salt,
  zBias = -18,
  flattenY = 0.72,
  flareChance = 0,
}) {
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const phases = new Float32Array(count)
  const speeds = new Float32Array(count)
  const alphas = new Float32Array(count)
  const flares = new Float32Array(count)

  const palette = paletteHex.map((hex) => new THREE.Color(hex))

  const pickColor = (rVal) => {
    let acc = 0
    for (let i = 0; i < weights.length; i++) {
      acc += weights[i]
      if (rVal <= acc) return palette[i]
    }
    return palette[0]
  }

  for (let i = 0; i < count; i++) {
    const u = seededValue(i, salt + 1)
    const v = seededValue(i, salt + 3)
    const w = seededValue(i, salt + 7)
    const sRand = seededValue(i, salt + 11)
    const oRand = seededValue(i, salt + 19)
    const cRand = seededValue(i, salt + 29)
    const pRand = seededValue(i, salt + 37)
    const spRand = seededValue(i, salt + 43)
    const fRand = seededValue(i, salt + 53)

    // Wide celestial hemisphere with realistic depth dispersion
    const theta = u * Math.PI * 2
    const cosPhi = 2 * v - 1
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi))
    const radius = minRadius + Math.cbrt(w) * (maxRadius - minRadius)

    positions[i * 3] = radius * sinPhi * Math.cos(theta)
    positions[i * 3 + 1] = radius * cosPhi * flattenY
    positions[i * 3 + 2] = zBias - Math.abs(radius * sinPhi * Math.sin(theta)) * 0.86

    const col = pickColor(cRand)
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b

    // Power-law size & magnitude distribution: most stars tiny pinpoints, rare bright glints
    const hasFlare = flareChance > 0 && fRand > 1 - flareChance
    sizes[i] = hasFlare
      ? maxSize * (1.25 + sRand * 0.55)
      : minSize + Math.pow(sRand, 2.35) * (maxSize - minSize)
    alphas[i] = hasFlare
      ? Math.min(1.0, maxAlpha * 1.05)
      : minAlpha + Math.pow(oRand, 1.45) * (maxAlpha - minAlpha)
    phases[i] = pRand * Math.PI * 2
    speeds[i] = 0.25 + spRand * 1.2
    flares[i] = hasFlare ? 1.0 : 0.0
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1))
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
  geo.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1))
  return geo
}

function createDustGeometry(count, spreadX, spreadY, zMin, zMax, salt) {
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const phases = new Float32Array(count)
  const speeds = new Float32Array(count)
  const alphas = new Float32Array(count)
  const flares = new Float32Array(count)

  const palette = ['#DDE6FF', '#C4A8FF', '#F6DFC4', '#FFBFE8'].map((h) => new THREE.Color(h))

  for (let i = 0; i < count; i++) {
    const rx = (seededValue(i, salt + 2) - 0.5) * 2
    const ry = (seededValue(i, salt + 5) - 0.5) * 2
    const rz = seededValue(i, salt + 9)

    // Keep foreground specks mostly sweeping around outer depth planes away from central UI
    const pushOuter = Math.abs(rx) < 0.24 ? (rx < 0 ? rx - 0.28 : rx + 0.28) : rx
    positions[i * 3] = pushOuter * spreadX
    positions[i * 3 + 1] = ry * spreadY
    positions[i * 3 + 2] = zMin + rz * (zMax - zMin)

    const col = palette[Math.floor(seededValue(i, salt + 13) * palette.length) % palette.length]
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b

    sizes[i] = 1.05 + Math.pow(seededValue(i, salt + 17), 1.8) * 1.45
    alphas[i] = 0.08 + seededValue(i, salt + 23) * 0.2
    phases[i] = seededValue(i, salt + 31) * Math.PI * 2
    speeds[i] = 0.22 + seededValue(i, salt + 41) * 0.55
    flares[i] = 0.0
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1))
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
  geo.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1))
  return geo
}

const STAR_VERTEX_SHADER = `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aFlare;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uTwinkleStrength;
  uniform float uDistScale;
  uniform float uMaxPointSize;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    vColor = aColor;
    vFlare = aFlare;
    float twinkle = 1.0 - uTwinkleStrength * 0.5 + uTwinkleStrength * 0.5 * sin(uTime * aSpeed + aPhase);
    vAlpha = aAlpha * twinkle;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float perspective = uDistScale / max(1.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * uPixelRatio * perspective, 0.9, uMaxPointSize);
    gl_Position = projectionMatrix * mvPosition;
  }
`

const STAR_FRAGMENT_SHADER = `
  uniform float uGlobalAlpha;
  uniform float uSoftness;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    vec2 centered = (gl_PointCoord - vec2(0.5)) * 2.0;
    float d = length(centered);
    if (d > 1.0) discard;

    // Needle-sharp optical stellar core + faint hairline corona (avoids fuzzy blobs)
    float core = exp(-d * d * (16.5 + uSoftness * 2.0));
    float aura = exp(-d * d * (4.6 + uSoftness * 0.9)) * 0.24;
    float cross = 0.0;
    if (vFlare > 0.5) {
      float spikeH = exp(-abs(centered.y) * 14.0) * exp(-abs(centered.x) * 3.8);
      float spikeV = exp(-abs(centered.x) * 14.0) * exp(-abs(centered.y) * 3.8);
      cross = (spikeH + spikeV) * 0.42;
    }

    float edgeFade = 1.0 - smoothstep(0.6, 1.0, d);
    float lum = (core + aura + cross) * edgeFade * vAlpha * uGlobalAlpha;
    gl_FragColor = vec4(vColor * (0.92 + core * 0.38), clamp(lum, 0.0, 1.0));
  }
`

/**
 * Generates an irregular multiscale noise nebula texture via CPU 2D fractal harmonics
 * as a true cloudy backing layer if shader fidelity is constrained.
 */
function createFallbackNebulaTexture() {
  if (typeof document === 'undefined') return null
  const w = 256
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const img = ctx.createImageData(w, h)
  const data = img.data

  const n2 = (x, y, s) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const ux = xf * xf * (3 - 2 * xf)
    const uy = yf * yf * (3 - 2 * yf)
    const hVal = (ix, iy) => seededValue(ix * 157 + iy * 313, s)
    const a = hVal(xi, yi)
    const b = hVal(xi + 1, yi)
    const c = hVal(xi, yi + 1)
    const d = hVal(xi + 1, yi + 1)
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy
  }

  const fbm2 = (x, y, s) => {
    let v = 0
    let amp = 0.5
    let px = x
    let py = y
    for (let k = 0; k < 4; k++) {
      v += amp * n2(px, py, s + k * 7)
      px *= 2.02
      py *= 2.04
      amp *= 0.5
    }
    return v
  }

  for (let y = 0; y < h; y++) {
    const ny = y / h
    for (let x = 0; x < w; x++) {
      const nx = x / w
      const warpX = fbm2(nx * 3.1, ny * 2.2, 11)
      const warpY = fbm2(nx * 2.9 + 4.1, ny * 2.1 + 1.9, 23)
      const cloud = fbm2(nx * 3.4 + warpX * 1.4, ny * 2.4 + warpY * 1.3, 37)
      const dust = fbm2(nx * 5.2 - warpX * 0.9, ny * 4.0 + warpY * 0.7, 71)
      const cx = (nx - 0.5) * 1.35
      const cy = (ny - 0.5) * 1.15
      const vign = Math.max(0, 1 - Math.hypot(cx, cy) * 1.15)
      const lane = 1 - Math.max(0, (dust - 0.48) * 1.6)
      const d = Math.max(0, (cloud - 0.34) * 1.75) * vign * lane

      const idx = (y * w + x) * 4
      data[idx] = Math.round(28 + warpX * 56)
      data[idx + 1] = Math.round(22 + (1 - warpY) * 42)
      data[idx + 2] = Math.round(76 + cloud * 92)
      data[idx + 3] = Math.round(Math.min(1, d) * 165)
    }
  }

  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createRingTexture() {
  if (typeof document === 'undefined') return null
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = 16
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, 0)
    grad.addColorStop(0.0, 'rgba(130, 155, 235, 0.0)')
    grad.addColorStop(0.14, 'rgba(148, 168, 240, 0.32)')
    grad.addColorStop(0.28, 'rgba(92, 74, 150, 0.14)')
    grad.addColorStop(0.45, 'rgba(218, 208, 248, 0.42)')
    grad.addColorStop(0.56, 'rgba(65, 58, 128, 0.08)')
    grad.addColorStop(0.72, 'rgba(176, 128, 212, 0.32)')
    grad.addColorStop(0.88, 'rgba(138, 158, 224, 0.18)')
    grad.addColorStop(1.0, 'rgba(10, 14, 40, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, 16)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createShootingTrailTexture() {
  if (typeof document === 'undefined') return null
  const w = 128
  const h = 16
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, 'rgba(220, 217, 245, 0)')
    grad.addColorStop(0.58, 'rgba(178, 154, 240, 0.4)')
    grad.addColorStop(0.92, 'rgba(255, 234, 204, 0.94)')
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Cached tileable 512x512 4-channel multiscale noise LUT (`R/G` 6-octave FBM domain warps,
 * `B` high-contrast ridged filaments, `A` crisp multi-octave dust lanes) built once with
 * integer periodic mixing so fine wispy nebula structure stays sharp at high FPS.
 */
let cachedNoiseLUT = null
function getCosmicNoiseLUT() {
  if (cachedNoiseLUT) return cachedNoiseLUT
  const size = 512
  const data = new Uint8Array(size * size * 4)

  const intHash = (ix, iy, salt) => {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 1442695041)
    h = (h ^ (h >>> 13)) | 0
    h = Math.imul(h, 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }

  const periodicNoise = (x, y, period, salt) => {
    const xi = ((Math.floor(x) % period) + period) % period
    const yi = ((Math.floor(y) % period) + period) % period
    const x1 = (xi + 1) % period
    const y1 = (yi + 1) % period
    const fx = x - Math.floor(x)
    const fy = y - Math.floor(y)
    const ux = fx * fx * (3 - 2 * fx)
    const uy = fy * fy * (3 - 2 * fy)
    const a = intHash(xi, yi, salt)
    const b = intHash(x1, yi, salt)
    const c = intHash(xi, y1, salt)
    const d = intHash(x1, y1, salt)
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy
  }

  const periodicFbm = (nx, ny, basePeriod, octaves, salt) => {
    let v = 0
    let amp = 0.5
    let norm = 0
    let p = basePeriod
    for (let k = 0; k < octaves; k++) {
      v += amp * periodicNoise(nx * p, ny * p, p, salt + k * 13)
      norm += amp
      amp *= 0.5
      p *= 2
    }
    return v / norm
  }

  const periodicRidged = (nx, ny, basePeriod, octaves, salt) => {
    let v = 0
    let amp = 0.52
    let norm = 0
    let p = basePeriod
    for (let k = 0; k < octaves; k++) {
      const n = 1 - Math.abs(periodicNoise(nx * p, ny * p, p, salt + k * 17) * 2 - 1)
      v += amp * n * n
      norm += amp
      amp *= 0.5
      p *= 2
    }
    return v / norm
  }

  for (let y = 0; y < size; y++) {
    const ny = y / size
    for (let x = 0; x < size; x++) {
      const nx = x / size
      const idx = (y * size + x) * 4
      data[idx] = Math.round(periodicFbm(nx, ny, 4, 6, 5) * 255)
      data[idx + 1] = Math.round(periodicFbm(nx, ny, 4, 6, 67) * 255)
      data[idx + 2] = Math.round(periodicRidged(nx, ny, 4, 6, 131) * 255)
      data[idx + 3] = Math.round(periodicFbm(nx, ny, 8, 5, 211) * 255)
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  cachedNoiseLUT = tex
  return tex
}

const NEBULA_FAR_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uScroll;
  uniform float uFinale;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(1.42, 0.9) + vec2(uScroll * 0.04, uScroll * 0.03) + vec2(0.18, 0.42);

    vec4 n0 = texture2D(uNoiseTex, p + vec2(uTime * 0.0007, 0.0));
    vec4 n1 = texture2D(uNoiseTex, p * 1.45 + n0.rg * 0.44 + vec2(0.31, 0.17));
    vec4 n2 = texture2D(uNoiseTex, p * 3.1 - n1.gr * 0.42 + vec2(0.55, 0.72));
    vec4 n3 = texture2D(uNoiseTex, p * 6.4 + n2.rg * 0.28 + vec2(0.12, 0.84));

    float macroGas = mix(n1.r, n2.r, 0.28);
    float tendrils = pow(max(0.001, mix(n2.b, n3.b, 0.52)), 2.2);
    float dustLanes = smoothstep(0.47, 0.74, mix(n2.a, n3.a, 0.42));

    vec2 sweepUv = vec2(
      (uv.x - 0.5) * 1.32 + (uv.y - 0.5) * 0.42,
      (uv.y - 0.5) * 1.12 - (uv.x - 0.5) * 0.24
    );
    float galacticEnvelope = smoothstep(0.92, 0.14, length(sweepUv));

    vec3 voidBlue = vec3(0.003, 0.005, 0.015);
    vec3 deepIndigo = vec3(0.022, 0.04, 0.135);
    vec3 cobaltGas = vec3(0.062, 0.142, 0.41);
    vec3 mutedPurple = vec3(0.115, 0.064, 0.245);
    vec3 lavenderRim = vec3(0.32, 0.24, 0.58);

    float gasBody = smoothstep(0.34, 0.78, macroGas);
    vec3 col = mix(voidBlue, deepIndigo, smoothstep(0.24, 0.62, macroGas));
    col = mix(col, cobaltGas, smoothstep(0.38, 0.80, n0.r * 0.4 + macroGas * 0.6) * 0.86);
    col = mix(col, mutedPurple, smoothstep(0.46, 0.84, n1.g) * 0.64);
    col = mix(col, lavenderRim, smoothstep(0.34, 0.78, tendrils) * 0.52);

    // Sharp silhouetted cosmic dust carving crisp branching channels through gas
    col *= mix(1.0, 0.12, dustLanes * 0.88);

    float edgeCalm = 1.0 - uFinale * 0.22 * smoothstep(0.32, 0.88, length(sweepUv));
    float alpha = (gasBody * 0.72 + tendrils * 0.28) * galacticEnvelope * (1.0 - dustLanes * 0.36) * edgeCalm;

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
  }
`

const NEBULA_MID_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uScroll;
  uniform float uFinale;
  uniform float uHasSelection;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(1.65, 1.06) + vec2(uScroll * 0.09, uScroll * 0.06) + vec2(0.64, 0.28);

    vec4 n0 = texture2D(uNoiseTex, p + vec2(uTime * 0.001, -uTime * 0.0008));
    vec4 n1 = texture2D(uNoiseTex, p * 1.55 + n0.rg * 0.46 + vec2(0.22, 0.53));
    vec4 n2 = texture2D(uNoiseTex, p * 3.4 - n1.gr * 0.4 + vec2(0.41, 0.19));
    vec4 n3 = texture2D(uNoiseTex, p * 6.8 + n2.rg * 0.32 + vec2(0.73, 0.11));

    float billow = mix(n1.r, n0.g, 0.3);
    float fineFilaments = pow(max(0.001, mix(n2.b, n3.b, 0.58)), 2.35);
    float mediumWisps = pow(max(0.001, n1.b), 1.85);
    float sharpDust = smoothstep(0.48, 0.74, mix(n2.a, n3.a, 0.48));

    // Irregular asymmetric emission regions preserving broad dark voids between arms
    vec2 cBlueR = (uv - vec2(0.77, 0.63)) * vec2(1.42, 1.32);
    vec2 cVioletL = (uv - vec2(0.25, 0.51)) * vec2(1.42, 1.28);
    vec2 cLowerR = (uv - vec2(0.73, 0.30)) * vec2(1.48, 1.38);
    vec2 cHeart = (uv - vec2(0.50, 0.47)) * vec2(1.28, 1.48);
    float regionMask = max(
      max(exp(-dot(cBlueR, cBlueR) * 2.0), exp(-dot(cVioletL, cVioletL) * 1.95)),
      max(exp(-dot(cLowerR, cLowerR) * 1.9), exp(-dot(cHeart, cHeart) * 1.65) * 0.66)
    );

    float scrollWarmth = smoothstep(0.2, 0.85, uScroll);

    vec3 deepSlateBlue = vec3(0.02, 0.042, 0.14);
    vec3 cobaltGas = vec3(0.075, 0.185, 0.49);
    vec3 softViolet = vec3(0.18, 0.09, 0.38);
    vec3 mutedMagenta = vec3(0.44, 0.105, 0.35);
    vec3 lavenderHighlight = vec3(0.52, 0.40, 0.86);

    float blueArmBias = exp(-dot(cBlueR, cBlueR) * 2.2);
    vec3 col = mix(deepSlateBlue, cobaltGas, smoothstep(0.32, 0.74, billow) * (0.65 + 0.55 * blueArmBias));
    col = mix(col, softViolet, smoothstep(0.44, 0.82, n1.g * 0.55 + billow * 0.45) * (0.85 - 0.35 * blueArmBias));
    col = mix(col, mutedMagenta, smoothstep(0.38, 0.82, mediumWisps * 0.65 + n0.b * 0.35) * (0.38 + 0.32 * scrollWarmth));
    col = mix(col, lavenderHighlight, smoothstep(0.26, 0.72, fineFilaments) * 0.62);

    float heartPocket = exp(-dot(cHeart, cHeart) * 2.9);
    col = mix(col, mix(vec3(0.56, 0.22, 0.50), lavenderHighlight, 0.52), heartPocket * (0.18 + uFinale * 0.42) * smoothstep(0.32, 0.78, billow));

    // Dark dust rifts separating luminous clouds from neighboring black-blue voids
    col *= mix(1.0, 0.07, sharpDust * 0.92);

    float calmDim = mix(1.0, 0.65, uHasSelection);
    float cloudDensity = smoothstep(0.38, 0.82, billow * 0.62 + fineFilaments * 0.42 + mediumWisps * 0.18);
    float alpha = (cloudDensity * regionMask * (1.0 - sharpDust * 0.52) * 0.64 + heartPocket * uFinale * 0.1) * calmDim;

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.84));
  }
`

const NEBULA_NEAR_WISP_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uScroll;
  uniform float uFinale;
  uniform float uHasSelection;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(2.15, 1.38) + vec2(uScroll * 0.14 - 0.06, uScroll * 0.1) + vec2(0.11, 0.77);

    vec4 n0 = texture2D(uNoiseTex, p + vec2(uTime * 0.0014, uTime * 0.0009));
    vec4 n1 = texture2D(uNoiseTex, p * 2.25 + n0.rg * 0.48);
    vec4 n2 = texture2D(uNoiseTex, p * 5.2 - n1.rg * 0.35);

    float filamentRidge = pow(max(0.001, mix(n1.b, n2.b, 0.62)), 2.8);
    float fineBreakup = smoothstep(0.38, 0.78, n2.a);

    vec2 centered = (uv - 0.5) * vec2(1.32, 1.15);
    float vign = smoothstep(0.92, 0.18, length(centered));

    // Crisp filamentary shock-front wisps only; zero blurry haze
    float wispMask = smoothstep(0.28, 0.74, filamentRidge) * fineBreakup * vign;
    vec3 col = mix(vec3(0.28, 0.24, 0.66), vec3(0.72, 0.32, 0.66), smoothstep(0.42, 0.82, n0.r));
    col = mix(col, vec3(0.66, 0.58, 0.98), smoothstep(0.45, 0.88, filamentRidge) * 0.62);

    float intensity = wispMask * (0.28 + uFinale * 0.14) * mix(1.0, 0.55, uHasSelection);
    gl_FragColor = vec4(col, clamp(intensity, 0.0, 0.46));
  }
`

const GAS_GIANT_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uFinale;
  varying vec3 vNormal;
  varying vec3 vPos;
  varying vec3 vViewPos;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    vec3 sunDir = normalize(vec3(0.76, 0.42, 0.48));

    float sunDot = dot(n, sunDir);
    float terminator = smoothstep(-0.14, 0.52, sunDot);
    float nightAmbient = 0.016;

    float lon = atan(vPos.z, vPos.x) * 0.15915 + 0.5;
    float nLat = clamp(vPos.y / 2.65, -1.0, 1.0);

    vec4 nFlow = texture2D(uNoiseTex, vec2(lon + uTime * 0.0022, nLat * 0.38 + 0.5));
    vec4 nSwirl = texture2D(uNoiseTex, vec2(lon * 2.2 - uTime * 0.0016 + nFlow.r * 0.22, nLat * 0.72 + 0.5));
    vec4 nFine = texture2D(uNoiseTex, vec2(lon * 4.4 + nSwirl.g * 0.18, nLat * 1.45 + 0.5));

    // Broad atmospheric belts & sheared cyclone wisps (no sharp uniform zebra stripes)
    float broadBelts = sin(nLat * 2.25 + nFlow.r * 0.95 + 0.6) * 0.5 + 0.5;
    float midZones = sin(nLat * 4.15 - nSwirl.r * 1.45) * 0.5 + 0.5;
    float shear = nSwirl.g * 0.6 + nFine.b * 0.4;

    vec3 polarNight = vec3(0.016, 0.026, 0.088);
    vec3 deepCobalt = vec3(0.048, 0.105, 0.32);
    vec3 glacierBlue = vec3(0.135, 0.265, 0.56);
    vec3 violetZone = vec3(0.21, 0.155, 0.42);
    vec3 creamLavender = vec3(0.52, 0.44, 0.78);

    vec3 albedo = mix(polarNight, deepCobalt, smoothstep(0.18, 0.84, broadBelts));
    albedo = mix(albedo, glacierBlue, smoothstep(0.32, 0.82, midZones * 0.62 + shear * 0.38) * 0.82);
    albedo = mix(albedo, violetZone, smoothstep(0.44, 0.86, nSwirl.r * 0.7 + broadBelts * 0.3) * 0.52);
    albedo = mix(albedo, creamLavender, smoothstep(0.66, 0.94, nFine.b * 0.55 + midZones * 0.45) * 0.32);

    float polarShade = 1.0 - smoothstep(0.56, 1.0, abs(nLat)) * 0.46;
    float ndotv = clamp(dot(n, v), 0.0, 1.0);
    float limbDark = pow(max(0.06, ndotv), 0.32);

    float twilight = exp(-pow(sunDot * 4.0, 2.0)) * 0.16;
    vec3 lit = albedo * polarShade * limbDark * (nightAmbient + terminator * 1.08);
    lit += vec3(0.22, 0.14, 0.42) * twilight * albedo;

    // Restrained backlit Rayleigh atmospheric rim strictly favoring sunlit crescent
    float fresnel = pow(max(0.001, 1.0 - ndotv), 4.0);
    float rimSunMask = 0.08 + 0.92 * smoothstep(-0.18, 0.68, sunDot);
    lit += vec3(0.42, 0.5, 0.92) * fresnel * rimSunMask * (0.42 + uFinale * 0.14);

    gl_FragColor = vec4(lit, 1.0);
  }
`

const GAS_RING_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const GAS_RING_FRAGMENT_SHADER = `
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    float r = length(vLocalPos.xy);
    float t = clamp((r - 3.35) / 1.55, 0.0, 1.0);
    if (t <= 0.0 || t >= 1.0) discard;

    float profile = smoothstep(0.0, 0.18, t) * smoothstep(1.0, 0.82, t);
    float division = 1.0 - smoothstep(0.075, 0.0, abs(t - 0.56)) * 0.78;
    float fineRings = 0.62 + 0.38 * sin(t * 36.0) * cos(t * 13.0);

    vec3 sunDir = normalize(vec3(0.76, 0.42, 0.48));
    vec3 rel = vWorldPos - uPlanetCenter;
    float proj = dot(rel, sunDir);
    float shadowMask = 1.0;
    if (proj < 0.0) {
      float perpDist = length(rel - sunDir * proj);
      shadowMask = smoothstep(uPlanetRadius * 0.9, uPlanetRadius * 1.12, perpDist);
    }

    vec3 ringCol = mix(vec3(0.22, 0.28, 0.58), vec3(0.56, 0.46, 0.84), t);
    ringCol = mix(ringCol, vec3(0.76, 0.64, 0.9), smoothstep(0.62, 0.94, fineRings) * 0.38);
    float alpha = profile * division * fineRings * (0.035 + 0.23 * shadowMask);

    gl_FragColor = vec4(ringCol * (0.22 + 0.85 * shadowMask), alpha);
  }
`

const DARK_MOON_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform float uFinale;
  varying vec3 vNormal;
  varying vec3 vPos;
  varying vec3 vViewPos;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    vec3 sunDir = normalize(vec3(-0.62, 0.46, 0.58));

    vec2 pUv = vec2(atan(vPos.z, vPos.x) * 0.3183 + 0.5, vPos.y * 0.55 + 0.5);
    vec4 cr = texture2D(uNoiseTex, pUv * 1.8);
    float craters = cr.r;
    float micro = cr.a;

    float sunDot = dot(n, sunDir) + (craters - 0.5) * 0.22;
    float terminator = smoothstep(-0.1, 0.48, sunDot);

    vec3 deepBasalt = vec3(0.02, 0.02, 0.055);
    vec3 craterSlate = vec3(0.09, 0.078, 0.18);
    vec3 coolHighlight = vec3(0.32, 0.28, 0.48);

    vec3 surf = mix(deepBasalt, craterSlate, smoothstep(0.28, 0.72, craters));
    surf = mix(surf, coolHighlight, smoothstep(0.55, 0.85, micro) * 0.4);

    vec3 lit = surf * (0.03 + terminator * 0.94);
    float ndotv = clamp(dot(n, v), 0.0, 1.0);
    float rim = pow(max(0.001, 1.0 - ndotv), 4.0) * (0.14 + 0.86 * smoothstep(-0.2, 0.6, sunDot));
    lit += vec3(0.46, 0.44, 0.74) * rim * (0.32 + uFinale * 0.14);

    gl_FragColor = vec4(lit, 1.0);
  }
`

const PLANET_VERTEX_SHADER = `
  varying vec3 vNormal;
  varying vec3 vPos;
  varying vec3 vViewPos;
  void main() {
    vPos = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPosition.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`

/**
 * Modular deep-space background engine powering a 3-layer optical starfield,
 * 3-depth domain-warped irregular cosmic nebula layers with carved dust lanes,
 * broad-banded shadowed Gas Giant & Dark Moon, differential scroll parallax,
 * desktop cursor parallax, and rare faint shooting stars.
 */
export default function GalaxyBackgroundEngine({
  phase,
  selectedMemoryId,
  memoriesScrollRef,
  reducedMotion,
}) {
  const { size, gl } = useThree()
  const isMobile = size.width < 768
  const isMemories = phase === 'memories'
  const hasSelection = Boolean(selectedMemoryId)

  const distantGroupRef = useRef(null)
  const midStarGroupRef = useRef(null)
  const dustGroupRef = useRef(null)
  const distantMatRef = useRef(null)
  const midStarMatRef = useRef(null)
  const dustMatRef = useRef(null)
  const farNebulaRef = useRef(null)
  const farNebulaMatRef = useRef(null)
  const midNebulaRef = useRef(null)
  const midNebulaMatRef = useRef(null)
  const nearWispRef = useRef(null)
  const nearWispMatRef = useRef(null)
  const gasGiantGroupRef = useRef(null)
  const gasGiantMeshRef = useRef(null)
  const gasGiantMatRef = useRef(null)
  const gasRingMatRef = useRef(null)
  const darkMoonGroupRef = useRef(null)
  const darkMoonMeshRef = useRef(null)
  const darkMoonMatRef = useRef(null)

  const shooting1Ref = useRef(null)
  const shooting2Ref = useRef(null)
  const pointerParallaxRef = useRef({ x: 0, y: 0 })
  const shootStateRef = useRef({
    s1: { timer: 7.5, active: false, progress: 0 },
    s2: { timer: 18.5, active: false, progress: 0 },
    lastFinaleBurst: false,
  })

  // Gentle desktop-only pointer parallax (suppressed on mobile/touch & reduced-motion)
  useEffect(() => {
    if (isMobile || reducedMotion || typeof window === 'undefined') {
      pointerParallaxRef.current = { x: 0, y: 0 }
      return undefined
    }
    const onPointerMove = (e) => {
      if (e.pointerType === 'touch') return
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1
      pointerParallaxRef.current.x = THREE.MathUtils.clamp(nx, -1, 1)
      pointerParallaxRef.current.y = THREE.MathUtils.clamp(ny, -1, 1)
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => window.removeEventListener('pointermove', onPointerMove)
  }, [isMobile, reducedMotion])

  const distantStarGeo = useMemo(
    () =>
      createStarLayerGeometry({
        count: reducedMotion ? 520 : isMobile ? 1050 : 2450,
        minRadius: 36,
        maxRadius: 98,
        minSize: 0.75,
        maxSize: 1.85,
        minAlpha: 0.22,
        maxAlpha: 0.92,
        paletteHex: ['#F2F5FF', '#BFD7FF', '#DDD4FF', '#FFE6C7', '#FFD0EB'],
        weights: [0.48, 0.32, 0.1, 0.06, 0.04],
        salt: 11,
        zBias: -15,
        flattenY: 0.72,
        flareChance: 0.0,
      }),
    [isMobile, reducedMotion],
  )

  const midStarGeo = useMemo(
    () =>
      createStarLayerGeometry({
        count: reducedMotion ? 130 : isMobile ? 215 : 480,
        minRadius: 18,
        maxRadius: 36,
        minSize: 1.05,
        maxSize: 2.35,
        minAlpha: 0.3,
        maxAlpha: 0.96,
        paletteHex: ['#F5F7FF', '#BED7FF', '#DCCBFF', '#FFE8CC', '#FFC8EB'],
        weights: [0.5, 0.26, 0.11, 0.08, 0.05],
        salt: 89,
        zBias: -8,
        flattenY: 0.68,
        flareChance: 0.04,
      }),
    [isMobile, reducedMotion],
  )

  const dustGeo = useMemo(
    () =>
      createDustGeometry(
        reducedMotion ? 16 : isMobile ? 32 : 76,
        12.5,
        7.2,
        -4.5,
        4.4,
        173,
      ),
    [isMobile, reducedMotion],
  )

  useEffect(() => {
    return () => {
      distantStarGeo.dispose()
      midStarGeo.dispose()
      dustGeo.dispose()
    }
  }, [distantStarGeo, midStarGeo, dustGeo])

  const noiseLUT = useMemo(() => getCosmicNoiseLUT(), [])
  const fallbackNebulaTex = useMemo(() => createFallbackNebulaTexture(), [])
  const ringTexture = useMemo(() => createRingTexture(), [])
  const shootingTrailTex = useMemo(() => createShootingTrailTexture(), [])

  useEffect(() => {
    return () => {
      if (fallbackNebulaTex) fallbackNebulaTex.dispose()
      if (ringTexture) ringTexture.dispose()
      if (shootingTrailTex) shootingTrailTex.dispose()
    }
  }, [fallbackNebulaTex, ringTexture, shootingTrailTex])

  const dpr = Math.min(gl.getPixelRatio ? gl.getPixelRatio() : 1, 1.5)

  const distantStarUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
      uTwinkleStrength: { value: 0.24 },
      uDistScale: { value: 44.0 },
      uGlobalAlpha: { value: 0.94 },
      uSoftness: { value: 2.3 },
      uMaxPointSize: { value: 2.75 },
    }),
    [dpr],
  )

  const midStarUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
      uTwinkleStrength: { value: 0.5 },
      uDistScale: { value: 24.0 },
      uGlobalAlpha: { value: 0.95 },
      uSoftness: { value: 1.95 },
      uMaxPointSize: { value: 3.85 },
    }),
    [dpr],
  )

  const dustUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
      uTwinkleStrength: { value: 0.36 },
      uDistScale: { value: 10.5 },
      uGlobalAlpha: { value: 0.52 },
      uSoftness: { value: 1.1 },
      uMaxPointSize: { value: 2.5 },
    }),
    [dpr],
  )

  const farNebulaUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uFinale: { value: 0 },
    }),
    [noiseLUT],
  )

  const midNebulaUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uFinale: { value: 0 },
      uHasSelection: { value: 0 },
    }),
    [noiseLUT],
  )

  const nearWispUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uFinale: { value: 0 },
      uHasSelection: { value: 0 },
    }),
    [noiseLUT],
  )

  const gasGiantUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uTime: { value: 0 },
      uFinale: { value: 0 },
    }),
    [noiseLUT],
  )

  const gasBasePos = useMemo(
    () => (isMobile ? [-5.2, 5.1, -24.5] : [-10.6, 3.85, -21.5]),
    [isMobile],
  )
  const moonBasePos = useMemo(
    () => (isMobile ? [5.2, -3.5, -24.0] : [13.2, -2.05, -23.0]),
    [isMobile],
  )

  const gasRingUniforms = useMemo(
    () => ({
      uPlanetCenter: { value: new THREE.Vector3(-10.6, 3.85, -21.5) },
      uPlanetRadius: { value: 2.65 },
    }),
    [],
  )

  const darkMoonUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uFinale: { value: 0 },
    }),
    [noiseLUT],
  )

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.05)
    const tNow = state.clock.elapsedTime
    const p = isMemories ? memoriesScrollRef?.current?.progress ?? 0 : 0
    const timeline = isMemories ? getChapterTimelineState(p) : null
    const finale = timeline ? Math.max(timeline.heartFormationWeight * 0.65, timeline.finaleWeight) : 0
    const focusCalm = timeline ? timeline.focusCalm : 0
    const calmFactor = hasSelection ? 0.35 : Math.max(0.45, 1.0 - focusCalm * 0.42)

    if (!reducedMotion) {
      if (distantMatRef.current) distantMatRef.current.uniforms.uTime.value = tNow
      if (midStarMatRef.current) {
        midStarMatRef.current.uniforms.uTime.value = tNow * calmFactor + tNow * (1 - calmFactor) * 0.4
      }
      if (dustMatRef.current) dustMatRef.current.uniforms.uTime.value = tNow
      if (farNebulaMatRef.current) farNebulaMatRef.current.uniforms.uTime.value = tNow
      if (midNebulaMatRef.current) midNebulaMatRef.current.uniforms.uTime.value = tNow
      if (nearWispMatRef.current) nearWispMatRef.current.uniforms.uTime.value = tNow
      if (gasGiantMatRef.current) gasGiantMatRef.current.uniforms.uTime.value = tNow

      if (distantGroupRef.current) {
        distantGroupRef.current.rotation.y += safeDelta * 0.003 * calmFactor
      }
      if (midStarGroupRef.current) {
        midStarGroupRef.current.rotation.y += safeDelta * 0.007 * calmFactor
      }
      if (gasGiantMeshRef.current) {
        gasGiantMeshRef.current.rotation.y += safeDelta * 0.014
      }
      if (darkMoonMeshRef.current) {
        darkMoonMeshRef.current.rotation.y -= safeDelta * 0.011
      }
    }

    // Layered reversible parallax keyed continuously to GSAP ScrollTrigger progress (distant < mid < foreground)
    const dAmp = isMobile ? 0.52 : 1.0
    const bgDamp = reducedMotion ? 24 : 9.0
    if (distantGroupRef.current) {
      const targetY = isMemories ? (p - 0.5) * 0.24 * dAmp : 0
      distantGroupRef.current.position.y = THREE.MathUtils.damp(
        distantGroupRef.current.position.y,
        targetY,
        bgDamp,
        safeDelta,
      )
    }

    if (midStarGroupRef.current) {
      const targetY = isMemories ? (p - 0.5) * 1.1 * dAmp : 0
      const targetZ = isMemories ? p * 0.88 * dAmp : 0
      midStarGroupRef.current.position.y = THREE.MathUtils.damp(
        midStarGroupRef.current.position.y,
        targetY,
        bgDamp,
        safeDelta,
      )
      midStarGroupRef.current.position.z = THREE.MathUtils.damp(
        midStarGroupRef.current.position.z,
        targetZ,
        bgDamp,
        safeDelta,
      )
    }

    if (dustGroupRef.current) {
      const ptrX = isMemories && !isMobile && !reducedMotion ? pointerParallaxRef.current.x * 0.28 : 0
      const ptrY = isMemories && !isMobile && !reducedMotion ? -pointerParallaxRef.current.y * 0.2 : 0
      const targetX = (isMemories ? (p - 0.5) * -1.2 * dAmp : 0) + ptrX
      const targetY = (isMemories ? (p - 0.5) * 3.2 * dAmp : 0) + ptrY
      const targetZ = isMemories ? p * 2.25 * dAmp : 0
      dustGroupRef.current.position.x = THREE.MathUtils.damp(dustGroupRef.current.position.x, targetX, bgDamp, safeDelta)
      dustGroupRef.current.position.y = THREE.MathUtils.damp(dustGroupRef.current.position.y, targetY, bgDamp, safeDelta)
      dustGroupRef.current.position.z = THREE.MathUtils.damp(dustGroupRef.current.position.z, targetZ, bgDamp, safeDelta)
    }
    if (dustMatRef.current) {
      dustMatRef.current.uniforms.uGlobalAlpha.value = THREE.MathUtils.damp(
        dustMatRef.current.uniforms.uGlobalAlpha.value,
        isMemories ? (hasSelection ? 0.34 : 0.56 + finale * 0.08) : 0.36,
        4,
        safeDelta,
      )
    }

    if (isMemories) {
      if (farNebulaMatRef.current) {
        farNebulaMatRef.current.uniforms.uScroll.value = THREE.MathUtils.damp(
          farNebulaMatRef.current.uniforms.uScroll.value,
          p,
          bgDamp,
          safeDelta,
        )
        farNebulaMatRef.current.uniforms.uFinale.value = THREE.MathUtils.damp(
          farNebulaMatRef.current.uniforms.uFinale.value,
          finale,
          bgDamp,
          safeDelta,
        )
      }

      if (midNebulaMatRef.current) {
        midNebulaMatRef.current.uniforms.uScroll.value = THREE.MathUtils.damp(
          midNebulaMatRef.current.uniforms.uScroll.value,
          p,
          bgDamp,
          safeDelta,
        )
        midNebulaMatRef.current.uniforms.uFinale.value = THREE.MathUtils.damp(
          midNebulaMatRef.current.uniforms.uFinale.value,
          finale,
          bgDamp,
          safeDelta,
        )
        midNebulaMatRef.current.uniforms.uHasSelection.value = THREE.MathUtils.damp(
          midNebulaMatRef.current.uniforms.uHasSelection.value,
          hasSelection ? 1 : 0,
          bgDamp,
          safeDelta,
        )
      }

      if (nearWispMatRef.current) {
        nearWispMatRef.current.uniforms.uScroll.value = THREE.MathUtils.damp(
          nearWispMatRef.current.uniforms.uScroll.value,
          p,
          bgDamp,
          safeDelta,
        )
        nearWispMatRef.current.uniforms.uFinale.value = THREE.MathUtils.damp(
          nearWispMatRef.current.uniforms.uFinale.value,
          finale,
          bgDamp,
          safeDelta,
        )
        nearWispMatRef.current.uniforms.uHasSelection.value = THREE.MathUtils.damp(
          nearWispMatRef.current.uniforms.uHasSelection.value,
          hasSelection ? 1 : 0,
          bgDamp,
          safeDelta,
        )
      }

      const dampedFinale = farNebulaMatRef.current ? farNebulaMatRef.current.uniforms.uFinale.value : finale
      if (gasGiantMatRef.current) gasGiantMatRef.current.uniforms.uFinale.value = dampedFinale
      if (darkMoonMatRef.current) darkMoonMatRef.current.uniforms.uFinale.value = dampedFinale

      if (farNebulaRef.current) {
        farNebulaRef.current.position.y = THREE.MathUtils.damp(
          farNebulaRef.current.position.y,
          (p - 0.5) * 0.55 * dAmp,
          bgDamp,
          safeDelta,
        )
        farNebulaRef.current.position.x = THREE.MathUtils.damp(
          farNebulaRef.current.position.x,
          (p - 0.5) * -0.4 * dAmp,
          bgDamp,
          safeDelta,
        )
      }

      if (midNebulaRef.current) {
        const ptrNebX = !isMobile && !reducedMotion ? pointerParallaxRef.current.x * 0.16 : 0
        const ptrNebY = !isMobile && !reducedMotion ? -pointerParallaxRef.current.y * 0.11 : 0
        midNebulaRef.current.position.y = THREE.MathUtils.damp(
          midNebulaRef.current.position.y,
          (p - 0.5) * 1.45 * dAmp + ptrNebY,
          bgDamp,
          safeDelta,
        )
        midNebulaRef.current.position.x = THREE.MathUtils.damp(
          midNebulaRef.current.position.x,
          (p - 0.5) * 0.9 * dAmp + ptrNebX,
          bgDamp,
          safeDelta,
        )
      }

      if (nearWispRef.current) {
        const ptrNearX = !isMobile && !reducedMotion ? pointerParallaxRef.current.x * 0.25 : 0
        const ptrNearY = !isMobile && !reducedMotion ? -pointerParallaxRef.current.y * 0.18 : 0
        nearWispRef.current.position.y = THREE.MathUtils.damp(
          nearWispRef.current.position.y,
          (p - 0.5) * 2.3 * dAmp + ptrNearY,
          bgDamp,
          safeDelta,
        )
        nearWispRef.current.position.x = THREE.MathUtils.damp(
          nearWispRef.current.position.x,
          (p - 0.5) * -1.35 * dAmp + ptrNearX,
          bgDamp,
          safeDelta,
        )
      }

      // Parallax drift on distant Gas Giant + sync world position into ring shadow shader
      if (gasGiantGroupRef.current) {
        const gTargetX = gasBasePos[0] + p * 1.95 * dAmp
        const gTargetY = gasBasePos[1] - p * 1.0 * dAmp
        const gTargetZ = gasBasePos[2] + p * 1.35
        gasGiantGroupRef.current.position.x = THREE.MathUtils.damp(
          gasGiantGroupRef.current.position.x,
          gTargetX,
          bgDamp,
          safeDelta,
        )
        gasGiantGroupRef.current.position.y = THREE.MathUtils.damp(
          gasGiantGroupRef.current.position.y,
          gTargetY,
          bgDamp,
          safeDelta,
        )
        gasGiantGroupRef.current.position.z = THREE.MathUtils.damp(
          gasGiantGroupRef.current.position.z,
          gTargetZ,
          bgDamp,
          safeDelta,
        )
        if (gasRingMatRef.current) {
          gasRingMatRef.current.uniforms.uPlanetCenter.value.copy(gasGiantGroupRef.current.position)
        }
      }

      if (darkMoonGroupRef.current) {
        const mTargetX = moonBasePos[0] - p * 1.45 * dAmp
        const mTargetY = moonBasePos[1] + p * 1.0 * dAmp
        const mTargetZ = moonBasePos[2] + p * 0.9
        darkMoonGroupRef.current.position.x = THREE.MathUtils.damp(
          darkMoonGroupRef.current.position.x,
          mTargetX,
          3.5,
          safeDelta,
        )
        darkMoonGroupRef.current.position.y = THREE.MathUtils.damp(
          darkMoonGroupRef.current.position.y,
          mTargetY,
          3.5,
          safeDelta,
        )
        darkMoonGroupRef.current.position.z = THREE.MathUtils.damp(
          darkMoonGroupRef.current.position.z,
          mTargetZ,
          3.5,
          safeDelta,
        )
      }

      // Rare upper-sky peripheral shooting stars
      if (!reducedMotion) {
        const ss = shootStateRef.current
        if (p >= 0.85 && !ss.lastFinaleBurst && !ss.s1.active) {
          ss.s1.active = true
          ss.s1.progress = 0
          ss.lastFinaleBurst = true
        } else if (p < 0.72) {
          ss.lastFinaleBurst = false
        }

        const updateStreak = (mesh, s, startPos, deltaPos, interval) => {
          if (!mesh) return
          if (!s.active) {
            s.timer -= safeDelta
            if (s.timer <= 0) {
              s.active = true
              s.progress = 0
              s.timer = interval
            }
            mesh.visible = false
          } else {
            s.progress += safeDelta * 0.92
            if (s.progress >= 1) {
              s.active = false
              mesh.visible = false
            } else {
              mesh.visible = true
              const k = s.progress
              mesh.position.set(
                startPos[0] + k * deltaPos[0],
                startPos[1] + k * deltaPos[1],
                startPos[2],
              )
              mesh.material.opacity = Math.sin(k * Math.PI) * (hasSelection ? 0.3 : 0.48)
            }
          }
        }

        updateStreak(shooting1Ref.current, ss.s1, [-9.5, 4.9, -12.5], [14.5, -2.5], 16.0)
        updateStreak(shooting2Ref.current, ss.s2, [9.2, 4.5, -14.2], [-13.8, -2.2], 24.0)
      }
    }
  })

  return (
    <group>
      {/* Layer A: Deep distant crisp pinpoint stars */}
      <group ref={distantGroupRef}>
        <points geometry={distantStarGeo} frustumCulled={false}>
          <shaderMaterial
            ref={distantMatRef}
            uniforms={distantStarUniforms}
            vertexShader={STAR_VERTEX_SHADER}
            fragmentShader={STAR_FRAGMENT_SHADER}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>

      {/* Layer B: Mid-depth asynchronously twinkling stars with rare subtle glints */}
      <group ref={midStarGroupRef}>
        <points geometry={midStarGeo} frustumCulled={false}>
          <shaderMaterial
            ref={midStarMatRef}
            uniforms={midStarUniforms}
            vertexShader={STAR_VERTEX_SHADER}
            fragmentShader={STAR_FRAGMENT_SHADER}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>

      {/* Layer C: Sparse foreground cosmic specks with strongest parallax */}
      <group ref={dustGroupRef}>
        <points geometry={dustGeo} frustumCulled={false}>
          <shaderMaterial
            ref={dustMatRef}
            uniforms={dustUniforms}
            vertexShader={STAR_VERTEX_SHADER}
            fragmentShader={STAR_FRAGMENT_SHADER}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>

      {/* Memories Multi-Depth Nebulae, Peripheral Planets, & Occasional Shooting Stars */}
      {isMemories ? (
        <group>
          {/* Multiscale irregular canvas-noise nebula fallback */}
          {fallbackNebulaTex ? (
            <mesh position={[0, 0, -31]} frustumCulled={false}>
              <planeGeometry args={[98, 60]} />
              <meshBasicMaterial
                map={fallbackNebulaTex}
                transparent
                opacity={0.34}
                depthWrite={false}
              />
            </mesh>
          ) : null}

          {/* Nebula Depth 1: Far deep indigo clouds & dark dust lanes (normal alpha blend) */}
          <mesh ref={farNebulaRef} position={[0, 0, -28]} frustumCulled={false}>
            <planeGeometry args={[94, 58]} />
            <shaderMaterial
              ref={farNebulaMatRef}
              uniforms={farNebulaUniforms}
              vertexShader={`
                varying vec2 vUv;
                void main() {
                  vUv = uv;
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `}
              fragmentShader={NEBULA_FAR_FRAGMENT}
              transparent
              depthWrite={false}
            />
          </mesh>

          {/* Nebula Depth 2: Asymmetric cobalt, muted purple & magenta emission regions */}
          <mesh ref={midNebulaRef} position={[0, 0.2, -18.5]} frustumCulled={false}>
            <planeGeometry args={[68, 42]} />
            <shaderMaterial
              ref={midNebulaMatRef}
              uniforms={midNebulaUniforms}
              vertexShader={`
                varying vec2 vUv;
                void main() {
                  vUv = uv;
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `}
              fragmentShader={NEBULA_MID_FRAGMENT}
              transparent
              depthWrite={false}
            />
          </mesh>

          {/* Nebula Depth 3: Closer ionized lavender-pink cloud filaments for strong parallax */}
          <mesh ref={nearWispRef} position={[0, 0.1, -11.5]} frustumCulled={false}>
            <planeGeometry args={[46, 30]} />
            <shaderMaterial
              ref={nearWispMatRef}
              uniforms={nearWispUniforms}
              vertexShader={`
                varying vec2 vUv;
                void main() {
                  vUv = uv;
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `}
              fragmentShader={NEBULA_NEAR_WISP_FRAGMENT}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Planet A: Distant Gas Giant with broad atmospheric belts, limb darkening, & shadowed ring */}
          <group ref={gasGiantGroupRef} position={gasBasePos} scale={isMobile ? 0.6 : 1}>
            <mesh ref={gasGiantMeshRef}>
              <sphereGeometry args={[2.65, 48, 36]} />
              <shaderMaterial
                ref={gasGiantMatRef}
                uniforms={gasGiantUniforms}
                vertexShader={PLANET_VERTEX_SHADER}
                fragmentShader={GAS_GIANT_FRAGMENT}
              />
            </mesh>
            <mesh rotation={[1.24, 0.36, -0.24]}>
              <ringGeometry args={[3.35, 4.9, 84]} />
              <shaderMaterial
                ref={gasRingMatRef}
                uniforms={gasRingUniforms}
                vertexShader={GAS_RING_VERTEX_SHADER}
                fragmentShader={GAS_RING_FRAGMENT_SHADER}
                transparent
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>

          {/* Planet B: Smaller dark cratered world on opposite deep periphery */}
          <group ref={darkMoonGroupRef} position={moonBasePos} scale={isMobile ? 0.7 : 1}>
            <mesh ref={darkMoonMeshRef}>
              <sphereGeometry args={[0.92, 34, 26]} />
              <shaderMaterial
                ref={darkMoonMatRef}
                uniforms={darkMoonUniforms}
                vertexShader={PLANET_VERTEX_SHADER}
                fragmentShader={DARK_MOON_FRAGMENT}
              />
            </mesh>
          </group>

          {/* Occasional upper-periphery shooting stars */}
          {!reducedMotion && shootingTrailTex ? (
            <>
              <mesh ref={shooting1Ref} rotation={[0, 0, -0.17]} visible={false}>
                <planeGeometry args={[1.95, 0.032]} />
                <meshBasicMaterial
                  map={shootingTrailTex}
                  color="#E8ECFF"
                  transparent
                  opacity={0}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
              <mesh ref={shooting2Ref} rotation={[0, 0, Math.PI + 0.16]} visible={false}>
                <planeGeometry args={[1.7, 0.028]} />
                <meshBasicMaterial
                  map={shootingTrailTex}
                  color="#FFE0BF"
                  transparent
                  opacity={0}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            </>
          ) : null}
        </group>
      ) : null}
    </group>
  )
}
