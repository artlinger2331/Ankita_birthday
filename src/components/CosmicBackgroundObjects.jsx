import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * Deterministic 3D scalar value noise (hash-based, zero runtime Math.random).
 */
function hash3(ix, iy, iz, salt = 0) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7 + salt * 19.19) * 43758.5453123
  return n - Math.floor(n)
}

function smoothNoise3(x, y, z, salt = 0) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = x - ix
  const fy = y - iy
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const uz = fz * fz * (3 - 2 * fz)

  const n000 = hash3(ix, iy, iz, salt)
  const n100 = hash3(ix + 1, iy, iz, salt)
  const n010 = hash3(ix, iy + 1, iz, salt)
  const n110 = hash3(ix + 1, iy + 1, iz, salt)
  const n001 = hash3(ix, iy, iz + 1, salt)
  const n101 = hash3(ix + 1, iy, iz + 1, salt)
  const n011 = hash3(ix, iy + 1, iz + 1, salt)
  const n111 = hash3(ix + 1, iy + 1, iz + 1, salt)

  const nx00 = n000 + (n100 - n000) * ux
  const nx10 = n010 + (n110 - n010) * ux
  const nx01 = n001 + (n101 - n001) * ux
  const nx11 = n011 + (n111 - n011) * ux
  const nxy0 = nx00 + (nx10 - nx00) * uy
  const nxy1 = nx01 + (nx11 - nx01) * uy
  return nxy0 + (nxy1 - nxy0) * uz
}

function fbm3(x, y, z, salt = 0, octaves = 4) {
  let sum = 0
  let amp = 0.52
  let freq = 1.0
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += (smoothNoise3(x * freq, y * freq, z * freq, salt + o * 13) - 0.5) * 2 * amp
    norm += amp
    freq *= 2.04
    amp *= 0.48
  }
  return sum / Math.max(0.001, norm)
}

function ridged3(x, y, z, salt = 0) {
  let sum = 0
  let amp = 0.5
  let freq = 1.0
  let norm = 0
  for (let o = 0; o < 3; o++) {
    const n = 1 - Math.abs(smoothNoise3(x * freq, y * freq, z * freq, salt + o * 19) * 2 - 1)
    sum += amp * n * n
    norm += amp
    freq *= 2.1
    amp *= 0.48
  }
  return sum / Math.max(0.001, norm)
}

/**
 * Generates irregular realistic asteroid or lunar geometry with sheared fracture
 * planes, angular strata ledges, multi-scale impact craters with flat/concave bowls
 * and raised ejecta rims, baked cavity AO/mineral vertex shading, and smooth normals.
 */
