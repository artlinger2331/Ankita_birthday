import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getConstellationLayout } from '../utils/sceneLayout.js'
import { getChapterTimelineState } from '../utils/memoriesTimeline.js'
import { AsteroidBeltAndMoons, CosmicComets } from './CosmicBackgroundObjects.jsx'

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
 * with a tilted Milky Way dust-lane sweep as a deep volumetric backing layer.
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
    const cosR = 0.8
    const sinR = 0.6
    for (let k = 0; k < 4; k++) {
      v += amp * n2(px, py, s + k * 7)
      const nx = (px * cosR - py * sinR) * 2.02
      const ny = (px * sinR + py * cosR) * 2.04
      px = nx
      py = ny
      amp *= 0.5
    }
    return v
  }

  for (let y = 0; y < h; y++) {
    const ny = y / h
    for (let x = 0; x < w; x++) {
      const nx = x / w
      const warpX = fbm2(nx * 2.8, ny * 2.1, 11)
      const warpY = fbm2(nx * 2.6 + 4.1, ny * 2.0 + 1.9, 23)
      const cloud = fbm2(nx * 3.1 + warpX * 1.5, ny * 2.3 + warpY * 1.4, 37)
      const dust = fbm2(nx * 5.0 - warpX * 1.0, ny * 3.8 + warpY * 0.8, 71)
      const bandCoord = (ny - 0.52) - (nx - 0.5) * 0.36 + (warpX - 0.5) * 0.22
      const milkyBand = Math.exp(-(bandCoord * bandCoord) * 10.5)
      const cx = (nx - 0.5) * 1.3
      const cy = (ny - 0.5) * 1.15
      const vign = Math.max(0, 1 - Math.hypot(cx, cy) * 1.08)
      const lane = 1 - Math.max(0, (dust - 0.46) * 1.72)
      const d = Math.max(0, (cloud - 0.30) * 1.65) * vign * lane * (0.48 + 0.52 * milkyBand)

      const idx = (y * w + x) * 4
      data[idx] = Math.round(24 + warpX * 68 + milkyBand * 22)
      data[idx + 1] = Math.round(18 + (1 - warpY) * 38 + milkyBand * 12)
      data[idx + 2] = Math.round(68 + cloud * 102 + milkyBand * 26)
      data[idx + 3] = Math.round(Math.min(1, d) * 180)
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

const ATMOSPHERE_RIM_VERTEX = `
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const ATMOSPHERE_RIM_FRAGMENT = `
  uniform vec3 uColor;
  uniform vec3 uTwilightColor;
  uniform vec3 uSunDir;
  uniform float uIntensity;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(vViewDir);
    float ndotv = clamp(dot(n, v), 0.0, 1.0);
    float rim = pow(max(0.001, 1.0 - ndotv), 5.2);
    float sunDot = dot(n, normalize(uSunDir));
    float dayMask = smoothstep(-0.2, 0.55, sunDot);
    float twilightMask = exp(-pow((sunDot + 0.04) * 4.2, 2.0));
    vec3 limbCol = mix(uColor, uTwilightColor, twilightMask * 0.72);
    float alpha = clamp(rim * (0.04 + 0.96 * dayMask) * uIntensity, 0.0, 0.34);
    gl_FragColor = vec4(limbCol, alpha);
  }
`

const NEBULA_FAR_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uScroll;
  uniform float uFinale;
  varying vec2 vUv;

  const mat2 OCT_ROT_A = mat2(0.80, -0.60, 0.60, 0.80);
  const mat2 OCT_ROT_B = mat2(-0.54, -0.84, 0.84, -0.54);

  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(1.42, 0.9) + vec2(uScroll * 0.04, uScroll * 0.03) + vec2(0.18, 0.42);

    vec4 n0 = texture2D(uNoiseTex, p + vec2(uTime * 0.0007, 0.0));
    vec4 n1 = texture2D(uNoiseTex, (OCT_ROT_A * p) * 1.48 + n0.rg * 0.46 + vec2(0.31, 0.17));
    vec4 n2 = texture2D(uNoiseTex, (OCT_ROT_B * p) * 3.18 - n1.gr * 0.44 + vec2(0.55, 0.72));

    float macroGas = mix(n1.r, n2.r, 0.34);
    float td = mix(n2.b, n1.b, 0.34);
    float tendrils = td * td;
    float dustLanes = smoothstep(0.45, 0.74, mix(n2.a, n1.a, 0.38));

    // Irregular skewed galactic dust arm sweep (avoids round circular masks)
    vec2 warpArm = (uv - 0.5) + (n0.rg - 0.5) * 0.24 - (n1.ba - 0.5) * 0.10;
    vec2 sweepUv = vec2(
      warpArm.x * 1.18 + warpArm.y * 0.52,
      warpArm.y * 1.24 - warpArm.x * 0.36
    );
    float galacticEnvelope = smoothstep(0.96, 0.16, length(sweepUv));

    vec3 voidBlue = vec3(0.002, 0.004, 0.013);
    vec3 deepIndigo = vec3(0.017, 0.034, 0.128);
    vec3 cobaltGas = vec3(0.056, 0.136, 0.395);
    vec3 mutedPurple = vec3(0.132, 0.064, 0.275);
    vec3 roseMagenta = vec3(0.40, 0.15, 0.36);
    vec3 lavenderRim = vec3(0.36, 0.27, 0.62);

    float gasBody = smoothstep(0.33, 0.78, macroGas);
    vec3 col = mix(voidBlue, deepIndigo, smoothstep(0.24, 0.62, macroGas));
    col = mix(col, cobaltGas, smoothstep(0.38, 0.80, n0.r * 0.4 + macroGas * 0.6) * 0.86);
    col = mix(col, mutedPurple, smoothstep(0.45, 0.84, n1.g) * 0.68);
    col = mix(col, roseMagenta, smoothstep(0.54, 0.88, tendrils * 0.7 + n1.b * 0.3) * 0.40);
    col = mix(col, lavenderRim, smoothstep(0.38, 0.82, tendrils) * 0.48);

    col *= mix(1.0, 0.09, dustLanes * 0.90);

    float edgeCalm = 1.0 - uFinale * 0.22 * smoothstep(0.32, 0.88, length(sweepUv));
    float alpha = (gasBody * 0.70 + tendrils * 0.30) * galacticEnvelope * (1.0 - dustLanes * 0.40) * edgeCalm;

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

  const mat2 OCT_ROT_M1 = mat2(0.76, 0.65, -0.65, 0.76);
  const mat2 OCT_ROT_M2 = mat2(-0.68, 0.73, -0.73, -0.68);

  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(1.65, 1.06) + vec2(uScroll * 0.09, uScroll * 0.06) + vec2(0.64, 0.28);

    vec4 n0 = texture2D(uNoiseTex, p + vec2(uTime * 0.001, -uTime * 0.0008));
    vec4 n1 = texture2D(uNoiseTex, (OCT_ROT_M1 * p) * 1.56 + n0.rg * 0.48 + vec2(0.22, 0.53));
    vec4 n2 = texture2D(uNoiseTex, (OCT_ROT_M2 * p) * 3.35 - n1.gr * 0.42 + vec2(0.41, 0.19));
    vec4 n3 = texture2D(uNoiseTex, (OCT_ROT_M1 * p) * 6.75 + n2.rg * 0.32 + vec2(0.73, 0.11));

    float billow = mix(n1.r, n0.g, 0.32);
    float ff = mix(n2.b, n3.b, 0.58);
    float fineFilaments = ff * ff * (0.4 + 0.6 * ff);
    float mediumWisps = n1.b * n1.b;
    float sharpDust = smoothstep(0.46, 0.74, mix(n2.a, n3.a, 0.48));

    // Warped irregular organic spiral arms + quieter center pocket keeping heading/cards sharp
    vec2 wUv = uv + (n0.rg - 0.5) * 0.25 - (n1.ba - 0.5) * 0.13;
    float bandDiffA = ((wUv.y - 0.52) - (wUv.x - 0.5) * 0.58) * 3.2;
    float bandDiffB = ((wUv.y - 0.44) + (wUv.x - 0.5) * 0.42) * 3.6;
    float diagBandA = exp(-(bandDiffA * bandDiffA));
    float diagBandB = exp(-(bandDiffB * bandDiffB));
    float flankWeight = smoothstep(0.10, 0.42, abs(uv.x - 0.5));
    float regionMask = max(diagBandA, diagBandB * 0.82) * mix(0.46, 1.0, flankWeight);

    float scrollWarmth = smoothstep(0.18, 0.86, uScroll);

    vec3 deepSlateBlue = vec3(0.018, 0.038, 0.13);
    vec3 cobaltGas = vec3(0.072, 0.178, 0.47);
    vec3 softViolet = vec3(0.19, 0.092, 0.40);
    vec3 mutedMagenta = vec3(0.48, 0.125, 0.38);
    vec3 roseGoldWisp = vec3(0.72, 0.36, 0.54);
    vec3 lavenderHighlight = vec3(0.52, 0.40, 0.86);

    float blueArmBias = diagBandA;
    vec3 col = mix(deepSlateBlue, cobaltGas, smoothstep(0.32, 0.74, billow) * (0.62 + 0.55 * blueArmBias));
    col = mix(col, softViolet, smoothstep(0.44, 0.82, n1.g * 0.55 + billow * 0.45) * (0.88 - 0.32 * blueArmBias));
    col = mix(col, mutedMagenta, smoothstep(0.38, 0.82, mediumWisps * 0.65 + n0.b * 0.35) * (0.38 + 0.34 * scrollWarmth));
    col = mix(col, roseGoldWisp, smoothstep(0.54, 0.90, fineFilaments) * (0.16 + 0.26 * scrollWarmth));
    col = mix(col, lavenderHighlight, smoothstep(0.28, 0.74, fineFilaments) * 0.54);

    vec2 cHeart = (wUv - vec2(0.50, 0.47)) * vec2(1.32, 1.48);
    float heartPocket = exp(-dot(cHeart, cHeart) * 3.1);
    col = mix(col, mix(vec3(0.58, 0.24, 0.52), lavenderHighlight, 0.52), heartPocket * (0.14 + uFinale * 0.38) * smoothstep(0.32, 0.78, billow));

    col *= mix(1.0, 0.06, sharpDust * 0.92);

    float calmDim = mix(1.0, 0.65, uHasSelection);
    float cloudDensity = smoothstep(0.35, 0.82, billow * 0.6 + fineFilaments * 0.42 + mediumWisps * 0.18);
    float alpha = (cloudDensity * regionMask * (1.0 - sharpDust * 0.52) * 0.64 + heartPocket * uFinale * 0.09) * calmDim;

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

  const mat2 OCT_ROT_N = mat2(0.62, -0.78, 0.78, 0.62);

  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(2.15, 1.38) + vec2(uScroll * 0.14 - 0.06, uScroll * 0.1) + vec2(0.11, 0.77);

    vec4 n0 = texture2D(uNoiseTex, p + vec2(uTime * 0.0014, uTime * 0.0009));
    vec4 n1 = texture2D(uNoiseTex, (OCT_ROT_N * p) * 2.25 + n0.rg * 0.48);
    vec4 n2 = texture2D(uNoiseTex, p * 5.2 - n1.rg * 0.35);

    float fr = mix(n1.b, n2.b, 0.62);
    float filamentRidge = fr * fr * fr;
    float fineBreakup = smoothstep(0.36, 0.78, n2.a);

    vec2 centered = (uv - 0.5) * vec2(1.32, 1.15);
    float vign = smoothstep(0.92, 0.18, length(centered));

    // Crisp filamentary shock-front wisps only; zero blurry haze
    float wispMask = smoothstep(0.28, 0.74, filamentRidge) * fineBreakup * vign;
    vec3 col = mix(vec3(0.28, 0.24, 0.68), vec3(0.76, 0.34, 0.68), smoothstep(0.42, 0.82, n0.r));
    col = mix(col, vec3(0.68, 0.60, 0.98), smoothstep(0.45, 0.88, filamentRidge) * 0.64);

    float intensity = wispMask * (0.29 + uFinale * 0.14) * mix(1.0, 0.55, uHasSelection);
    gl_FragColor = vec4(col, clamp(intensity, 0.0, 0.48));
  }
`

const GAS_GIANT_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform float uFinale;
  varying vec3 vWorldNormal;
  varying vec3 vPos;
  varying vec3 vViewDir;

  // Seamless 3D directional sampling over periodic noise LUT (eliminates atan UV seams & pole pinching)
  vec4 samplePlanetNoise(vec3 d, float scaleLon, float scaleLat, float drift) {
    vec2 pA = vec2(d.x * scaleLon + drift, d.y * scaleLat + 0.5);
    vec2 pB = vec2(d.z * scaleLon - drift * 0.82, d.y * scaleLat + 0.27);
    float w = clamp(abs(d.z) / (abs(d.x) + abs(d.z) + 0.0001), 0.0, 1.0);
    w = w * w * (3.0 - 2.0 * w);
    return mix(texture2D(uNoiseTex, pA), texture2D(uNoiseTex, pB), w);
  }

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(vViewDir);
    vec3 sunDir = normalize(vec3(0.66, 0.44, 0.61));
    vec3 bounceDir = normalize(vec3(-0.62, -0.45, 0.48));

    vec3 dir = normalize(vPos);
    float y = dir.y;
    float drift = uTime * 0.0014;

    // Multi-scale turbulent wind-sheared cloud advection
    vec4 nFlow = samplePlanetNoise(dir, 0.42, 0.72, drift);
    vec3 eddyDir = normalize(dir + vec3((nFlow.r - 0.5) * 0.26, (nFlow.g - 0.5) * 0.14, (nFlow.b - 0.5) * 0.26));
    vec4 nCurl = samplePlanetNoise(eddyDir, 1.15, 1.85, -drift * 1.4);
    vec3 streakDir = normalize(eddyDir + vec3((nCurl.g - 0.5) * 0.18, (nCurl.r - 0.5) * 0.06, (nCurl.b - 0.5) * 0.18));
    vec4 nFine = samplePlanetNoise(streakDir, 2.8, 5.2, drift * 2.1);

    // Non-uniform, asymmetrical planetary cloud belts (avoids repetitive horizontal stripes)
    float yShear = y + (nFlow.r - 0.5) * 0.14 + (nCurl.g - 0.5) * 0.068 + (nFine.b - 0.5) * 0.022;
    float bandPrimary = sin(yShear * 5.8 + cos(yShear * 2.4 + 0.5) * 0.85 + 0.35) * 0.5 + 0.5;
    float bandSecondary = sin(yShear * 11.4 - nCurl.r * 1.9 + sin(yShear * 3.7) * 0.6) * 0.5 + 0.5;
    float fineJet = smoothstep(0.32, 0.78, nFine.a * 0.62 + nCurl.b * 0.38);

    // Coherent oval anticyclone storm vortex anchored seamlessly in 3D sphere direction
    vec3 stormAxis = normalize(vec3(0.36, -0.27, 0.89));
    vec3 stormDelta = dir - stormAxis;
    float dLat = dot(stormDelta, vec3(0.0, 1.0, 0.0));
    float dLon = length(stormDelta - vec3(0.0, dLat, 0.0));
    float stormDist2 = (dLon * dLon) * 32.0 + (dLat * dLat) * 95.0;
    float stormMask = exp(-stormDist2);
    float stormEye = exp(-stormDist2 * 3.2);
    float stormSwirl = sin(stormDist2 * 4.5 + nCurl.r * 2.2) * 0.5 + 0.5;

    vec3 polarDeep = vec3(0.016, 0.026, 0.076);
    vec3 beltNavy = vec3(0.044, 0.088, 0.245);
    vec3 zoneCobalt = vec3(0.115, 0.228, 0.485);
    vec3 jetIndigo = vec3(0.215, 0.195, 0.435);
    vec3 cloudSlate = vec3(0.42, 0.45, 0.72);
    vec3 cirrusIce = vec3(0.58, 0.61, 0.86);
    vec3 stormPlum = vec3(0.38, 0.25, 0.48);

    vec3 albedo = mix(beltNavy, zoneCobalt, smoothstep(0.22, 0.82, bandPrimary));
    albedo = mix(albedo, jetIndigo, smoothstep(0.36, 0.86, bandSecondary * 0.64 + nFlow.g * 0.36) * 0.58);
    albedo = mix(albedo, cloudSlate, smoothstep(0.45, 0.88, fineJet * 0.68 + bandPrimary * 0.32) * 0.48);
    albedo = mix(albedo, cirrusIce, smoothstep(0.68, 0.95, nFine.b * 0.7 + bandSecondary * 0.3) * 0.32);
    albedo = mix(albedo, polarDeep, smoothstep(0.54, 0.96, abs(y)) * 0.82);
    albedo = mix(albedo, mix(stormPlum, cirrusIce, stormEye * 0.45), stormMask * (0.48 + 0.35 * stormSwirl));

    // Directional solar illumination with Lommel-Seeliger-like cloud limb shading
    float sunDot = dot(n, sunDir);
    float ndotv = clamp(dot(n, v), 0.0, 1.0);
    float diffuse = smoothstep(-0.14, 0.62, sunDot) * pow(max(0.0, sunDot * 0.82 + 0.18), 0.78);
    float limbDark = pow(max(0.08, ndotv), 0.26);

    // Restrained twilight scattering along terminator & soft cosmic ring-bounce fill on night side
    float terminatorScatter = exp(-pow((sunDot + 0.02) * 4.4, 2.0)) * 0.18;
    float nightBounce = clamp(dot(n, bounceDir), 0.0, 1.0) * (1.0 - smoothstep(-0.2, 0.2, sunDot)) * 0.055;

    vec3 lit = albedo * limbDark * (0.011 + diffuse * 1.14);
    lit += albedo * vec3(0.26, 0.16, 0.38) * terminatorScatter;
    lit += albedo * vec3(0.24, 0.30, 0.62) * nightBounce;

    // Subtle sunlit upper-atmosphere forward scatter near limb only
    float fresnel = pow(max(0.001, 1.0 - ndotv), 4.8);
    float dayLimb = smoothstep(-0.18, 0.58, sunDot);
    lit += mix(vec3(0.42, 0.54, 0.92), vec3(0.72, 0.48, 0.78), terminatorScatter * 3.0) * fresnel * dayLimb * (0.19 + uFinale * 0.06);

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
  uniform sampler2D uNoiseTex;
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    float r = length(vLocalPos.xy);
    float t = clamp((r - 3.35) / 1.57, 0.0, 1.0);
    if (t <= 0.0 || t >= 1.0) discard;

    // Distinct astronomical subdivisions: denser B-ring (inner), Cassini division (~0.56), cooler Encke A-ring (outer) + faint F-ring
    float profile = smoothstep(0.0, 0.11, t) * smoothstep(1.0, 0.88, t);
    float cassiniGap = 1.0 - smoothstep(0.055, 0.008, abs(t - 0.555)) * 0.94;
    float enckeGap = 1.0 - smoothstep(0.024, 0.004, abs(t - 0.835)) * 0.82;
    float keelerGap = 1.0 - smoothstep(0.012, 0.002, abs(t - 0.925)) * 0.58;
    float division = cassiniGap * enckeGap * keelerGap;

    float ang = atan(vLocalPos.y, vLocalPos.x);
    vec4 rTex = texture2D(uNoiseTex, vec2(t * 2.15 + 0.17, cos(ang) * 0.04 + sin(ang) * 0.04 + t * 0.55));
    vec4 rFine = texture2D(uNoiseTex, vec2(t * 7.4 - 0.31, sin(ang) * 0.03 + t * 1.8));
    float ringletWave = 0.52 + 0.3 * rTex.r + 0.18 * rFine.b;
    float narrowRinglets = smoothstep(0.24, 0.82, rTex.a * 0.6 + rFine.r * 0.4);

    // B-ring is slightly denser and brighter than outer A-ring
    float bRingDensity = mix(1.08, 0.66, smoothstep(0.46, 0.64, t));
    float fRingRim = exp(-pow((t - 0.962) * 58.0, 2.0)) * 0.42;

    vec3 sunDir = normalize(vec3(0.66, 0.44, 0.61));
    vec3 rel = vWorldPos - uPlanetCenter;
    float proj = dot(rel, sunDir);
    float shadowMask = 1.0;
    if (proj < 0.0) {
      float perpDist = length(rel - sunDir * proj);
      shadowMask = smoothstep(uPlanetRadius * 0.92, uPlanetRadius * 1.09, perpDist);
    }

    vec3 bRingTint = mix(vec3(0.32, 0.38, 0.68), vec3(0.62, 0.56, 0.80), narrowRinglets);
    vec3 aRingTint = mix(vec3(0.24, 0.30, 0.56), vec3(0.50, 0.54, 0.78), narrowRinglets);
    vec3 ringCol = mix(bRingTint, aRingTint, smoothstep(0.48, 0.64, t));
    ringCol = mix(ringCol, vec3(0.76, 0.74, 0.90), smoothstep(0.68, 0.96, rFine.b) * 0.28);

    float density = clamp(profile * division * ringletWave * bRingDensity + fRingRim, 0.0, 1.0);
    float alpha = density * (0.022 + 0.255 * shadowMask);

    gl_FragColor = vec4(ringCol * (0.14 + 0.86 * shadowMask), alpha);
  }
