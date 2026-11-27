import * as THREE from 'three'

/**
 * Deterministic Mulberry32 PRNG for reproducible procedural food textures
 * without Math.random().
 */
function createPrng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)))
}

function hash2D(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * Tileable 2D periodic value noise on [0, period) x [0, period).
 */
function periodicNoise(u, v, period, seed) {
  const x = u * period
  const y = v * period
  const ix0 = Math.floor(x) % period
  const iy0 = Math.floor(y) % period
  const ix1 = (ix0 + 1) % period
  const iy1 = (iy0 + 1) % period

  const fx = x - Math.floor(x)
  const fy = y - Math.floor(y)
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)

  const n00 = hash2D((ix0 + period) % period, (iy0 + period) % period, seed)
  const n10 = hash2D((ix1 + period) % period, (iy0 + period) % period, seed)
  const n01 = hash2D((ix0 + period) % period, (iy1 + period) % period, seed)
  const n11 = hash2D((ix1 + period) % period, (iy1 + period) % period, seed)

  const nx0 = n00 + (n10 - n00) * sx
  const nx1 = n01 + (n11 - n01) * sx
  return nx0 + (nx1 - nx0) * sy
}

/**
 * Helper to draw an arc wrapped across tile edges so procedural CanvasTextures
 * tile seamlessly in both U and V.
 */