function createCrateredRockGeometry({
  detail = 3,
  salt = 17,
  irregularity = 0.24,
  ridgeStrength = 0.16,
  axisScale = [1.14, 0.86, 1.0],
  dumbbellPinch = 0,
  fracturePlanes = 2,
  strataStrength = 0.04,
  craterCount = 9,
  craterDepth = 0.14,
  bakeCavityAO = false,
}) {
  const geo = new THREE.IcosahedronGeometry(1, detail)
  const pos = geo.attributes.position
  const vertCount = pos.count

  // Group non-indexed seam vertices that share the exact original sphere coordinate
  // so smooth welded normals compute cleanly without UV seam stretching.
  const unitVerts = new Array(vertCount)
  const weldGroups = new Map()
  const vertToGroup = new Int32Array(vertCount)
  const groupLists = []

  for (let i = 0; i < vertCount; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const len = Math.hypot(ux, uy, uz) || 1
    const nx = ux / len
    const ny = uy / len
    const nz = uz / len
    unitVerts[i] = [nx, ny, nz]

    const key = `${Math.round(nx * 2000)}_${Math.round(ny * 2000)}_${Math.round(nz * 2000)}`
    let gid = weldGroups.get(key)
    if (gid === undefined) {
      gid = groupLists.length
      weldGroups.set(key, gid)
      groupLists.push([i])
    } else {
      groupLists[gid].push(i)
    }
    vertToGroup[i] = gid
  }

  // Deterministic cleaved fracture planes producing natural angular asteroid silhouettes
  const planes = []
  for (let p = 0; p < fracturePlanes; p++) {
    const px = hash3(p, salt, 5, 13) * 2 - 1
    const py = hash3(p, salt, 11, 17) * 2 - 1
    const pz = hash3(p, salt, 19, 23) * 2 - 1
    const plen = Math.hypot(px, py, pz) || 1
    planes.push({
      nx: px / plen,
      ny: py / plen,
      nz: pz / plen,
      threshold: 0.36 + hash3(p, salt, 29, 31) * 0.28,
      flatten: 0.24 + hash3(p, salt, 37, 41) * 0.22,
    })
  }

  // Stratified craters: 1-2 dominant hero impact basins + medium craters + small pits
  const craters = []
  for (let c = 0; c < craterCount; c++) {
    const phi = Math.acos(1 - (2 * (c + 0.5)) / craterCount)
    const theta = Math.PI * (1 + Math.sqrt(5)) * (c + salt * 0.37)
    const nx = Math.sin(phi) * Math.cos(theta)
    const ny = Math.cos(phi)
    const nz = Math.sin(phi) * Math.sin(theta)
    const isHero = c < 2
    const radius = isHero
      ? 0.34 + hash3(c, salt, 3, 7) * 0.14
      : 0.13 + hash3(c, salt, 3, 7) * 0.16
    const depth = isHero
      ? craterDepth * (1.05 + hash3(c, salt, 9, 11) * 0.35)
      : craterDepth * (0.48 + hash3(c, salt, 9, 11) * 0.62)
    craters.push({ nx, ny, nz, radius, depth })
  }

  const colors = bakeCavityAO ? new Float32Array(vertCount * 3) : null

  for (let i = 0; i < vertCount; i++) {
    const [vx, vy, vz] = unitVerts[i]

    // Anisotropic warped rock coordinates for non-spherical geological lobes
    const wx = vx * 1.15 + vy * 0.28
    const wy = vy * 0.92 - vz * 0.24
    const wz = vz * 1.08 + vx * 0.18

    const nCoarse = fbm3(wx * 1.42, wy * 1.42, wz * 1.42, salt, 3)
    const nRidge = (ridged3(wx * 2.25, wy * 2.25, wz * 2.25, salt + 29) - 0.45) * ridgeStrength
    const nFine = fbm3(vx * 5.4, vy * 5.4, vz * 5.4, salt + 41, 3)

    // Subtle stratified fracture step ledges
    const strataVal = Math.sin((vy * 3.1 + vx * 1.4 + nCoarse * 1.6) * Math.PI)
    const strataLedge = Math.tanh(strataVal * 2.4) * strataStrength

    let r = 1.0 + nCoarse * irregularity + nRidge + nFine * (irregularity * 0.22) + strataLedge

    if (dumbbellPinch > 0) {
      r *= 1 - dumbbellPinch * Math.exp(-vx * vx * 5.8) * 0.44
    }

    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p]
      const d = vx * pl.nx + vy * pl.ny + vz * pl.nz
      if (d > pl.threshold) {
        const excess = d - pl.threshold
        r -= excess * pl.flatten * (0.85 + 0.3 * nFine)
      }
    }

    let craterBowlSignal = 0
    let craterRimSignal = 0
    for (let c = 0; c < craters.length; c++) {
      const cr = craters[c]
      const dot = THREE.MathUtils.clamp(vx * cr.nx + vy * cr.ny + vz * cr.nz, -1, 1)
      const angle = Math.acos(dot)
      if (angle < cr.radius * 1.4) {
        const u = angle / cr.radius
        if (u < 1.0) {
          // Flat-bottomed / parabolic impact basin with steeper inner crater wall
          const wall = Math.pow(1.0 - u * u, 1.15)
          const flatFloor = Math.min(wall, 0.86)
          r -= flatFloor * cr.depth
          craterBowlSignal = Math.max(craterBowlSignal, wall)
        } else {
          const rimT = (u - 1.0) / 0.4
          const rim = Math.pow(Math.sin(rimT * Math.PI), 1.35) * (cr.depth * 0.34)
          r += rim
          craterRimSignal = Math.max(craterRimSignal, Math.sin(rimT * Math.PI))
        }
      }
    }

    pos.setXYZ(i, vx * r * axisScale[0], vy * r * axisScale[1], vz * r * axisScale[2])

    if (colors) {
      // Bake dark carbonaceous crater-floor AO & fracture shading + silicate ridge highlights
      const ridgeGlow = THREE.MathUtils.clamp(nRidge * 2.8 + craterRimSignal * 0.24, 0, 0.34)
      const creviceShadow = Math.max(0, -nCoarse * 0.36) + craterBowlSignal * 0.46
      const lum = THREE.MathUtils.clamp(0.84 + ridgeGlow - creviceShadow + nFine * 0.09, 0.38, 1.12)
      // Subtle mineral hue shift (slightly cooler bluish slate in shadow bowls, warmer dust on rims)
      colors[i * 3] = lum * (0.97 + craterRimSignal * 0.05)
      colors[i * 3 + 1] = lum * 0.96
      colors[i * 3 + 2] = lum * (1.03 - craterRimSignal * 0.03)
    }
  }

  if (colors) {
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }

  // Compute smooth welded vertex normals across all coincident vertices so lighting
  // wraps continuously across craters & boulders without flat triangle faceting.
  const groupNormals = new Float32Array(groupLists.length * 3)
  const pA = new THREE.Vector3()
  const pB = new THREE.Vector3()
  const pC = new THREE.Vector3()
  const cb = new THREE.Vector3()
  const ab = new THREE.Vector3()

  for (let i = 0; i < vertCount; i += 3) {
    pA.fromBufferAttribute(pos, i)
    pB.fromBufferAttribute(pos, i + 1)
    pC.fromBufferAttribute(pos, i + 2)
    cb.subVectors(pC, pB)
    ab.subVectors(pA, pB)
    cb.cross(ab)

    for (let k = 0; k < 3; k++) {
      const g = vertToGroup[i + k] * 3
      groupNormals[g] += cb.x
      groupNormals[g + 1] += cb.y
      groupNormals[g + 2] += cb.z
    }
  }

  const normals = new Float32Array(vertCount * 3)
  for (let i = 0; i < vertCount; i++) {
    const g = vertToGroup[i] * 3
    const nx = groupNormals[g]
    const ny = groupNormals[g + 1]
    const nz = groupNormals[g + 2]
    const nLen = Math.hypot(nx, ny, nz) || 1
    normals[i * 3] = nx / nLen
    normals[i * 3 + 1] = ny / nLen
    normals[i * 3 + 2] = nz / nLen
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  return geo
}

/**
 * Generates seamless geological albedo, tangent-space normal, bump, and roughness
 * maps featuring fracture lines, micro-impact pitting, and mineral grain.
 */
