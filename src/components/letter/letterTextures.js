import * as THREE from 'three'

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

function buildSobelNormalData(hf, size, strength) {
  const out = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    const ym1 = (y - 1 + size) % size
    const yp1 = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm1 = (x - 1 + size) % size
      const xp1 = (x + 1) % size
      const dx =
        hf[ym1 * size + xp1] + 2 * hf[y * size + xp1] + hf[yp1 * size + xp1] -
        (hf[ym1 * size + xm1] + 2 * hf[y * size + xm1] + hf[yp1 * size + xm1])
      const dy =
        hf[yp1 * size + xm1] + 2 * hf[yp1 * size + x] + hf[yp1 * size + xp1] -
        (hf[ym1 * size + xm1] + 2 * hf[ym1 * size + x] + hf[ym1 * size + xp1])
      let nx = -dx * strength
      let ny = dy * strength
      let nz = 1.0
      const inv = 1 / Math.hypot(nx, ny, nz)
      nx *= inv
      ny *= inv
      nz *= inv
      const idx = (y * size + x) * 4
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255)
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      out[idx + 3] = 255
    }
  }
  return out
}

/**
 * Generates luxury matte-black cotton paper, brushed rose-silver foil liner,
 * obsidian stationery card, Sobel fiber tooth normals, and non-plastic roughness maps.
 */
export function createEnvelopeAndPaperMaps(size = 256) {
  if (typeof document === 'undefined') {
    return {
      blackAlbedo: null,
      charcoalStationery: null,
      linerAlbedo: null,
      paperNormal: null,
      paperRoughness: null,
    }
  }

  const baCanvas = document.createElement('canvas')
  const stCanvas = document.createElement('canvas')
  const lnCanvas = document.createElement('canvas')
  const nCanvas = document.createElement('canvas')
  const rCanvas = document.createElement('canvas')
  for (const c of [baCanvas, stCanvas, lnCanvas, nCanvas, rCanvas]) {
    c.width = size
    c.height = size
  }

  const baCtx = baCanvas.getContext('2d')
  const stCtx = stCanvas.getContext('2d')
  const lnCtx = lnCanvas.getContext('2d')
  const nCtx = nCanvas.getContext('2d')
  const rCtx = rCanvas.getContext('2d')
  if (!baCtx || !stCtx || !lnCtx || !nCtx || !rCtx) {
    return {
      blackAlbedo: null,
      charcoalStationery: null,
      linerAlbedo: null,
      paperNormal: null,
      paperRoughness: null,
    }
  }

  const baImg = baCtx.createImageData(size, size)
  const stImg = stCtx.createImageData(size, size)
  const lnImg = lnCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const hf = new Float32Array(size * size)

  for (let y = 0; y < size; y++) {
    const ay = (y / size) * Math.PI * 2
    for (let x = 0; x < size; x++) {
      const ax = (x / size) * Math.PI * 2
      const f1 = fbm2D(Math.cos(ax) * 2.6 + 3.2, Math.sin(ay) * 2.6 + 6.7, 3)
      const f2 = fbm2D(Math.sin(ax) * 5.2 + 8.5, Math.cos(ay) * 5.2 + 1.9, 2)
      // Subtle linen cotton cross-weave
      const weave =
        Math.sin(x * 0.72) * Math.sin(y * 0.72) * 0.08 +
        Math.cos((x + y) * 0.48) * 0.04
      const micro = hash2D(x * 0.91, y * 0.91)
      const grain = THREE.MathUtils.clamp(f1 * 0.5 + f2 * 0.28 + weave + micro * 0.14, 0, 1)
      hf[y * size + x] = grain

      const idx = (y * size + x) * 4

      // Obsidian cotton paper (#14121b .. #241f2f) — textured matte-black, never flat purple
      const blackLum = THREE.MathUtils.clamp(24 + (grain - 0.5) * 18, 15, 38)
      baImg.data[idx] = Math.round(blackLum * 0.98)
      baImg.data[idx + 1] = Math.round(blackLum * 0.95)
      baImg.data[idx + 2] = Math.round(blackLum * 1.09)
      baImg.data[idx + 3] = 255

      // Deep charcoal-obsidian stationery (#161320 .. #231e30)
      const stLum = THREE.MathUtils.clamp(22 + (grain - 0.5) * 14, 14, 34)
      stImg.data[idx] = Math.round(stLum * 0.98)
      stImg.data[idx + 1] = Math.round(stLum * 0.93)
      stImg.data[idx + 2] = Math.round(stLum * 1.12)
      stImg.data[idx + 3] = 255

      // Brushed champagne-rose silver foil inner envelope lining
      const brush = fbm2D(Math.cos(ax) * 1.4, y * 0.14, 2)
      const sheen = 148 + (brush - 0.5) * 34 + micro * 12
      lnImg.data[idx] = Math.round(THREE.MathUtils.clamp(sheen * 1.06, 118, 205))
      lnImg.data[idx + 1] = Math.round(THREE.MathUtils.clamp(sheen * 0.89, 100, 178))
      lnImg.data[idx + 2] = Math.round(THREE.MathUtils.clamp(sheen * 0.98, 110, 192))
      lnImg.data[idx + 3] = 255

      // Authentic matte paper roughness (0.76..0.94)
      const roughByte = Math.round(
        THREE.MathUtils.clamp(0.84 + (grain - 0.5) * 0.14, 0.74, 0.95) * 255,
      )
      rImg.data[idx] = roughByte
      rImg.data[idx + 1] = roughByte
      rImg.data[idx + 2] = roughByte
      rImg.data[idx + 3] = 255
    }
  }

  const nData = buildSobelNormalData(hf, size, 1.35)
  const nImg = new ImageData(nData, size, size)

  baCtx.putImageData(baImg, 0, 0)
  stCtx.putImageData(stImg, 0, 0)
  lnCtx.putImageData(lnImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const blackAlbedo = new THREE.CanvasTexture(baCanvas)
  blackAlbedo.colorSpace = THREE.SRGBColorSpace
  const charcoalStationery = new THREE.CanvasTexture(stCanvas)
  charcoalStationery.colorSpace = THREE.SRGBColorSpace
  const linerAlbedo = new THREE.CanvasTexture(lnCanvas)
  linerAlbedo.colorSpace = THREE.SRGBColorSpace
  const paperNormal = new THREE.CanvasTexture(nCanvas)
  const paperRoughness = new THREE.CanvasTexture(rCanvas)

  for (const tex of [blackAlbedo, charcoalStationery, linerAlbedo, paperNormal, paperRoughness]) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
  }

  return { blackAlbedo, charcoalStationery, linerAlbedo, paperNormal, paperRoughness }
}