function fillWrappedEllipse(ctx, size, cx, cy, rx, ry, rotation = 0) {
  for (let ox = -1; ox <= 1; ox++) {
    const x = cx + ox * size
    if (x + rx < 0 || x - rx > size) continue
    for (let oy = -1; oy <= 1; oy++) {
      const y = cy + oy * size
      if (y + ry < 0 || y - ry > size) continue
      ctx.beginPath()
      ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/**
 * Creates a procedural CanvasTexture in DOM contexts, or a deterministic
 * DataTexture fallback in non-DOM test environments.
 */
function createProceduralTexture(size, colorSpace, drawCanvas, fillFallbackPixel) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx) {
      drawCanvas(ctx, size)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = colorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.needsUpdate = true
    return texture
  }

  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const [r, g, b, a = 255] = fillFallbackPixel(x, y, size)
      data[idx] = clampByte(r)
      data[idx + 1] = clampByte(g)
      data[idx + 2] = clampByte(b)
      data[idx + 3] = clampByte(a)
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  texture.colorSpace = colorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

function buildSpongeData(size) {
  const rand = createPrng(0x51a701)

  const finePores = []
  for (let i = 0; i < 1800; i++) {
    finePores.push({
      x: rand() * size,
      y: rand() * size,
      rx: 0.8 + rand() * 1.8,
      ry: 0.7 + rand() * 1.5,
      rot: rand() * Math.PI,
      depth: 0.35 + rand() * 0.55,
      warm: rand() > 0.3,
    })
  }

  const alveoli = []
  for (let i = 0; i < 280; i++) {
    alveoli.push({
      x: rand() * size,
      y: rand() * size,
      rx: 2.8 + rand() * 3.4,
      ry: 2.2 + rand() * 2.9,
      rot: rand() * Math.PI,
      depth: 0.55 + rand() * 0.45,
    })
  }

  const vanillaFlecks = []
  for (let i = 0; i < 90; i++) {
    vanillaFlecks.push({
      x: rand() * size,
      y: rand() * size,
      rx: 0.6 + rand() * 0.9,
      ry: 0.5 + rand() * 0.8,
      rot: rand() * Math.PI,
    })
  }

  return { finePores, alveoli, vanillaFlecks }
}

function buildSpongeTextures(textures) {
  const size = 512
  const { finePores, alveoli, vanillaFlecks } = buildSpongeData(size)

  const albedoMap = createProceduralTexture(
    size,
    THREE.SRGBColorSpace,
    (ctx, s) => {
      const baseGrad = ctx.createLinearGradient(0, 0, s, s)
      baseGrad.addColorStop(0, '#f2cf7d')
      baseGrad.addColorStop(0.5, '#ecc56e')
      baseGrad.addColorStop(1, '#e9bf66')
      ctx.fillStyle = baseGrad
      ctx.fillRect(0, 0, s, s)

      // Subtle golden baking warmth blotches
      for (let i = 0; i < 28; i++) {
        const u = ((i * 37) % 100) / 100
        const v = ((i * 61) % 100) / 100
        const n = periodicNoise(u, v, 6, 101 + i)
        ctx.fillStyle = n > 0.5 ? 'rgba(223, 176, 85, 0.16)' : 'rgba(255, 240, 198, 0.14)'
        fillWrappedEllipse(ctx, s, u * s, v * s, 26 + n * 24, 20 + n * 18, n * Math.PI)
      }

      for (let i = 0; i < finePores.length; i++) {
        const p = finePores[i]
        ctx.fillStyle = p.warm
          ? `rgba(176, 121, 46, ${(0.18 + p.depth * 0.24).toFixed(2)})`
          : `rgba(255, 244, 206, ${(0.14 + p.depth * 0.16).toFixed(2)})`
        fillWrappedEllipse(ctx, s, p.x, p.y, p.rx, p.ry, p.rot)
      }

      for (let i = 0; i < alveoli.length; i++) {
        const a = alveoli[i]
        // Soft pale crumb rim
        ctx.fillStyle = 'rgba(255, 244, 206, 0.34)'
        fillWrappedEllipse(ctx, s, a.x + 0.9, a.y + 0.9, a.rx * 1.1, a.ry * 1.1, a.rot)
        // Recessed golden-brown pore pocket
        ctx.fillStyle = `rgba(150, 98, 36, ${(0.34 + a.depth * 0.26).toFixed(2)})`
        fillWrappedEllipse(ctx, s, a.x, a.y, a.rx, a.ry, a.rot)
      }

      ctx.fillStyle = 'rgba(72, 42, 18, 0.62)'
      for (let i = 0; i < vanillaFlecks.length; i++) {
        const f = vanillaFlecks[i]
        fillWrappedEllipse(ctx, s, f.x, f.y, f.rx, f.ry, f.rot)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 16, 11)
      return [240 - n * 26, 203 - n * 30, 120 - n * 24, 255]
    },
  )
  albedoMap.repeat.set(1.5, 1.5)

  const bumpMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#b8b8b8'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < finePores.length; i++) {
        const p = finePores[i]
        const lum = Math.round(145 - p.depth * 55)
        ctx.fillStyle = `rgb(${lum}, ${lum}, ${lum})`
        fillWrappedEllipse(ctx, s, p.x, p.y, p.rx, p.ry, p.rot)
      }

      for (let i = 0; i < alveoli.length; i++) {
        const a = alveoli[i]
        const lum = Math.round(104 - a.depth * 48)
        ctx.fillStyle = `rgb(${lum}, ${lum}, ${lum})`
        fillWrappedEllipse(ctx, s, a.x, a.y, a.rx, a.ry, a.rot)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 18, 12)
      const g = 184 - n * 95
      return [g, g, g, 255]
    },
  )
  bumpMap.repeat.set(1.5, 1.5)

  const roughnessMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#eaeaea'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < finePores.length; i++) {
        const p = finePores[i]
        ctx.fillStyle = '#f5f5f5'
        fillWrappedEllipse(ctx, s, p.x, p.y, p.rx, p.ry, p.rot)
      }

      for (let i = 0; i < alveoli.length; i++) {
        const a = alveoli[i]
        ctx.fillStyle = '#fafafa'
        fillWrappedEllipse(ctx, s, a.x, a.y, a.rx, a.ry, a.rot)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 18, 13)
      const g = 234 + n * 18
      return [g, g, g, 255]
    },
  )
  roughnessMap.repeat.set(1.5, 1.5)

  textures.push(albedoMap, bumpMap, roughnessMap)
  return { albedoMap, bumpMap, roughnessMap }
}