function createGeologicalMaps(size = 256) {
  if (typeof document === 'undefined') {
    return { albedoMap: null, normalMap: null, bumpMap: null, roughnessMap: null }
  }
  const albedoCanvas = document.createElement('canvas')
  const normalCanvas = document.createElement('canvas')
  const bumpCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  albedoCanvas.width = size
  albedoCanvas.height = size
  normalCanvas.width = size
  normalCanvas.height = size
  bumpCanvas.width = size
  bumpCanvas.height = size
  roughCanvas.width = size
  roughCanvas.height = size

  const aCtx = albedoCanvas.getContext('2d')
  const nCtx = normalCanvas.getContext('2d')
  const bCtx = bumpCanvas.getContext('2d')
  const rCtx = roughCanvas.getContext('2d')
  if (!aCtx || !nCtx || !bCtx || !rCtx) {
    return { albedoMap: null, normalMap: null, bumpMap: null, roughnessMap: null }
  }

  const heights = new Float32Array(size * size)
  const aImg = aCtx.createImageData(size, size)
  const nImg = nCtx.createImageData(size, size)
  const bImg = bCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const aData = aImg.data
  const nData = nImg.data
  const bData = bImg.data
  const rData = rImg.data

  // Micro-impact pits evaluated in seamless torus UV space
  const microPits = []
  for (let p = 0; p < 18; p++) {
    microPits.push({
      u: hash3(p, 41, 7, 13),
      v: hash3(p, 41, 19, 29),
      rad: 0.022 + hash3(p, 41, 37, 43) * 0.042,
      depth: 0.14 + hash3(p, 41, 53, 59) * 0.18,
    })
  }

  for (let y = 0; y < size; y++) {
    const nyNorm = y / size
    const ny = nyNorm * Math.PI * 2
    for (let x = 0; x < size; x++) {
      const nxNorm = x / size
      const nx = nxNorm * Math.PI * 2
      const sx = Math.cos(nx) * 2.1
      const sy = Math.sin(nx) * 2.1
      const sz = Math.cos(ny) * 2.1 + Math.sin(ny) * 1.25

      const macro = fbm3(sx, sy, sz, 11, 4) * 0.5 + 0.5
      const micro = fbm3(sx * 4.2, sy * 4.2, sz * 4.2, 59, 3) * 0.5 + 0.5
      const ridge = ridged3(sx * 2.4, sy * 2.4, sz * 2.4, 97)
      // Sharp geological fracture cracks
      const crackRaw = Math.abs(fbm3(sx * 3.1 + 1.4, sy * 3.1, sz * 3.1 - 0.8, 131, 3))
      const crack = Math.max(0, 1 - crackRaw * 9.5) * 0.28

      let pitDip = 0
      let pitRim = 0
      for (let p = 0; p < microPits.length; p++) {
        const pt = microPits[p]
        let du = Math.abs(nxNorm - pt.u)
        let dv = Math.abs(nyNorm - pt.v)
        if (du > 0.5) du = 1 - du
        if (dv > 0.5) dv = 1 - dv
        const d = Math.hypot(du, dv)
        if (d < pt.rad * 1.35) {
          const u = d / pt.rad
          if (u < 1.0) {
            pitDip = Math.max(pitDip, (1 - u * u) * pt.depth)
          } else {
            pitRim = Math.max(pitRim, Math.sin(((u - 1) / 0.35) * Math.PI) * pt.depth * 0.32)
          }
        }
      }

      const hVal = THREE.MathUtils.clamp(
        macro * 0.38 + micro * 0.28 + ridge * 0.28 + pitRim - pitDip - crack,
        0,
        1,
      )
      heights[y * size + x] = hVal

      // Albedo mineral speckle variation (dark dust in cracks/pits, cool dusty silicate on ridges)
      const grain = hash3(x, y, 17, 73)
      const mineral = THREE.MathUtils.clamp(
        0.74 + ridge * 0.16 + (micro - 0.5) * 0.14 + (grain - 0.5) * 0.08 - crack * 0.5 - pitDip * 0.35,
        0.48,
        1.0,
      )
      const idx = (y * size + x) * 4
      aData[idx] = Math.round(mineral * 244)
      aData[idx + 1] = Math.round(mineral * 238)
      aData[idx + 2] = Math.round(Math.min(1, mineral * 1.05) * 255)
      aData[idx + 3] = 255

      const bv = Math.round(hVal * 255)
      bData[idx] = bv
      bData[idx + 1] = bv
      bData[idx + 2] = bv
      bData[idx + 3] = 255

      const rVal = THREE.MathUtils.clamp(0.84 + (1 - ridge) * 0.14 - micro * 0.08 + crack * 0.25 + pitDip * 0.18, 0.58, 1.0)
      const rv = Math.round(rVal * 255)
      rData[idx] = rv
      rData[idx + 1] = rv
      rData[idx + 2] = rv
      rData[idx + 3] = 255
    }
  }

  // Sobel tangent-space normal map pass from continuous wrapped heightfield
  const strength = size >= 384 ? 3.2 : 2.5
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size
    const yp = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size

      const tl = heights[ym * size + xm]
      const tc = heights[ym * size + x]
      const tr = heights[ym * size + xp]
      const ml = heights[y * size + xm]
      const mr = heights[y * size + xp]
      const bl = heights[yp * size + xm]
      const bc = heights[yp * size + x]
      const br = heights[yp * size + xp]

      const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength
      const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength
      const nx = -dX
      const ny = -dY
      const nz = 1.0
      const invLen = 1 / Math.hypot(nx, ny, nz)

      const idx = (y * size + x) * 4
      nData[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255)
      nData[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255)
      nData[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255)
      nData[idx + 3] = 255
    }
  }

  aCtx.putImageData(aImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const albedoMap = new THREE.CanvasTexture(albedoCanvas)
  albedoMap.colorSpace = THREE.SRGBColorSpace
  albedoMap.wrapS = THREE.RepeatWrapping
  albedoMap.wrapT = THREE.RepeatWrapping
  albedoMap.repeat.set(2, 2)

  const normalMap = new THREE.CanvasTexture(normalCanvas)
  normalMap.wrapS = THREE.RepeatWrapping
  normalMap.wrapT = THREE.RepeatWrapping
  normalMap.repeat.set(2, 2)

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.wrapS = THREE.RepeatWrapping
  bumpMap.wrapT = THREE.RepeatWrapping

  const roughnessMap = new THREE.CanvasTexture(roughCanvas)
  roughnessMap.wrapS = THREE.RepeatWrapping
  roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.repeat.set(2, 2)

  return { albedoMap, normalMap, bumpMap, roughnessMap }
}

const MOON_RIM_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`

const MOON_RIM_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    vec3 sunDir = normalize(vec3(0.76, 0.42, 0.48));
    float ndotv = clamp(dot(n, v), 0.0, 1.0);
    float rim = pow(max(0.001, 1.0 - ndotv), 3.6);
    float sunMask = 0.14 + 0.86 * smoothstep(-0.22, 0.65, dot(n, sunDir));
    float alpha = rim * sunMask * uIntensity;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.45));
  }
`