/**
 * Generates artisan bittersweet dark chocolate marbling, cocoa nib reliefs, and glossy ganache roughness.
 */
export function createChocolateMaps(size = 256) {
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
  if (!aCtx || !nCtx || !rCtx) return { albedoMap: null, normalMap: null, roughnessMap: null }

  const aImg = aCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const hf = new Float32Array(size * size)

  for (let y = 0; y < size; y++) {
    const ay = (y / size) * Math.PI * 2
    for (let x = 0; x < size; x++) {
      const ax = (x / size) * Math.PI * 2
      const n0 = fbm2D(Math.cos(ax) * 2.1 + 4.4, Math.sin(ay) * 2.1 + 2.1, 3)
      const swirl = fbm2D(Math.cos(ax + n0 * 1.6) * 3.4 + 7.2, Math.sin(ay - n0 * 1.4) * 3.4 + 9.4, 3)
      const drizzle = Math.pow(0.5 + 0.5 * Math.sin(ax * 3.0 + swirl * 5.2), 3.0)
      const h = THREE.MathUtils.clamp(swirl * 0.65 + drizzle * 0.35, 0, 1)
      hf[y * size + x] = h

      const idx = (y * size + x) * 4
      // Deep bittersweet cocoa (#241009) to warm tempered caramel-cacao (#7a3e24)
      aImg.data[idx] = Math.round(34 + swirl * 56 + drizzle * 36)
      aImg.data[idx + 1] = Math.round(14 + swirl * 28 + drizzle * 20)
      aImg.data[idx + 2] = Math.round(9 + swirl * 16 + drizzle * 12)
      aImg.data[idx + 3] = 255

      const rb = Math.round(THREE.MathUtils.clamp(0.46 - drizzle * 0.24 - swirl * 0.08, 0.14, 0.56) * 255)
      rImg.data[idx] = rb
      rImg.data[idx + 1] = rb
      rImg.data[idx + 2] = rb
      rImg.data[idx + 3] = 255
    }
  }

  const nData = buildSobelNormalData(hf, size, 2.15)
  const nImg = new ImageData(nData, size, size)

  aCtx.putImageData(aImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const albedoMap = new THREE.CanvasTexture(aCanvas)
  albedoMap.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.CanvasTexture(nCanvas)
  const roughnessMap = new THREE.CanvasTexture(rCanvas)
  for (const t of [albedoMap, normalMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping
    t.wrapT = THREE.RepeatWrapping
  }
  return { albedoMap, normalMap, roughnessMap }
}

/**
 * Generates creamy neutral pearl-ivory ice-cream swirl maps without assuming a specific flavour.
 */
export function createIceCreamMaps(size = 256) {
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
  if (!aCtx || !nCtx || !rCtx) return { albedoMap: null, normalMap: null, roughnessMap: null }

  const aImg = aCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const hf = new Float32Array(size * size)

  for (let y = 0; y < size; y++) {
    const ay = (y / size) * Math.PI * 2
    for (let x = 0; x < size; x++) {
      const ax = (x / size) * Math.PI * 2
      const whip = fbm2D(Math.cos(ax) * 3.0 + 1.5, Math.sin(ay) * 3.0 + 5.2, 3)
      const spiral = Math.sin(ax * 4 + ay * 3 + whip * 2.6) * 0.14
      const crystalMicro = hash2D(x * 1.13, y * 1.13)
      const glint = crystalMicro > 0.93 ? 0.28 : 0
      const h = THREE.MathUtils.clamp(whip * 0.7 + spiral + crystalMicro * 0.14 + glint, 0, 1)
      hf[y * size + x] = h

      const idx = (y * size + x) * 4
      // Neutral pearl-vanilla moon cream (#e8dff0 .. #fffbf7)
      const lum = THREE.MathUtils.clamp(228 + (whip - 0.5) * 26 + glint * 20, 206, 255)
      aImg.data[idx] = Math.round(lum)
      aImg.data[idx + 1] = Math.round(lum * 0.96)
      aImg.data[idx + 2] = Math.round(THREE.MathUtils.clamp(lum * 0.98 + 4, 204, 255))
      aImg.data[idx + 3] = 255

      const rough = THREE.MathUtils.clamp(0.56 - glint * 0.36 + (whip - 0.5) * 0.14, 0.2, 0.72)
      const rb = Math.round(rough * 255)
      rImg.data[idx] = rb
      rImg.data[idx + 1] = rb
      rImg.data[idx + 2] = rb
      rImg.data[idx + 3] = 255
    }
  }

  const nData = buildSobelNormalData(hf, size, 1.55)
  const nImg = new ImageData(nData, size, size)

  aCtx.putImageData(aImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const albedoMap = new THREE.CanvasTexture(aCanvas)
  albedoMap.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.CanvasTexture(nCanvas)
  const roughnessMap = new THREE.CanvasTexture(rCanvas)
  for (const t of [albedoMap, normalMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping
    t.wrapT = THREE.RepeatWrapping
  }
  return { albedoMap, normalMap, roughnessMap }
}

/**
 * Generates crisp golden-toasted diamond crosshatch waffle wafer PBR maps for the Ice-Cream Moon base.
 */
export function createWaffleWaferMaps(size = 256) {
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
  if (!aCtx || !nCtx || !rCtx) return { albedoMap: null, normalMap: null, roughnessMap: null }

  const aImg = aCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const hf = new Float32Array(size * size)

  const gridFreq = 10
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      // Seamless rotated diamond crosshatch grid
      const d1 = Math.abs(Math.sin((u + v) * Math.PI * gridFreq))
      const d2 = Math.abs(Math.sin((u - v) * Math.PI * gridFreq))
      const ridge1 = THREE.MathUtils.smoothstep(d1, 0.72, 0.94)
      const ridge2 = THREE.MathUtils.smoothstep(d2, 0.72, 0.94)
      const ridge = Math.max(ridge1, ridge2)
      const bakeNoise = fbm2D(u * 8, v * 8, 2)
      const h = THREE.MathUtils.clamp(0.24 + ridge * 0.68 + (bakeNoise - 0.5) * 0.1, 0, 1)
      hf[y * size + x] = h

      const idx = (y * size + x) * 4
      // Warm toasted golden-bisque waffle (#9b6434 pocket .. #ddb07a crisp ridge)
      aImg.data[idx] = Math.round(144 + ridge * 68 + (bakeNoise - 0.5) * 18)
      aImg.data[idx + 1] = Math.round(94 + ridge * 56 + (bakeNoise - 0.5) * 14)
      aImg.data[idx + 2] = Math.round(52 + ridge * 40 + (bakeNoise - 0.5) * 10)
      aImg.data[idx + 3] = 255

      const roughByte = Math.round(THREE.MathUtils.clamp(0.74 - ridge * 0.14, 0.52, 0.85) * 255)
      rImg.data[idx] = roughByte
      rImg.data[idx + 1] = roughByte
      rImg.data[idx + 2] = roughByte
      rImg.data[idx + 3] = 255
    }
  }

  const nData = buildSobelNormalData(hf, size, 2.4)
  const nImg = new ImageData(nData, size, size)

  aCtx.putImageData(aImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const albedoMap = new THREE.CanvasTexture(aCanvas)
  albedoMap.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.CanvasTexture(nCanvas)
  const roughnessMap = new THREE.CanvasTexture(rCanvas)
  for (const t of [albedoMap, normalMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping
    t.wrapT = THREE.RepeatWrapping
  }
  return { albedoMap, normalMap, roughnessMap }
}

/**
 * Generates a crisp circular soft starlight particle sprite.
 */
export function createSoftStarSpriteTexture() {
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size * 0.5
    const grad = ctx.createRadialGradient(c, c, 0.4, c, c, c)
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)')
    grad.addColorStop(0.22, 'rgba(255, 232, 246, 0.92)')
    grad.addColorStop(0.55, 'rgba(218, 174, 242, 0.28)')
    grad.addColorStop(1.0, 'rgba(18, 10, 30, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Generates a subtle 4-point optical diffraction flare texture for the focal heartbeat star.
 */
export function createStarSpikeSpriteTexture() {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size * 0.5
    const core = ctx.createRadialGradient(c, c, 1, c, c, c * 0.72)
    core.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)')
    core.addColorStop(0.24, 'rgba(255, 198, 234, 0.78)')
    core.addColorStop(0.6, 'rgba(210, 120, 220, 0.16)')
    core.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)')
    ctx.fillStyle = core
    ctx.fillRect(0, 0, size, size)

    // Horizontal & vertical crisp optical spikes
    ctx.globalCompositeOperation = 'lighter'
    for (const vertical of [false, true]) {
      ctx.save()
      ctx.translate(c, c)
      if (vertical) ctx.rotate(Math.PI / 2)
      const grad = ctx.createLinearGradient(-c, 0, c, 0)
      grad.addColorStop(0.0, 'rgba(255, 176, 224, 0.0)')
      grad.addColorStop(0.38, 'rgba(255, 210, 238, 0.35)')
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)')
      grad.addColorStop(0.62, 'rgba(255, 210, 238, 0.35)')
      grad.addColorStop(1.0, 'rgba(255, 176, 224, 0.0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.moveTo(-c, 0)
      ctx.quadraticCurveTo(0, -3.4, c, 0)
      ctx.quadraticCurveTo(0, 3.4, -c, 0)
      ctx.fill()
      ctx.restore()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Remaps ExtrudeGeometry raw world-unit UVs into normalized [0, 1] planar UVs.
 */
export function normalizePlanarUVs(geometry) {
  geometry.computeBoundingBox()
  const bb = geometry.boundingBox
  if (!bb) return geometry
  const sizeX = Math.max(0.0001, bb.max.x - bb.min.x)
  const sizeY = Math.max(0.0001, bb.max.y - bb.min.y)
  const pos = geometry.attributes.position
  const uv = geometry.attributes.uv
  if (!pos || !uv) return geometry
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) - bb.min.x) / sizeX
    const v = (pos.getY(i) - bb.min.y) / sizeY
    uv.setXY(i, u, v)
  }
  uv.needsUpdate = true
  return geometry
}