function buildCreamTextures(textures) {
  const size = 256
  const rand = createPrng(0xc2ea11)
  const streaks = Array.from({ length: 44 }, () => ({
    x: rand() * size,
    y: rand() * size,
    rx: 18 + rand() * 44,
    ry: 1.4 + rand() * 3.4,
    blush: rand() > 0.35,
  }))
  const dimples = Array.from({ length: 140 }, () => ({
    x: rand() * size,
    y: rand() * size,
    rx: 0.8 + rand() * 1.6,
    ry: 0.6 + rand() * 1.1,
  }))

  const albedoMap = createProceduralTexture(
    size,
    THREE.SRGBColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#fcf5f0'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < streaks.length; i++) {
        const st = streaks[i]
        ctx.fillStyle = st.blush ? 'rgba(246, 206, 214, 0.26)' : 'rgba(255, 252, 249, 0.34)'
        fillWrappedEllipse(ctx, s, st.x, st.y, st.rx, st.ry, 0)
      }

      ctx.fillStyle = 'rgba(232, 198, 206, 0.22)'
      for (let i = 0; i < dimples.length; i++) {
        const d = dimples[i]
        fillWrappedEllipse(ctx, s, d.x, d.y, d.rx, d.ry, 0)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 8, 21)
      return [252 - n * 6, 245 - n * 18, 240 - n * 16, 255]
    },
  )

  const bumpMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#c8c8c8'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < streaks.length; i++) {
        const st = streaks[i]
        ctx.fillStyle = st.blush ? '#b4b4b4' : '#dcdcdc'
        fillWrappedEllipse(ctx, s, st.x, st.y, st.rx, st.ry, 0)
      }
      ctx.fillStyle = '#a8a8a8'
      for (let i = 0; i < dimples.length; i++) {
        const d = dimples[i]
        fillWrappedEllipse(ctx, s, d.x, d.y, d.rx, d.ry, 0)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 8, 22)
      const g = 180 + n * 40
      return [g, g, g, 255]
    },
  )

  const roughnessMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#dcdcdc'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < streaks.length; i++) {
        const st = streaks[i]
        ctx.fillStyle = st.blush ? '#c8c8c8' : '#f0f0f0'
        fillWrappedEllipse(ctx, s, st.x, st.y, st.rx, st.ry, 0)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 8, 23)
      const g = 200 + n * 40
      return [g, g, g, 255]
    },
  )

  textures.push(albedoMap, bumpMap, roughnessMap)
  return { albedoMap, bumpMap, roughnessMap }
}

function buildBerryTextures(textures) {
  const size = 256
  const rand = createPrng(0xbe4417)
  const pulps = Array.from({ length: 55 }, () => ({
    x: rand() * size,
    y: rand() * size,
    rx: 6 + rand() * 14,
    ry: 3 + rand() * 7,
    rot: rand() * Math.PI,
    dark: rand() > 0.45,
  }))
  const seeds = Array.from({ length: 110 }, () => ({
    x: rand() * size,
    y: rand() * size,
    rx: 1.0 + rand() * 0.8,
    ry: 0.6 + rand() * 0.5,
    rot: rand() * Math.PI,
  }))

  const albedoMap = createProceduralTexture(
    size,
    THREE.SRGBColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#aa2d4f'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < pulps.length; i++) {
        const p = pulps[i]
        ctx.fillStyle = p.dark ? 'rgba(122, 25, 54, 0.55)' : 'rgba(184, 53, 88, 0.45)'
        fillWrappedEllipse(ctx, s, p.x, p.y, p.rx, p.ry, p.rot)
      }

      ctx.fillStyle = '#d8ae68'
      for (let i = 0; i < seeds.length; i++) {
        const sd = seeds[i]
        fillWrappedEllipse(ctx, s, sd.x, sd.y, sd.rx, sd.ry, sd.rot)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 10, 31)
      return [156 + n * 30, 40 + n * 16, 72 + n * 20, 255]
    },
  )

  const bumpMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#9e9e9e'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < pulps.length; i++) {
        const p = pulps[i]
        ctx.fillStyle = p.dark ? '#828282' : '#bcbcbc'
        fillWrappedEllipse(ctx, s, p.x, p.y, p.rx, p.ry, p.rot)
      }
      ctx.fillStyle = '#ededed'
      for (let i = 0; i < seeds.length; i++) {
        const sd = seeds[i]
        fillWrappedEllipse(ctx, s, sd.x, sd.y, sd.rx, sd.ry, sd.rot)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 10, 32)
      const g = 140 + n * 60
      return [g, g, g, 255]
    },
  )

  const roughnessMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#d0d0d0'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < pulps.length; i++) {
        const p = pulps[i]
        ctx.fillStyle = p.dark ? '#bdbdbd' : '#dcdcdc'
        fillWrappedEllipse(ctx, s, p.x, p.y, p.rx, p.ry, p.rot)
      }
      ctx.fillStyle = '#f0f0f0'
      for (let i = 0; i < seeds.length; i++) {
        const sd = seeds[i]
        fillWrappedEllipse(ctx, s, sd.x, sd.y, sd.rx, sd.ry, sd.rot)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 10, 33)
      const g = 190 + n * 50
      return [g, g, g, 255]
    },
  )

  textures.push(albedoMap, bumpMap, roughnessMap)
  return { albedoMap, bumpMap, roughnessMap }
}