`

const CREPE_RING_FRAGMENT_SHADER = `
  uniform sampler2D uNoiseTex;
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    float r = length(vLocalPos.xy);
    float t = clamp((r - 2.86) / 0.52, 0.0, 1.0);
    if (t <= 0.0 || t >= 1.0) discard;

    float profile = smoothstep(0.0, 0.26, t) * smoothstep(1.0, 0.76, t);
    vec4 n = texture2D(uNoiseTex, vec2(t * 3.2 + 0.4, t * 1.1));
    float dustBands = 0.5 + 0.5 * n.r;

    vec3 sunDir = normalize(vec3(0.66, 0.44, 0.61));
    vec3 rel = vWorldPos - uPlanetCenter;
    float proj = dot(rel, sunDir);
    float shadowMask = 1.0;
    if (proj < 0.0) {
      float perpDist = length(rel - sunDir * proj);
      shadowMask = smoothstep(uPlanetRadius * 0.92, uPlanetRadius * 1.09, perpDist);
    }

    vec3 col = mix(vec3(0.18, 0.22, 0.44), vec3(0.44, 0.36, 0.64), t);
    float alpha = profile * dustBands * (0.015 + 0.095 * shadowMask);
    gl_FragColor = vec4(col * (0.16 + 0.84 * shadowMask), alpha);
  }