function createCometGlowTexture() {
  if (typeof document === 'undefined') return null
  const size = 96
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size / 2
    const grad = ctx.createRadialGradient(c, c, 0.5, c, c, c)
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)')
    grad.addColorStop(0.18, 'rgba(222, 232, 255, 0.84)')
    grad.addColorStop(0.45, 'rgba(184, 152, 255, 0.28)')
    grad.addColorStop(1.0, 'rgba(18, 12, 42, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Curated multi-depth asteroid belt spanning 4 distinct geological morphologies and
 * orbital tracks across outer background/mid/foreground corridors clear of content.
 */
const ASTEROID_SPECS = [
  { variant: 0, base: [-7.65, 3.65, -2.1], mobileBase: [-3.55, 3.35, -3.2], scale: 0.18, depthFactor: 1.22, color: '#756e96', rotSpeed: [0.16, 0.22, -0.09], orbitRx: 0.42, orbitRy: 0.16, orbitRz: 0.24, orbitFreq: 0.13, phase: 0.4 },
  { variant: 0, base: [7.85, 3.45, -1.85], mobileBase: [3.62, 3.12, -3.1], scale: 0.165, depthFactor: 1.26, color: '#847ca2', rotSpeed: [-0.14, 0.19, 0.12], orbitRx: 0.36, orbitRy: 0.14, orbitRz: 0.22, orbitFreq: 0.11, phase: 1.3 },
  { variant: 0, base: [-8.15, -3.55, -2.5], mobileBase: [-3.68, -3.35, -3.6], scale: 0.21, depthFactor: 1.12, color: '#676187', rotSpeed: [0.12, -0.17, 0.11], orbitRx: 0.48, orbitRy: 0.15, orbitRz: 0.25, orbitFreq: 0.09, phase: 2.3 },
  { variant: 0, base: [8.25, -3.72, -3.2], mobileBase: [3.52, -3.55, -3.8], scale: 0.2, depthFactor: 1.04, color: '#7a729a', rotSpeed: [-0.18, 0.13, -0.08], orbitRx: 0.44, orbitRy: 0.14, orbitRz: 0.2, orbitFreq: 0.12, phase: 3.1 },
  { variant: 0, base: [-7.05, 4.48, -6.3], mobileBase: [-3.85, 4.05, -7.2], scale: 0.28, depthFactor: 0.72, color: '#625b80', rotSpeed: [0.09, 0.14, 0.06], orbitRx: 0.55, orbitRy: 0.2, orbitRz: 0.32, orbitFreq: 0.08, phase: 4.0 },

  { variant: 1, base: [-6.65, -4.22, -3.5], mobileBase: [-3.2, -3.85, -4.2], scale: 0.155, depthFactor: 1.0, color: '#80779e', rotSpeed: [0.19, -0.14, 0.15], orbitRx: 0.38, orbitRy: 0.14, orbitRz: 0.2, orbitFreq: 0.14, phase: 0.8 },
  { variant: 1, base: [6.55, 4.18, -3.9], mobileBase: [3.15, 3.82, -4.6], scale: 0.175, depthFactor: 0.96, color: '#6b648d', rotSpeed: [-0.15, 0.16, -0.13], orbitRx: 0.42, orbitRy: 0.16, orbitRz: 0.24, orbitFreq: 0.1, phase: 1.7 },
  { variant: 1, base: [0.75, -4.52, -4.8], mobileBase: [0.35, -4.15, -5.2], scale: 0.2, depthFactor: 0.88, color: '#736b93', rotSpeed: [0.12, 0.18, 0.09], orbitRx: 0.52, orbitRy: 0.12, orbitRz: 0.26, orbitFreq: 0.12, phase: 2.6 },
  { variant: 1, base: [6.95, -4.35, -6.9], mobileBase: [3.45, -4.15, -7.6], scale: 0.29, depthFactor: 0.66, color: '#746c93', rotSpeed: [-0.1, -0.12, 0.08], orbitRx: 0.48, orbitRy: 0.18, orbitRz: 0.28, orbitFreq: 0.08, phase: 4.8 },
  { variant: 1, base: [-9.25, 0.65, -9.0], mobileBase: [-4.35, 0.85, -9.8], scale: 0.32, depthFactor: 0.52, color: '#5e587e', rotSpeed: [0.08, 0.11, -0.05], orbitRx: 0.6, orbitRy: 0.22, orbitRz: 0.28, orbitFreq: 0.07, phase: 5.5 },

  { variant: 2, base: [-1.15, 4.58, -5.4], mobileBase: [-0.45, 4.25, -5.8], scale: 0.21, depthFactor: 0.84, color: '#837aa2', rotSpeed: [-0.13, -0.15, 0.1], orbitRx: 0.56, orbitRy: 0.14, orbitRz: 0.22, orbitFreq: 0.11, phase: 3.5 },
  { variant: 2, base: [9.45, -0.55, -9.4], mobileBase: [4.42, -0.95, -10.2], scale: 0.31, depthFactor: 0.5, color: '#6e668e', rotSpeed: [-0.07, 0.12, 0.06], orbitRx: 0.54, orbitRy: 0.18, orbitRz: 0.3, orbitFreq: 0.075, phase: 6.1 },
  { variant: 2, base: [-8.85, 2.35, -7.5], mobileBase: [-4.15, 2.35, -8.5], scale: 0.25, depthFactor: 0.62, color: '#666086', rotSpeed: [0.1, 0.09, -0.07], orbitRx: 0.46, orbitRy: 0.18, orbitRz: 0.26, orbitFreq: 0.09, phase: 4.2 },
  { variant: 2, base: [8.75, 2.15, -8.0], mobileBase: [4.1, 2.05, -8.8], scale: 0.25, depthFactor: 0.58, color: '#787098', rotSpeed: [-0.09, 0.11, 0.07], orbitRx: 0.44, orbitRy: 0.16, orbitRz: 0.26, orbitFreq: 0.085, phase: 5.0 },

  { variant: 3, base: [-4.85, -5.05, -10.6], mobileBase: [-2.85, -4.65, -11.2], scale: 0.36, depthFactor: 0.42, color: '#5c5778', rotSpeed: [0.06, -0.08, 0.05], orbitRx: 0.62, orbitRy: 0.2, orbitRz: 0.34, orbitFreq: 0.065, phase: 5.8 },
  { variant: 3, base: [5.15, 4.92, -11.0], mobileBase: [2.95, 4.65, -11.6], scale: 0.34, depthFactor: 0.4, color: '#6d668d', rotSpeed: [-0.07, 0.09, -0.04], orbitRx: 0.58, orbitRy: 0.18, orbitRz: 0.32, orbitFreq: 0.06, phase: 0.2 },
  { variant: 3, base: [-10.8, -1.8, -12.8], mobileBase: [-4.6, -1.8, -13.2], scale: 0.42, depthFactor: 0.34, color: '#5c5678', rotSpeed: [0.05, 0.07, -0.04], orbitRx: 0.65, orbitRy: 0.22, orbitRz: 0.3, orbitFreq: 0.055, phase: 2.0 },
  { variant: 3, base: [10.9, 1.4, -13.4], mobileBase: [4.65, 1.4, -13.8], scale: 0.4, depthFactor: 0.32, color: '#6e678b', rotSpeed: [-0.05, 0.08, 0.04], orbitRx: 0.6, orbitRy: 0.2, orbitRz: 0.3, orbitFreq: 0.05, phase: 3.9 },
]

const DISTANT_MOON_SPECS = [
  {
    id: 'distant-moon-violet',
    base: [-11.8, -5.65, -22.8],
    mobileBase: [-5.45, -5.15, -23.8],
    radius: 0.66,
    color: '#6b638d',
    emissive: '#130e26',
    rimColor: '#8d82d4',
    rotSpeed: 0.022,
    orbitAmp: [0.42, 0.22, 0.28],
    orbitFreq: 0.045,
    tilt: [0.18, 0.25, -0.14],
    salt: 31,
  },
  {
    id: 'distant-moon-silver',
    base: [15.4, 5.7, -21.8],
    mobileBase: [6.05, 5.25, -23.4],
    radius: 0.54,
    color: '#7c769b',
    emissive: '#111024',
    rimColor: '#a6b4ee',
    rotSpeed: -0.018,
    orbitAmp: [0.36, 0.18, 0.24],
    orbitFreq: 0.038,
    tilt: [-0.15, 0.4, 0.12],
    salt: 67,
  },
  {
    id: 'distant-moon-umbra',
    base: [3.4, -6.4, -24.8],
    mobileBase: [-1.45, -5.95, -25.6],
    radius: 0.48,
    color: '#5a5378',
    emissive: '#120d24',
    rimColor: '#9f80d9',
    rotSpeed: 0.015,
    orbitAmp: [0.32, 0.16, 0.2],
    orbitFreq: 0.042,
    tilt: [0.1, -0.22, 0.19],
    salt: 93,
  },
]

export function AsteroidBeltAndMoons({ isMemories, memoriesScrollRef, reducedMotion }) {
  const { size, camera } = useThree()
  const isMobile = size.width < 768

  const instRefs = useRef([])
  const moonRefs = useRef([])
  const dummyRef = useRef(null)
  const elapsedRef = useRef(0)
  const pointerPosRef = useRef({ x: 0, y: 0, active: false })
  const projVecRef = useRef(null)

  useEffect(() => {
    if (isMobile || reducedMotion || typeof window === 'undefined') {
      pointerPosRef.current = { x: 0, y: 0, active: false }
      return undefined
    }
    const onMove = (e) => {
      if (e.pointerType === 'touch') return
      pointerPosRef.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1
      pointerPosRef.current.y = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1)
      pointerPosRef.current.active = true
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [isMobile, reducedMotion])

  const rockGeos = useMemo(
    () => [
      createCrateredRockGeometry({
        detail: isMobile ? 2 : 3,
        salt: 17,
        irregularity: 0.24,
        ridgeStrength: 0.16,
        axisScale: [1.22, 0.8, 0.96],
        fracturePlanes: 2,
        strataStrength: 0.045,
        craterCount: 9,
        craterDepth: 0.145,
        bakeCavityAO: true,
      }),
      createCrateredRockGeometry({
        detail: isMobile ? 2 : 3,
        salt: 53,
        irregularity: 0.25,
        ridgeStrength: 0.14,
        axisScale: [1.38, 0.74, 0.86],
        dumbbellPinch: 0.68,
        fracturePlanes: 2,
        strataStrength: 0.035,
        craterCount: 10,
        craterDepth: 0.15,
        bakeCavityAO: true,
      }),
      createCrateredRockGeometry({
        detail: isMobile ? 2 : 3,
        salt: 89,
        irregularity: 0.29,
        ridgeStrength: 0.22,
        axisScale: [1.26, 0.68, 1.08],
        fracturePlanes: 3,
        strataStrength: 0.065,
        craterCount: 7,
        craterDepth: 0.13,
        bakeCavityAO: true,
      }),
      createCrateredRockGeometry({
        detail: isMobile ? 2 : 3,
        salt: 127,
        irregularity: 0.19,
        ridgeStrength: 0.13,
        axisScale: [1.08, 0.9, 0.98],
        fracturePlanes: 1,
        strataStrength: 0.025,
        craterCount: 12,
        craterDepth: 0.16,
        bakeCavityAO: true,
      }),
    ],
    [isMobile],
  )

  const moonGeos = useMemo(
    () =>
      DISTANT_MOON_SPECS.map((m) =>
        createCrateredRockGeometry({
          detail: isMobile ? 2 : 3,
          salt: m.salt,
          irregularity: 0.048,
          ridgeStrength: 0.05,
          axisScale: [1.02, 0.98, 1.0],
          craterCount: 16,
          craterDepth: 0.095,
        }),
      ),
    [isMobile],
  )

  const geoMaps = useMemo(() => createGeologicalMaps(isMobile ? 256 : 512), [isMobile])

  const rockMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#d4d0e6',
        map: geoMaps.albedoMap,
        normalMap: geoMaps.normalMap,
        normalScale: new THREE.Vector2(0.88, 0.88),
        roughnessMap: geoMaps.roughnessMap,
        roughness: 0.9,
        metalness: 0.14,
        vertexColors: true,
        envMapIntensity: 0.58,
        emissive: '#070512',
        emissiveIntensity: 0.015,
      }),
    [geoMaps],
  )

  const moonRimUniforms = useMemo(
    () =>
      DISTANT_MOON_SPECS.map((m) => ({
        uColor: { value: new THREE.Color(m.rimColor) },
        uIntensity: { value: 0.56 },
      })),
    [],
  )

  const variantLists = useMemo(() => {
    const budget = isMobile ? 12 : ASTEROID_SPECS.length
    const list = ASTEROID_SPECS.slice(0, budget)
    return [0, 1, 2, 3].map((v) => list.filter((a) => a.variant === v))
  }, [isMobile])

  const smoothedProgressRef = useRef(0)

  useEffect(() => {
    const color = new THREE.Color()
    variantLists.forEach((vList, vIdx) => {
      const mesh = instRefs.current[vIdx]
      if (!mesh) return
      vList.forEach((a, i) => {
        color.set(a.color)
        mesh.setColorAt(i, color)
      })
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    })
  }, [variantLists, isMemories])

  useEffect(() => {
    return () => {
      rockGeos.forEach((g) => g.dispose())
      moonGeos.forEach((g) => g.dispose())
      rockMat.dispose()
      if (geoMaps.albedoMap) geoMaps.albedoMap.dispose()
      if (geoMaps.normalMap) geoMaps.normalMap.dispose()
      if (geoMaps.bumpMap) geoMaps.bumpMap.dispose()
      if (geoMaps.roughnessMap) geoMaps.roughnessMap.dispose()
    }
  }, [rockGeos, moonGeos, rockMat, geoMaps])

  useFrame((state, delta) => {
    if (!isMemories || (typeof document !== 'undefined' && document.hidden)) return
    const safeDelta = Math.min(delta, 0.05)
    if (!reducedMotion) {
      elapsedRef.current += safeDelta
    }
    const t = elapsedRef.current
    const pTarget = memoriesScrollRef?.current?.progress ?? 0
    smoothedProgressRef.current = THREE.MathUtils.damp(
      smoothedProgressRef.current,
      pTarget,
      reducedMotion ? 24 : 13.5,
      safeDelta,
    )
    const p = smoothedProgressRef.current
    const camShiftX = isMemories ? state.camera.position.x : 0
    const camShiftY = isMemories ? state.camera.position.y - 0.24 : 0
    const travelArc = Math.sin(p * Math.PI)
    const dAmp = isMobile ? 0.55 : 1.0

    if (!dummyRef.current) dummyRef.current = new THREE.Object3D()
    if (!projVecRef.current) projVecRef.current = new THREE.Vector3()
    const dummyObj = dummyRef.current
    const projVec = projVecRef.current
    const ptr = pointerPosRef.current

    for (let vIdx = 0; vIdx < variantLists.length; vIdx++) {
      const specs = variantLists[vIdx]
      const mesh = instRefs.current[vIdx]
      if (!mesh || specs.length === 0) continue

      for (let i = 0; i < specs.length; i++) {
        const s = specs[i]
        const b = isMobile ? s.mobileBase : s.base
        const scrollOrbitalPhase = p * Math.PI * 0.55
        const orbitAngle = (reducedMotion ? 0 : t * s.orbitFreq) + s.phase + scrollOrbitalPhase
        const ox = Math.sin(orbitAngle) * s.orbitRx
        const oy = Math.cos(orbitAngle * 0.85) * s.orbitRy
        const oz = Math.sin(orbitAngle * 0.65 + 1.1) * s.orbitRz

        const parallaxX = -camShiftX * 0.24 * s.depthFactor
        const parallaxY = (-camShiftY * 0.18 + (p - 0.5) * 0.78) * s.depthFactor * dAmp
        const parallaxZ = travelArc * 0.68 * s.depthFactor

        const wx = b[0] + ox + parallaxX
        const wy = b[1] + oy + parallaxY
        const wz = b[2] + oz + parallaxZ

        let ptrNudge = 0
        if (ptr.active && !reducedMotion && !isMobile) {
          projVec.set(wx, wy, wz).project(camera)
          if (projVec.z > -1 && projVec.z < 1) {
            const dist2D = Math.hypot(projVec.x - ptr.x, projVec.y - ptr.y)
            if (dist2D < 0.36) {
              ptrNudge = (1 - dist2D / 0.36) * 0.28
            }
          }
        }

        dummyObj.position.set(
          wx + (ptr.active ? (projVec.x - ptr.x) * ptrNudge * 0.35 : 0),
          wy + (ptr.active ? (projVec.y - ptr.y) * ptrNudge * 0.35 : 0),
          wz,
        )
        const scrollSpin = p * Math.PI * 0.45 * (i % 2 === 0 ? 1 : -1)
        dummyObj.rotation.set(
          s.phase + t * s.rotSpeed[0] + scrollSpin * 0.35 + ptrNudge,
          s.phase * 1.4 + t * s.rotSpeed[1] + scrollSpin + ptrNudge * 1.2,
          s.phase * 0.7 + t * s.rotSpeed[2],
        )
        dummyObj.scale.setScalar(s.scale * (isMobile ? 0.86 : 1.0) * (1 + ptrNudge * 0.18))
        dummyObj.updateMatrix()
        mesh.setMatrixAt(i, dummyObj.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }

    for (let i = 0; i < DISTANT_MOON_SPECS.length; i++) {
      const mMesh = moonRefs.current[i]
      if (!mMesh) continue
      const spec = DISTANT_MOON_SPECS[i]
      const b = isMobile ? spec.mobileBase : spec.base
      const moonAngle = (reducedMotion ? 0 : t * spec.orbitFreq) + p * 0.8 + i * 1.9
      mMesh.position.set(
        b[0] - camShiftX * 0.08 * dAmp + Math.cos(moonAngle) * spec.orbitAmp[0],
        b[1] - camShiftY * 0.06 * dAmp + (p - 0.5) * 0.28 * dAmp + Math.sin(moonAngle * 0.8) * spec.orbitAmp[1],
        b[2] + travelArc * 0.52 + Math.sin(moonAngle) * spec.orbitAmp[2],
      )
      if (!reducedMotion) {
        mMesh.rotation.y = spec.tilt[1] + t * spec.rotSpeed + p * 0.35
      }
    }
  })

  if (!isMemories) return null

  return (
    <group>
      {variantLists.map((vList, vIdx) =>
        vList.length > 0 ? (
          <instancedMesh
            key={`asteroid-variant-${vIdx}`}
            ref={(el) => {
              instRefs.current[vIdx] = el
            }}
            args={[rockGeos[vIdx], rockMat, vList.length]}
            frustumCulled={false}
          />
        ) : null,
      )}

      {DISTANT_MOON_SPECS.map((moon, idx) => (
        <group
          key={moon.id}
          ref={(el) => {
            moonRefs.current[idx] = el
          }}
          position={isMobile ? moon.mobileBase : moon.base}
          rotation={moon.tilt}
          scale={moon.radius * (isMobile ? 0.76 : 1)}
        >
          <mesh geometry={moonGeos[idx]} frustumCulled={false}>
            <meshStandardMaterial
              color={moon.color}
              bumpMap={geoMaps.bumpMap}
              bumpScale={0.036}
              roughnessMap={geoMaps.roughnessMap}
              roughness={0.94}
              metalness={0.06}
              emissive={moon.emissive}
              emissiveIntensity={0.05}
            />
          </mesh>
          <mesh scale={1.045} frustumCulled={false}>
            <sphereGeometry args={[1, isMobile ? 20 : 28, isMobile ? 16 : 22]} />
            <shaderMaterial
              uniforms={moonRimUniforms[idx]}
              vertexShader={MOON_RIM_VERTEX}
              fragmentShader={MOON_RIM_FRAGMENT}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      ))}
    </group>
  )
}

const COMET_TRAIL_POINTS = 28

/**
 * Deterministic scroll-linked comet trajectories tied strictly to scroll windows so
 * scrolling forward or backward moves each comet consistently along its 3D orbit.
 */
const COMET_TRAJECTORIES = [
  {
    startP: 0.14,
    endP: 0.42,
    start: [-10.6, 4.35, -10.8],
    end: [11.2, 1.45, -20.8],
    arcY: 1.05,
    nucleusColor: '#e9f0ff',
    trailColorStart: '#f5e8ff',
    trailColorEnd: '#8b6be8',
  },
  {
    startP: 0.64,
    endP: 0.91,
    start: [10.8, 4.15, -11.4],
    end: [-10.8, 0.85, -21.2],
    arcY: 0.88,
    nucleusColor: '#ffe7f5',
    trailColorStart: '#ffd6f0',
    trailColorEnd: '#7d8eff',
  },
]

function createCometTrailSlotResources(trailColorStart, trailColorEnd) {
  const positions = new Float32Array(COMET_TRAIL_POINTS * 3)
  const colors = new Float32Array(COMET_TRAIL_POINTS * 3)
  const sizes = new Float32Array(COMET_TRAIL_POINTS)

  const cStart = new THREE.Color(trailColorStart)
  const cEnd = new THREE.Color(trailColorEnd)
  const mixed = new THREE.Color()

  for (let i = 0; i < COMET_TRAIL_POINTS; i++) {
    const t = i / (COMET_TRAIL_POINTS - 1)
    mixed.copy(cStart).lerp(cEnd, t)
    const fade = Math.pow(1 - t, 1.65)
    colors[i * 3] = mixed.r * fade
    colors[i * 3 + 1] = mixed.g * fade
    colors[i * 3 + 2] = mixed.b * fade
    sizes[i] = THREE.MathUtils.lerp(0.26, 0.035, t)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
  return { geo, positions }
}

const COMET_TRAIL_VERTEX = `
  attribute float aSize;
  attribute vec3 color;
  varying vec3 vColor;
  void main() {
    vColor = color;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = max(1.0, aSize * (280.0 / max(1.5, -mvPos.z)));
    gl_Position = projectionMatrix * mvPos;
  }
`

const COMET_TRAIL_FRAGMENT = `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float alpha = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(vColor, alpha * alpha * uOpacity);
  }
`

function evalCometCurve(traj, u, isMobile, outVec) {
  const ampX = isMobile ? 0.56 : 1.0
  const x = THREE.MathUtils.lerp(traj.start[0], traj.end[0], u) * ampX
  const y =
    THREE.MathUtils.lerp(traj.start[1], traj.end[1], u) +
    Math.sin(u * Math.PI) * traj.arcY
  const z = THREE.MathUtils.lerp(traj.start[2], traj.end[2], u)
  outVec.set(x, y, z)
}

/**
 * Scroll-driven deterministic 3D comets with irregular icy nuclei and tapered particle
 * wakes reusing fixed vertex buffers; cleanly reverses trajectory when scrolling backward.
 */
export function CosmicComets({ isMemories, memoriesScrollRef, reducedMotion }) {
  const { size } = useThree()
  const isMobile = size.width < 768

  const nucleusGeo = useMemo(
    () =>
      createCrateredRockGeometry({
        detail: 2,
        salt: 83,
        irregularity: 0.24,
        ridgeStrength: 0.14,
        axisScale: [1.14, 0.88, 0.94],
        craterCount: 4,
        craterDepth: 0.1,
      }),
    [],
  )
  const comaTex = useMemo(() => createCometGlowTexture(), [])
  const slotResources = useMemo(
    () =>
      COMET_TRAJECTORIES.map((tr) =>
        createCometTrailSlotResources(tr.trailColorStart, tr.trailColorEnd),
      ),
    [],
  )

  const cometUniforms = useMemo(
    () => COMET_TRAJECTORIES.map(() => ({ uOpacity: { value: 0 } })),
    [],
  )

  const groupRefs = useRef([])
  const nucleusRefs = useRef([])
  const pointsRefs = useRef([])
  const trailMatRefs = useRef([])
  const comaMatRefs = useRef([])
  const smoothedPRef = useRef(0)
  const prevURef = useRef([0, 0])
  const scratchRef = useRef(null)

  useEffect(() => {
    return () => {
      nucleusGeo.dispose()
      if (comaTex) comaTex.dispose()
      slotResources.forEach((res) => res.geo.dispose())
    }
  }, [nucleusGeo, comaTex, slotResources])

  useFrame((state, delta) => {
    if (!isMemories || reducedMotion || (typeof document !== 'undefined' && document.hidden)) return
    const safeDelta = Math.min(delta, 0.05)
    const targetP = memoriesScrollRef?.current?.progress ?? 0
    smoothedPRef.current = THREE.MathUtils.damp(smoothedPRef.current, targetP, 11, safeDelta)
    const p = smoothedPRef.current
    const t = state.clock.elapsedTime

    if (!scratchRef.current) {
      scratchRef.current = { head: new THREE.Vector3(), wake: new THREE.Vector3() }
    }
    const { head: scratchHead, wake: scratchWake } = scratchRef.current

    for (let i = 0; i < COMET_TRAJECTORIES.length; i++) {
      const traj = COMET_TRAJECTORIES[i]
      const group = groupRefs.current[i]
      const nuc = nucleusRefs.current[i]
      const pts = pointsRefs.current[i]

      const rawU = (p - traj.startP) / Math.max(0.001, traj.endP - traj.startP)
      if (rawU <= 0 || rawU >= 1) {
        if (group) group.visible = false
        prevURef.current[i] = rawU
        continue
      }

      if (group) group.visible = true
      const u = THREE.MathUtils.clamp(rawU, 0, 1)
      const vel = u - prevURef.current[i]
      prevURef.current[i] = u

      const fadeEnvelope = Math.sin(u * Math.PI)
      const alpha = THREE.MathUtils.clamp(fadeEnvelope * 1.25, 0, 1)

      evalCometCurve(traj, u, isMobile, scratchHead)
      if (nuc) {
        nuc.position.copy(scratchHead)
        nuc.rotation.set(u * Math.PI * 2.2, u * Math.PI * 3.1, t * 0.4)
      }

      if (comaMatRefs.current[i]) {
        comaMatRefs.current[i].opacity = 0.72 * alpha
      }
      if (trailMatRefs.current[i]) {
        trailMatRefs.current[i].uniforms.uOpacity.value = 0.85 * alpha
      }

      const trailDir = vel < -0.0005 ? -1 : 1
      const posAttr = pts?.geometry?.attributes?.position
      if (posAttr) {
        const arr = posAttr.array
        for (let k = 0; k < COMET_TRAIL_POINTS; k++) {
          const frac = k / (COMET_TRAIL_POINTS - 1)
          const lagU = THREE.MathUtils.clamp(u - trailDir * frac * 0.14, 0, 1)
          evalCometCurve(traj, lagU, isMobile, scratchWake)
          const spread = frac * 0.065
          const wave = k * 2.13 + t * 2.8
          arr[k * 3] = scratchWake.x + Math.sin(wave) * spread
          arr[k * 3 + 1] = scratchWake.y + Math.cos(wave * 1.3) * spread
          arr[k * 3 + 2] = scratchWake.z
        }
        posAttr.needsUpdate = true
      }
    }
  })

  if (!isMemories || reducedMotion) return null

  return (
    <group>
      {COMET_TRAJECTORIES.map((traj, idx) => (
        <group
          key={`cosmic-comet-${idx}`}
          ref={(el) => {
            groupRefs.current[idx] = el
          }}
          visible={false}
        >
          <group
            ref={(el) => {
              nucleusRefs.current[idx] = el
            }}
          >
            <mesh geometry={nucleusGeo} scale={isMobile ? 0.066 : 0.084}>
              <meshStandardMaterial
                color={traj.nucleusColor}
                emissive={traj.trailColorStart}
                emissiveIntensity={0.68}
                roughness={0.48}
                metalness={0.1}
              />
            </mesh>
            {comaTex ? (
              <sprite scale={[isMobile ? 0.46 : 0.6, isMobile ? 0.46 : 0.6, 1]}>
                <spriteMaterial
                  ref={(el) => {
                    comaMatRefs.current[idx] = el
                  }}
                  map={comaTex}
                  color={traj.trailColorStart}
                  transparent
                  opacity={0}
                  depthWrite={false}
                  toneMapped={false}
                  blending={THREE.AdditiveBlending}
                />
              </sprite>
            ) : null}
          </group>

          <points
            ref={(el) => {
              pointsRefs.current[idx] = el
            }}
            geometry={slotResources[idx].geo}
            frustumCulled={false}
          >
            <shaderMaterial
              ref={(el) => {
                trailMatRefs.current[idx] = el
              }}
              uniforms={cometUniforms[idx]}
              vertexShader={COMET_TRAIL_VERTEX}
              fragmentShader={COMET_TRAIL_FRAGMENT}
              transparent
              depthWrite={false}
              toneMapped={false}
              blending={THREE.AdditiveBlending}
            />
          </points>
        </group>
      ))}
    </group>
  )
}