function buildFrostingTextures(textures) {
  const size = 512
  const rand = createPrng(0xf05719)

  const strokes = Array.from({ length: 75 }, () => ({
    x: rand() * size,
    y: rand() * size,
    rx: 42 + rand() * 88,
    ry: 1.5 + rand() * 3.8,
    bright: rand() > 0.48,
  }))

  const pinholes = Array.from({ length: 350 }, () => ({
    x: rand() * size,
    y: rand() * size,
    r: 0.6 + rand() * 0.9,
  }))

  const albedoMap = createProceduralTexture(
    size,
    THREE.SRGBColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#fafafa'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < strokes.length; i++) {
        const st = strokes[i]
        ctx.fillStyle = st.bright ? 'rgba(255, 255, 255, 0.4)' : 'rgba(244, 244, 244, 0.45)'
        fillWrappedEllipse(ctx, s, st.x, st.y, st.rx, st.ry, 0)
      }

      ctx.fillStyle = 'rgba(232, 228, 230, 0.45)'
      for (let i = 0; i < pinholes.length; i++) {
        const p = pinholes[i]
        fillWrappedEllipse(ctx, s, p.x, p.y, p.r, p.r, 0)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 6, 41)
      const g = 244 + n * 11
      return [g, g, g, 255]
    },
  )

  const bumpMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#c4c4c4'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < strokes.length; i++) {
        const st = strokes[i]
        ctx.fillStyle = st.bright ? '#d8d8d8' : '#b2b2b2'
        fillWrappedEllipse(ctx, s, st.x, st.y, st.rx, st.ry, 0)
      }

      ctx.fillStyle = '#888888'
      for (let i = 0; i < pinholes.length; i++) {
        const p = pinholes[i]
        fillWrappedEllipse(ctx, s, p.x, p.y, p.r, p.r, 0)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 6, 42)
      const g = 182 + n * 38
      return [g, g, g, 255]
    },
  )

  const roughnessMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#ebebeb'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < strokes.length; i++) {
        const st = strokes[i]
        ctx.fillStyle = st.bright ? '#d8d8d8' : '#ffffff'
        fillWrappedEllipse(ctx, s, st.x, st.y, st.rx, st.ry, 0)
      }

      ctx.fillStyle = '#f8f8f8'
      for (let i = 0; i < pinholes.length; i++) {
        const p = pinholes[i]
        fillWrappedEllipse(ctx, s, p.x, p.y, p.r, p.r, 0)
      }
    },
    (x, y, s) => {
      const n = periodicNoise(x / s, y / s, 6, 43)
      const g = 216 + n * 38
      return [g, g, g, 255]
    },
  )

  textures.push(albedoMap, bumpMap, roughnessMap)
  return { albedoMap, bumpMap, roughnessMap }
}