`

const RING_PARTICLE_VERTEX_SHADER = `
  attribute vec3 aColor;
  attribute float aSize;
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vShadow;

  void main() {
    vColor = aColor;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec3 sunDir = normalize(vec3(0.66, 0.44, 0.61));
    vec3 rel = wp.xyz - uPlanetCenter;
    float proj = dot(rel, sunDir);
    float shadowMask = 1.0;
    if (proj < 0.0) {
      float perpDist = length(rel - sunDir * proj);
      shadowMask = smoothstep(uPlanetRadius * 0.92, uPlanetRadius * 1.09, perpDist);
    }
    vShadow = 0.14 + 0.86 * shadowMask;
    vec4 mvPos = viewMatrix * wp;
    gl_PointSize = max(1.0, aSize * uPixelRatio * (18.0 / max(2.0, -mvPos.z)));
    gl_Position = projectionMatrix * mvPos;
  }
`

const RING_PARTICLE_FRAGMENT_SHADER = `
  varying vec3 vColor;
  varying float vShadow;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.08, d);
    gl_FragColor = vec4(vColor * vShadow, soft * 0.55 * vShadow);
  }
`

const COSMIC_ARC_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const COSMIC_ARC_FRAGMENT = `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    float tipFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    float core = 0.55 + 0.45 * sin((vUv.x * 3.8 - uTime * 0.22) * 6.2831);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.18, 0.85, vUv.x));
    float alpha = tipFade * (0.52 + 0.48 * core) * uIntensity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.42));
  }
`

const DARK_MOON_FRAGMENT = `
  uniform sampler2D uNoiseTex;
  uniform vec3 uSunDir;
  uniform float uFinale;
  uniform float uShadowDim;
  varying vec3 vWorldNormal;
  varying vec3 vPos;
  varying vec3 vViewDir;

  vec4 sampleMoonNoise(vec3 d, float s) {
    vec2 pA = vec2(d.x * s + 0.17, d.y * s + 0.5);
    vec2 pB = vec2(d.z * s - 0.31, d.y * s + 0.29);
    float w = clamp(abs(d.z) / (abs(d.x) + abs(d.z) + 0.0001), 0.0, 1.0);
    w = w * w * (3.0 - 2.0 * w);
    return mix(texture2D(uNoiseTex, pA), texture2D(uNoiseTex, pB), w);
  }

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(vViewDir);
    vec3 sunDir = normalize(uSunDir);
    vec3 dir = normalize(vPos);

    vec4 cr = sampleMoonNoise(dir, 1.35);
    vec4 crFine = sampleMoonNoise(dir + vec3(cr.g * 0.14), 3.4);
    float mareMask = smoothstep(0.32, 0.7, cr.r);
    float craters = cr.b * 0.58 + crFine.b * 0.42;
    float micro = mix(cr.a, crFine.a, 0.55);

    // Subtle crater slope perturbation on the terminator for tangible lunar roughness
    vec3 tangent = normalize(cross(abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), n));
    vec3 bitan = cross(n, tangent);
    vec3 litNormal = normalize(n + (tangent * (crFine.r - 0.5) + bitan * (crFine.b - 0.5)) * 0.34);

    float sunDot = dot(litNormal, sunDir);
    float terminator = smoothstep(-0.08, 0.52, sunDot);

    vec3 deepBasalt = vec3(0.018, 0.02, 0.052);
    vec3 highlandSlate = vec3(0.092, 0.084, 0.178);
    vec3 craterRimCol = vec3(0.32, 0.31, 0.50);

    vec3 surf = mix(deepBasalt, highlandSlate, mareMask * 0.72 + (1.0 - craters) * 0.28);
    surf = mix(surf, craterRimCol, smoothstep(0.56, 0.88, micro) * 0.42);

    float eclipseMask = 1.0 - clamp(uShadowDim, 0.0, 0.82);
    float nightBounce = clamp(dot(n, vec3(-0.4, -0.35, 0.65)), 0.0, 1.0) * 0.032;
    vec3 lit = surf * (0.018 + nightBounce + terminator * 0.96 * eclipseMask);

    float ndotv = clamp(dot(n, v), 0.0, 1.0);
    float rim = pow(max(0.001, 1.0 - ndotv), 4.6) * (0.08 + 0.92 * smoothstep(-0.18, 0.58, sunDot));
    lit += vec3(0.42, 0.46, 0.78) * rim * (0.24 + uFinale * 0.1) * (0.28 + 0.72 * eclipseMask);

    gl_FragColor = vec4(lit, 1.0);
  }