function buildStrawberryTextures(textures) {
  const size = 256
  const cols = 12
  const rows = 10
  const seedPoints = []

  for (let row = 0; row < rows; row++) {
    const v = (row + 0.5) / rows
    const stagger = (row % 2) * 0.5
    for (let col = 0; col < cols; col++) {
      const u = ((col + stagger) % cols) / cols
      seedPoints.push({
        x: u * size,
        y: v * size,
      })
    }
  }

  const albedoMap = createProceduralTexture(
    size,
    THREE.SRGBColorSpace,
    (ctx, s) => {
      // LatheGeometry UV v=0 is bottom (shoulder near calyx) -> v=1 is tip;
      // Canvas y=0 is top (tip in UV flipY=true) -> y=size is bottom (shoulder).
      const grad = ctx.createLinearGradient(0, 0, 0, s)
      grad.addColorStop(0, '#b81d38')
      grad.addColorStop(0.5, '#d42a48')
      grad.addColorStop(1, '#de4b58')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < seedPoints.length; i++) {
        const pt = seedPoints[i]
        ctx.fillStyle = 'rgba(110, 10, 26, 0.5)'
        fillWrappedEllipse(ctx, s, pt.x, pt.y, 4.2, 5.2, 0)
        ctx.fillStyle = '#e4be63'
        fillWrappedEllipse(ctx, s, pt.x, pt.y, 1.5, 2.3, 0)
      }
    },
    (x, y, s) => {
      const t = y / s
      return [184 + t * 38, 29 + t * 46, 56 + t * 32, 255]
    },
  )

  const bumpMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#c8c8c8'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < seedPoints.length; i++) {
        const pt = seedPoints[i]
        ctx.fillStyle = '#626262'
        fillWrappedEllipse(ctx, s, pt.x, pt.y, 4.4, 5.4, 0)
        ctx.fillStyle = '#efefef'
        fillWrappedEllipse(ctx, s, pt.x, pt.y, 1.6, 2.4, 0)
      }
    },
    () => [200, 200, 200, 255],
  )

  const roughnessMap = createProceduralTexture(
    size,
    THREE.NoColorSpace,
    (ctx, s) => {
      ctx.fillStyle = '#a8a8a8'
      ctx.fillRect(0, 0, s, s)

      for (let i = 0; i < seedPoints.length; i++) {
        const pt = seedPoints[i]
        ctx.fillStyle = '#cfcfcf'
        fillWrappedEllipse(ctx, s, pt.x, pt.y, 4.2, 5.2, 0)
        ctx.fillStyle = '#f2f2f2'
        fillWrappedEllipse(ctx, s, pt.x, pt.y, 1.6, 2.4, 0)
      }
    },
    () => [168, 168, 168, 255],
  )

  textures.push(albedoMap, bumpMap, roughnessMap)
  return { albedoMap, bumpMap, roughnessMap }
}

/**
 * Generates a standalone golden sponge-crumb albedo texture (backward-compatible
 * helper shared with cakeGeometry.js).
 */
export function createSpongeCrumbTexture() {
  const textures = []
  const { albedoMap } = buildSpongeTextures(textures)
  // Dispose unused auxiliary maps immediately so only albedoMap remains live
  textures.forEach((tex) => {
    if (tex !== albedoMap) tex.dispose()
  })
  return albedoMap
}

/**
 * Builds the complete studio-calibrated set of physically plausible cake food
 * materials and deterministic procedural textures, with idempotent disposal.
 */