`

const PLANET_VERTEX_SHADER = `
  varying vec3 vWorldNormal;
  varying vec3 vPos;
  varying vec3 vViewDir;
  void main() {
    vPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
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
  const bgLayout = useMemo(() => getConstellationLayout(size), [size])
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
  const crepeRingMatRef = useRef(null)
  const ringParticlesRef = useRef(null)
  const ringParticleMatRef = useRef(null)
  const gasMoonGroupRef = useRef(null)
  const gasMoonMatRef = useRef(null)
  const darkMoonGroupRef = useRef(null)
  const darkMoonMeshRef = useRef(null)
  const darkMoonMatRef = useRef(null)
  const bgRibbon1MatRef = useRef(null)
  const bgRibbon2MatRef = useRef(null)

  const shooting1Ref = useRef(null)
  const shooting2Ref = useRef(null)
  const shootTrail1MatRef = useRef(null)
  const shootHead1MatRef = useRef(null)
  const shootTrail2MatRef = useRef(null)
  const shootHead2MatRef = useRef(null)
  const pointerParallaxRef = useRef({ x: 0, y: 0 })
  const calmedTimeRef = useRef(0)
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
  const fallbackNebulaTex = useMemo(
    () => (noiseLUT ? null : createFallbackNebulaTexture()),
    [noiseLUT],
  )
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
      uNoiseTex: { value: noiseLUT },
      uPlanetCenter: { value: new THREE.Vector3(-10.6, 3.85, -21.5) },
      uPlanetRadius: { value: isMobile ? 2.65 * 0.6 : 2.65 },
    }),
    [noiseLUT, isMobile],
  )

  const crepeRingUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uPlanetCenter: { value: new THREE.Vector3(-10.6, 3.85, -21.5) },
      uPlanetRadius: { value: isMobile ? 2.65 * 0.6 : 2.65 },
    }),
    [noiseLUT, isMobile],
  )

  const darkMoonUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.46, 0.58) },
      uFinale: { value: 0 },
      uShadowDim: { value: 0 },
    }),
    [noiseLUT],
  )

  const gasMoonUniforms = useMemo(
    () => ({
      uNoiseTex: { value: noiseLUT },
      uSunDir: { value: new THREE.Vector3(0.66, 0.44, 0.61) },
      uFinale: { value: 0 },
      uShadowDim: { value: 0 },
    }),
    [noiseLUT],
  )

  const gasHaloUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#6f8bff') },
      uTwilightColor: { value: new THREE.Color('#c882d4') },
      uSunDir: { value: new THREE.Vector3(0.66, 0.44, 0.61) },
      uIntensity: { value: 0.34 },
    }),
    [],
  )

  const gasMoonHaloUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#8ea2ff') },
      uTwilightColor: { value: new THREE.Color('#b692e8') },
      uSunDir: { value: new THREE.Vector3(0.66, 0.44, 0.61) },
      uIntensity: { value: 0.24 },
    }),
    [],
  )

  const darkMoonHaloUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#8d7ce0') },
      uTwilightColor: { value: new THREE.Color('#b084d4') },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.46, 0.58) },
      uIntensity: { value: 0.28 },
    }),
    [],
  )

  const ringParticlesGeo = useMemo(() => {
    const count = reducedMotion ? 0 : isMobile ? 84 : 210
    const geo = new THREE.BufferGeometry()
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const colIce = new THREE.Color('#9fb5f8')
    const colDust = new THREE.Color('#d2c0ea')
    const colSlate = new THREE.Color('#6c7cb8')
    const tmp = new THREE.Color()

    for (let i = 0; i < count; i++) {
      const ang = seededValue(i, 401) * Math.PI * 2
      const bandPick = seededValue(i, 409)
      // Cluster icy grains primarily inside denser B-ring and Encke-bounded A-ring, keeping Cassini gap clean
      let r
      if (bandPick < 0.58) {
        r = 3.44 + (bandPick / 0.58) * 0.68
      } else {
        r = 4.34 + ((bandPick - 0.58) / 0.42) * 0.54
        if (Math.abs(r - 4.66) < 0.04) r += 0.05
      }
      const dz = (seededValue(i, 419) - 0.5) * 0.09
      positions[i * 3] = Math.cos(ang) * r
      positions[i * 3 + 1] = Math.sin(ang) * r
      positions[i * 3 + 2] = dz

      const cMix = seededValue(i, 421)
      if (cMix < 0.55) {
        tmp.copy(colIce).lerp(colDust, cMix / 0.55)
      } else {
        tmp.copy(colSlate).lerp(colIce, (cMix - 0.55) / 0.45)
      }
      colors[i * 3] = tmp.r
      colors[i * 3 + 1] = tmp.g
      colors[i * 3 + 2] = tmp.b
      sizes[i] = 0.8 + seededValue(i, 431) * 1.15
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    return geo
  }, [isMobile, reducedMotion])

  const ringParticleUniforms = useMemo(
    () => ({
      uPlanetCenter: { value: new THREE.Vector3(-10.6, 3.85, -21.5) },
      uPlanetRadius: { value: isMobile ? 2.65 * 0.6 : 2.65 },
      uPixelRatio: { value: dpr },
    }),
    [isMobile, dpr],
  )

  const { bgRibbon1Geo, bgRibbon2Geo } = useMemo(() => {
    const curve1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-17.8, 6.2, -16.8),
      new THREE.Vector3(-11.4, 4.3, -14.6),
      new THREE.Vector3(-5.8, 1.9, -13.9),
      new THREE.Vector3(-1.2, 0.2, -15.6),
    ])
    const curve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.6, -1.6, -15.6),
      new THREE.Vector3(6.6, -3.2, -14.3),
      new THREE.Vector3(12.2, -4.6, -14.9),
      new THREE.Vector3(17.8, -5.9, -17.0),
    ])
    return {
      bgRibbon1Geo: new THREE.TubeGeometry(curve1, 56, 0.028, 6, false),
      bgRibbon2Geo: new THREE.TubeGeometry(curve2, 56, 0.022, 6, false),
    }
  }, [])

  useEffect(() => {
    return () => {
      ringParticlesGeo.dispose()
      bgRibbon1Geo.dispose()
      bgRibbon2Geo.dispose()
    }
  }, [ringParticlesGeo, bgRibbon1Geo, bgRibbon2Geo])

  const bgRibbon1Uniforms = useMemo(
    () => ({
      uColorA: { value: new THREE.Color('#6f8bff') },
      uColorB: { value: new THREE.Color('#e08ec4') },
      uTime: { value: 0 },
      uIntensity: { value: 0.22 },
    }),
    [],
  )

  const bgRibbon2Uniforms = useMemo(
    () => ({
      uColorA: { value: new THREE.Color('#7f74e8') },
      uColorB: { value: new THREE.Color('#e292b8') },
      uTime: { value: 0 },
      uIntensity: { value: 0.19 },
    }),
    [],
  )

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const safeDelta = Math.min(delta, 0.05)
    const p = isMemories ? memoriesScrollRef?.current?.progress ?? 0 : 0
    const timeline = isMemories ? getChapterTimelineState(p) : null
    const finale = timeline ? Math.max(timeline.heartFormationWeight * 0.65, timeline.finaleWeight) : 0
    const finaleSettle = isMemories ? Math.min(1, Math.max(0, (p - 0.94) / 0.06)) : 0
    const focusCalm = timeline ? timeline.focusCalm : 0
    const isLetter = phase === 'letter'
    const calmFactor = hasSelection
      ? 0.25
      : isLetter
        ? 0.36
        : Math.max(0.34, (1.0 - focusCalm * 0.56) * (1.0 - finaleSettle * 0.52))
    calmedTimeRef.current += safeDelta * calmFactor
    const tCalm = calmedTimeRef.current

    if (!reducedMotion) {
      if (distantMatRef.current) distantMatRef.current.uniforms.uTime.value = tCalm
      if (midStarMatRef.current) midStarMatRef.current.uniforms.uTime.value = tCalm
      if (dustMatRef.current) dustMatRef.current.uniforms.uTime.value = tCalm
      if (farNebulaMatRef.current) farNebulaMatRef.current.uniforms.uTime.value = tCalm
      if (midNebulaMatRef.current) midNebulaMatRef.current.uniforms.uTime.value = tCalm
      if (nearWispMatRef.current) nearWispMatRef.current.uniforms.uTime.value = tCalm
      if (gasGiantMatRef.current) gasGiantMatRef.current.uniforms.uTime.value = tCalm

      if (distantGroupRef.current) {
        distantGroupRef.current.rotation.y += safeDelta * 0.0024 * calmFactor
      }
      if (midStarGroupRef.current) {
        midStarGroupRef.current.rotation.y += safeDelta * 0.0055 * calmFactor
      }
      if (gasGiantMeshRef.current) {
        gasGiantMeshRef.current.rotation.y += safeDelta * 0.011 * calmFactor
      }
      if (darkMoonMeshRef.current) {
        darkMoonMeshRef.current.rotation.y -= safeDelta * 0.009 * calmFactor
      }
    }

    // Multi-layered depth-stratified parallax driven directly by real 3D camera travel + scroll progress
    const dAmp = isMobile ? 0.52 : 1.0
    const bgDamp = reducedMotion ? 24 : 13.5
    const camTravelX = isMemories ? state.camera.position.x : 0
    const camTravelY = isMemories ? state.camera.position.y - 0.24 : 0
    const camTravelZ = isMemories ? state.camera.position.z - bgLayout.cameraDistance : 0

    if (distantGroupRef.current) {
      const targetX = isMemories ? camTravelX * 0.04 : 0
      const targetY = isMemories ? (p - 0.5) * 0.16 * dAmp + camTravelY * 0.04 : 0
      distantGroupRef.current.position.x = THREE.MathUtils.damp(distantGroupRef.current.position.x, targetX, bgDamp, safeDelta)
      distantGroupRef.current.position.y = THREE.MathUtils.damp(
        distantGroupRef.current.position.y,
        targetY,
        bgDamp,
        safeDelta,
      )
    }

    if (midStarGroupRef.current) {
      const targetX = isMemories ? -camTravelX * 0.14 : 0
      const targetY = isMemories ? (p - 0.5) * 0.95 * dAmp - camTravelY * 0.12 : 0
      const targetZ = isMemories ? p * 0.85 * dAmp : 0
      midStarGroupRef.current.position.x = THREE.MathUtils.damp(midStarGroupRef.current.position.x, targetX, bgDamp, safeDelta)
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
      const targetX = (isMemories ? -camTravelX * 0.55 + (p - 0.5) * -0.95 * dAmp : 0) + ptrX
      const targetY = (isMemories ? -camTravelY * 0.42 + (p - 0.5) * 3.1 * dAmp : 0) + ptrY
      const targetZ = isMemories ? Math.sin(p * Math.PI) * 2.85 * dAmp : 0
      dustGroupRef.current.position.x = THREE.MathUtils.damp(dustGroupRef.current.position.x, targetX, bgDamp, safeDelta)
      dustGroupRef.current.position.y = THREE.MathUtils.damp(dustGroupRef.current.position.y, targetY, bgDamp, safeDelta)
      dustGroupRef.current.position.z = THREE.MathUtils.damp(dustGroupRef.current.position.z, targetZ, bgDamp, safeDelta)
    }
    if (dustMatRef.current) {
      dustMatRef.current.uniforms.uGlobalAlpha.value = THREE.MathUtils.damp(
        dustMatRef.current.uniforms.uGlobalAlpha.value,
        isMemories ? (hasSelection ? 0.34 : 0.56 + finale * 0.08) : isLetter ? 0.22 : 0.36,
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
          (p - 0.5) * 0.45 * dAmp - camTravelY * 0.08,
          bgDamp,
          safeDelta,
        )
        farNebulaRef.current.position.x = THREE.MathUtils.damp(
          farNebulaRef.current.position.x,
          -camTravelX * 0.08 + (p - 0.5) * -0.25 * dAmp,
          bgDamp,
          safeDelta,
        )
      }

      if (midNebulaRef.current) {
        const ptrNebX = !isMobile && !reducedMotion ? pointerParallaxRef.current.x * 0.16 : 0
        const ptrNebY = !isMobile && !reducedMotion ? -pointerParallaxRef.current.y * 0.11 : 0
        midNebulaRef.current.position.y = THREE.MathUtils.damp(
          midNebulaRef.current.position.y,
          (p - 0.5) * 1.45 * dAmp - camTravelY * 0.2 + ptrNebY,
          bgDamp,
          safeDelta,
        )
        midNebulaRef.current.position.x = THREE.MathUtils.damp(
          midNebulaRef.current.position.x,
          -camTravelX * 0.22 + (p - 0.5) * 0.55 * dAmp + ptrNebX,
          bgDamp,
          safeDelta,
        )
      }

      if (nearWispRef.current) {
        const ptrNearX = !isMobile && !reducedMotion ? pointerParallaxRef.current.x * 0.25 : 0
        const ptrNearY = !isMobile && !reducedMotion ? -pointerParallaxRef.current.y * 0.18 : 0
        nearWispRef.current.position.y = THREE.MathUtils.damp(
          nearWispRef.current.position.y,
          (p - 0.5) * 2.25 * dAmp - camTravelY * 0.35 + ptrNearY,
          bgDamp,
          safeDelta,
        )
        nearWispRef.current.position.x = THREE.MathUtils.damp(
          nearWispRef.current.position.x,
          -camTravelX * 0.38 + (p - 0.5) * -0.75 * dAmp + ptrNearX,
          bgDamp,
          safeDelta,
        )
      }

      // True 3D planet anchors responding subtly to live camera movement, scroll arc & eclipse shadow
      if (gasGiantGroupRef.current) {
        const travelArc = Math.sin(p * Math.PI)
        const gTargetX = gasBasePos[0] - travelArc * 0.45 * dAmp - camTravelX * 0.12
        const gTargetY = gasBasePos[1] - travelArc * 0.45 * dAmp - camTravelY * 0.1
        const gTargetZ = gasBasePos[2] + travelArc * 2.15 - camTravelZ * 0.08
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
        if (crepeRingMatRef.current) {
          crepeRingMatRef.current.uniforms.uPlanetCenter.value.copy(gasGiantGroupRef.current.position)
        }
        if (ringParticleMatRef.current) {
          ringParticleMatRef.current.uniforms.uPlanetCenter.value.copy(gasGiantGroupRef.current.position)
        }
        if (ringParticlesRef.current && !reducedMotion) {
          ringParticlesRef.current.rotation.z += safeDelta * 0.026
        }
        if (gasMoonGroupRef.current) {
          const orbitTheta = reducedMotion ? 2.25 + p * 1.35 : 2.25 + tCalm * 0.14 + p * 1.35
          const rx = isMobile ? 4.35 : 5.45
          const rz = isMobile ? 3.45 : 4.35
          const mx = Math.cos(orbitTheta) * rx
          const my = Math.sin(orbitTheta) * 0.92
          const mz = Math.sin(orbitTheta) * rz
          gasMoonGroupRef.current.position.set(mx, my, mz)
          gasMoonGroupRef.current.rotation.y = orbitTheta * 0.6

          // Believable planetary eclipse shadow when the moon passes behind the Gas Giant away from the Sun
          if (gasMoonMatRef.current) {
            const sx = 0.66
            const sy = 0.44
            const sz = 0.61
            const lenS = Math.hypot(sx, sy, sz)
            const nsx = sx / lenS
            const nsy = sy / lenS
            const nsz = sz / lenS
            const proj = mx * nsx + my * nsy + mz * nsz
            let shadowDim = 0
            if (proj < 0) {
              const px = mx - nsx * proj
              const py = my - nsy * proj
              const pz = mz - nsz * proj
              const perp = Math.hypot(px, py, pz)
              shadowDim = (1 - THREE.MathUtils.smoothstep(perp, 2.25, 2.95)) * 0.78
            }
            gasMoonMatRef.current.uniforms.uFinale.value = dampedFinale
            gasMoonMatRef.current.uniforms.uShadowDim.value = THREE.MathUtils.damp(
              gasMoonMatRef.current.uniforms.uShadowDim.value,
              shadowDim,
              6,
              safeDelta,
            )
          }
        }
      }

      const ribbonIntensity = (0.16 + dampedFinale * 0.14) * (hasSelection ? 0.55 : 1.0)
      if (bgRibbon1MatRef.current) {
        bgRibbon1MatRef.current.uniforms.uTime.value = tCalm
        bgRibbon1MatRef.current.uniforms.uIntensity.value = ribbonIntensity * 1.15
      }
      if (bgRibbon2MatRef.current) {
        bgRibbon2MatRef.current.uniforms.uTime.value = tCalm
        bgRibbon2MatRef.current.uniforms.uIntensity.value = ribbonIntensity
      }

      if (darkMoonGroupRef.current) {
        const travelArc = Math.sin(p * Math.PI)
        const mTargetX = moonBasePos[0] + travelArc * 0.35 * dAmp - camTravelX * 0.16
        const mTargetY = moonBasePos[1] + travelArc * 0.55 * dAmp - camTravelY * 0.14
        const mTargetZ = moonBasePos[2] + travelArc * 1.45 - camTravelZ * 0.08
        darkMoonGroupRef.current.position.x = THREE.MathUtils.damp(
          darkMoonGroupRef.current.position.x,
          mTargetX,
          bgDamp,
          safeDelta,
        )
        darkMoonGroupRef.current.position.y = THREE.MathUtils.damp(
          darkMoonGroupRef.current.position.y,
          mTargetY,
          bgDamp,
          safeDelta,
        )
        darkMoonGroupRef.current.position.z = THREE.MathUtils.damp(
          darkMoonGroupRef.current.position.z,
          mTargetZ,
          bgDamp,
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

        const updateStreak = (group, trailMat, headMat, s, startPos, deltaPos, interval) => {
          if (!group) return
          if (!s.active) {
            s.timer -= safeDelta
            if (s.timer <= 0) {
              s.active = true
              s.progress = 0
              s.timer = interval
            }
            group.visible = false
          } else {
            s.progress += safeDelta * 0.92
            if (s.progress >= 1) {
              s.active = false
              group.visible = false
            } else {
              group.visible = true
              const k = s.progress
              group.position.set(
                startPos[0] + k * deltaPos[0],
                startPos[1] + k * deltaPos[1] + Math.sin(k * Math.PI) * 0.24,
                startPos[2],
              )
              const alpha = Math.sin(k * Math.PI) * (hasSelection ? 0.34 : 0.54)
              if (trailMat) trailMat.opacity = alpha
              if (headMat) headMat.opacity = Math.min(0.92, alpha * 1.55)
            }
          }
        }

        updateStreak(
          shooting1Ref.current,
          shootTrail1MatRef.current,
          shootHead1MatRef.current,
          ss.s1,
          [-9.5, 4.9, -12.5],
          [14.5, -2.5],
          16.0,
        )
        updateStreak(
          shooting2Ref.current,
          shootTrail2MatRef.current,
          shootHead2MatRef.current,
          ss.s2,
          [9.2, 4.5, -14.2],
          [-13.8, -2.2],
          24.0,
        )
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
          {/* Multiscale irregular canvas-noise nebula fallback when DataTexture is unavailable */}
          {!noiseLUT && fallbackNebulaTex ? (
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
          <mesh ref={farNebulaRef} position={[0, 0, -28]} rotation={[0.02, -0.02, -0.04]} frustumCulled={false}>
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
          <mesh ref={midNebulaRef} position={[0, 0.2, -18.5]} rotation={[-0.03, 0.04, 0.06]} frustumCulled={false}>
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
          <mesh ref={nearWispRef} position={[0, 0.1, -11.5]} rotation={[0.04, -0.05, -0.08]} frustumCulled={false}>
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

          {/* Curved deep-background cosmic light ribbons (outside card/title lanes) */}
          <mesh geometry={bgRibbon1Geo} raycast={() => null} frustumCulled={false}>
            <shaderMaterial
              ref={bgRibbon1MatRef}
              uniforms={bgRibbon1Uniforms}
              vertexShader={COSMIC_ARC_VERTEX}
              fragmentShader={COSMIC_ARC_FRAGMENT}
              transparent
              depthWrite={false}
              toneMapped={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
          <mesh geometry={bgRibbon2Geo} raycast={() => null} frustumCulled={false}>
            <shaderMaterial
              ref={bgRibbon2MatRef}
              uniforms={bgRibbon2Uniforms}
              vertexShader={COSMIC_ARC_VERTEX}
              fragmentShader={COSMIC_ARC_FRAGMENT}
              transparent
              depthWrite={false}
              toneMapped={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Planet A: Distant Gas Giant with broad atmospheric belts, limb halo, layered 3D rings & orbiting moon */}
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
            <mesh scale={1.024}>
              <sphereGeometry args={[2.65, 36, 26]} />
              <shaderMaterial
                uniforms={gasHaloUniforms}
                vertexShader={ATMOSPHERE_RIM_VERTEX}
                fragmentShader={ATMOSPHERE_RIM_FRAGMENT}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <group rotation={[1.24, 0.36, -0.24]}>
              {/* Main layered Cassini/Encke A & B rings */}
              <mesh>
                <ringGeometry args={[3.35, 4.92, 84]} />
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
              {/* Translucent slightly tilted inner Crepe C-ring */}
              <mesh position={[0, 0, 0.035]} rotation={[0.02, -0.015, 0]}>
                <ringGeometry args={[2.86, 3.38, 72]} />
                <shaderMaterial
                  ref={crepeRingMatRef}
                  uniforms={crepeRingUniforms}
                  vertexShader={GAS_RING_VERTEX_SHADER}
                  fragmentShader={CREPE_RING_FRAGMENT_SHADER}
                  transparent
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
              {/* 3D icy ringlet dust grains distributed across the disk thickness */}
              {!reducedMotion ? (
                <points ref={ringParticlesRef} geometry={ringParticlesGeo} raycast={() => null}>
                  <shaderMaterial
                    ref={ringParticleMatRef}
                    uniforms={ringParticleUniforms}
                    vertexShader={RING_PARTICLE_VERTEX_SHADER}
                    fragmentShader={RING_PARTICLE_FRAGMENT_SHADER}
                    transparent
                    depthWrite={false}
                    toneMapped={false}
                  />
                </points>
              ) : null}
            </group>

            {/* Small cratered moon smoothly orbiting the Gas Giant */}
            <group ref={gasMoonGroupRef}>
              <mesh>
                <sphereGeometry args={[0.34, 26, 20]} />
                <shaderMaterial
                  ref={gasMoonMatRef}
                  uniforms={gasMoonUniforms}
                  vertexShader={PLANET_VERTEX_SHADER}
                  fragmentShader={DARK_MOON_FRAGMENT}
                />
              </mesh>
              <mesh scale={1.07}>
                <sphereGeometry args={[0.34, 20, 14]} />
                <shaderMaterial
                  uniforms={gasMoonHaloUniforms}
                  vertexShader={ATMOSPHERE_RIM_VERTEX}
                  fragmentShader={ATMOSPHERE_RIM_FRAGMENT}
                  transparent
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            </group>
          </group>

          {/* Planet B: Smaller dark cratered world with faint lunar rim atmosphere */}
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
            <mesh scale={1.04}>
              <sphereGeometry args={[0.92, 24, 18]} />
              <shaderMaterial
                uniforms={darkMoonHaloUniforms}
                vertexShader={ATMOSPHERE_RIM_VERTEX}
                fragmentShader={ATMOSPHERE_RIM_FRAGMENT}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>

          {/* Occasional upper-periphery shooting meteors with head flare */}
          {!reducedMotion && shootingTrailTex ? (
            <>
              <group ref={shooting1Ref} rotation={[0, 0, -0.17]} visible={false}>
                <mesh>
                  <planeGeometry args={[1.95, 0.032]} />
                  <meshBasicMaterial
                    ref={shootTrail1MatRef}
                    map={shootingTrailTex}
                    color="#E8ECFF"
                    transparent
                    opacity={0}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
                <mesh position={[0.96, 0, 0.01]}>
                  <circleGeometry args={[0.044, 12]} />
                  <meshBasicMaterial
                    ref={shootHead1MatRef}
                    color="#FFF6EC"
                    transparent
                    opacity={0}
                    depthWrite={false}
                    toneMapped={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
              </group>
              <group ref={shooting2Ref} rotation={[0, 0, Math.PI + 0.16]} visible={false}>
                <mesh>
                  <planeGeometry args={[1.7, 0.028]} />
                  <meshBasicMaterial
                    ref={shootTrail2MatRef}
                    map={shootingTrailTex}
                    color="#FFE0BF"
                    transparent
                    opacity={0}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
                <mesh position={[0.84, 0, 0.01]}>
                  <circleGeometry args={[0.038, 12]} />
                  <meshBasicMaterial
                    ref={shootHead2MatRef}
                    color="#FFF1DF"
                    transparent
                    opacity={0}
                    depthWrite={false}
                    toneMapped={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
              </group>
            </>
          ) : null}

          {/* Irregular cratered asteroid belt, distant moons & bounded 3D comets */}
          <AsteroidBeltAndMoons
            isMemories={isMemories}
            memoriesScrollRef={memoriesScrollRef}
            reducedMotion={reducedMotion}
          />
          <CosmicComets
            isMemories={isMemories}
            memoriesScrollRef={memoriesScrollRef}
            reducedMotion={reducedMotion}
          />
        </group>
      ) : null}
    </group>
  )
}