export function createCakeMaterialSet() {
  const textures = []
  const materials = []
  let disposed = false

  const registerMat = (mat) => {
    materials.push(mat)
    return mat
  }

  const spongeTex = buildSpongeTextures(textures)
  const creamTex = buildCreamTextures(textures)
  const berryTex = buildBerryTextures(textures)
  const frostingTex = buildFrostingTextures(textures)
  const strawberryTex = buildStrawberryTextures(textures)

  const spongeCut = registerMat(
    new THREE.MeshStandardMaterial({
      color: '#fffbf0',
      map: spongeTex.albedoMap,
      bumpMap: spongeTex.bumpMap,
      bumpScale: 0.018,
      roughnessMap: spongeTex.roughnessMap,
      roughness: 0.94,
      metalness: 0,
      envMapIntensity: 0.35,
    }),
  )

  const creamCut = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#fffaf7',
      map: creamTex.albedoMap,
      bumpMap: creamTex.bumpMap,
      bumpScale: 0.007,
      roughnessMap: creamTex.roughnessMap,
      roughness: 0.52,
      metalness: 0,
      clearcoat: 0,
      sheen: 0.22,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#fff5f7'),
      envMapIntensity: 0.55,
    }),
  )

  const berryCut = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: berryTex.albedoMap,
      bumpMap: berryTex.bumpMap,
      bumpScale: 0.011,
      roughnessMap: berryTex.roughnessMap,
      roughness: 0.44,
      metalness: 0,
      clearcoat: 0.08,
      clearcoatRoughness: 0.45,
      envMapIntensity: 0.6,
    }),
  )

  const frostingOuter = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f4b6ca',
      map: frostingTex.albedoMap,
      bumpMap: frostingTex.bumpMap,
      bumpScale: 0.008,
      roughnessMap: frostingTex.roughnessMap,
      roughness: 0.68,
      metalness: 0,
      clearcoat: 0,
      sheen: 0.16,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#fff0f5'),
      envMapIntensity: 0.45,
    }),
  )

  const frostingCap = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f8cbda',
      map: frostingTex.albedoMap,
      bumpMap: frostingTex.bumpMap,
      bumpScale: 0.006,
      roughnessMap: frostingTex.roughnessMap,
      roughness: 0.62,
      metalness: 0,
      clearcoat: 0,
      sheen: 0.18,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color('#fff4f8'),
      envMapIntensity: 0.48,
    }),
  )

  const frostingIvory = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#fbf0ec',
      map: frostingTex.albedoMap,
      bumpMap: frostingTex.bumpMap,
      bumpScale: 0.007,
      roughnessMap: frostingTex.roughnessMap,
      roughness: 0.68,
      metalness: 0,
      clearcoat: 0,
      sheen: 0.16,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#fff5f8'),
      envMapIntensity: 0.45,
    }),
  )

  const ribbonBlush = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#eb9fbb',
      map: frostingTex.albedoMap,
      bumpMap: frostingTex.bumpMap,
      bumpScale: 0.007,
      roughnessMap: frostingTex.roughnessMap,
      roughness: 0.66,
      metalness: 0,
      clearcoat: 0,
      sheen: 0.16,
      sheenRoughness: 0.74,
      sheenColor: new THREE.Color('#fff0f5'),
      envMapIntensity: 0.45,
    }),
  )

  const drip = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f3a6c2',
      roughnessMap: frostingTex.roughnessMap,
      roughness: 0.42,
      metalness: 0,
      clearcoat: 0.14,
      clearcoatRoughness: 0.42,
      sheen: 0.12,
      sheenColor: new THREE.Color('#ffeef5'),
      envMapIntensity: 0.6,
    }),
  )

  const pearl = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#fdf5f2',
      roughness: 0.35,
      metalness: 0.04,
      clearcoat: 0.2,
      clearcoatRoughness: 0.32,
      iridescence: 0.22,
      iridescenceIOR: 1.3,
      sheen: 0.18,
      sheenColor: new THREE.Color('#ffeef7'),
      envMapIntensity: 0.72,
    }),
  )

  const pearlBlush = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f0cad7',
      roughness: 0.35,
      metalness: 0.04,
      clearcoat: 0.2,
      clearcoatRoughness: 0.32,
      iridescence: 0.22,
      iridescenceIOR: 1.3,
      sheen: 0.18,
      sheenColor: new THREE.Color('#ffeef7'),
      envMapIntensity: 0.72,
    }),
  )

  const strawberry = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: strawberryTex.albedoMap,
      bumpMap: strawberryTex.bumpMap,
      bumpScale: 0.016,
      roughnessMap: strawberryTex.roughnessMap,
      roughness: 0.42,
      metalness: 0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.32,
      sheen: 0.1,
      envMapIntensity: 0.65,
    }),
  )

  const calyx = registerMat(
    new THREE.MeshStandardMaterial({
      color: '#4c8052',
      roughness: 0.82,
      metalness: 0,
      envMapIntensity: 0.3,
    }),
  )

  const goldTrim = registerMat(
    new THREE.MeshStandardMaterial({
      color: '#e2aebc',
      roughness: 0.28,
      metalness: 0.8,
      envMapIntensity: 0.85,
    }),
  )

  const stand = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f8f2f5',
      roughness: 0.24,
      metalness: 0,
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
      sheen: 0.15,
      sheenColor: new THREE.Color('#f4e8f8'),
      envMapIntensity: 0.65,
    }),
  )

  const miniHeartPink = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f0b2c8',
      roughness: 0.46,
      metalness: 0,
      clearcoat: 0.1,
      sheen: 0.2,
      envMapIntensity: 0.5,
    }),
  )

  const miniHeartLavender = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: '#cbb2ec',
      roughness: 0.46,
      metalness: 0,
      clearcoat: 0.1,
      sheen: 0.2,
      envMapIntensity: 0.5,
    }),
  )

  const dispose = () => {
    if (disposed) return
    disposed = true
    materials.forEach((mat) => mat.dispose())
    textures.forEach((tex) => tex.dispose())
  }

  return {
    spongeCut,
    creamCut,
    berryCut,
    frostingOuter,
    frostingCap,
    frostingIvory,
    ribbonBlush,
    drip,
    pearl,
    pearlBlush,
    strawberry,
    calyx,
    goldTrim,
    stand,
    miniHeartPink,
    miniHeartLavender,
    dispose,
  }
}
