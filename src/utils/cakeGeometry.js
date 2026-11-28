import * as THREE from 'three'
import { createSpongeCrumbTexture } from './cakeMaterials.js'

export { createSpongeCrumbTexture }

export const TWO_PI = Math.PI * 2

export const CAKE_SHADOW_DEFAULTS = {
  castShadow: true,
  receiveShadow: true,
}

// M1 backward-compatible slice presets (removed in M2 interactive slicing)
export const SLICE_RANGES = [
  { start: 0.06, end: 0.66 },
  { start: 0.66, end: 1.24 },
  { start: 1.24, end: 1.8 },
]

export const MAX_SLICES = SLICE_RANGES.length

/**
 * Normalizes any finite angle into [0, 2*PI).
 */
export function normalizePhi(angle) {
  const mod = angle % TWO_PI
  const normalized = mod >= 0 ? mod : mod + TWO_PI
  return normalized >= TWO_PI ? 0 : normalized
}

/**
 * Converts a local (x, z) coordinate into Three.js LatheGeometry phi angle,
 * where phi = 0 is +Z and phi = PI/2 is +X.
 */
export function getPhiFromXZ(x, z) {
  return normalizePhi(Math.atan2(x, z))
}

function isPhiInArc(phi, phiStart, phiLength, margin = 0) {
  if (phiLength <= 0) return false
  if (phiLength >= TWO_PI - 1e-5) {
    return phiLength + margin * 2 > 0
  }
  const effectiveLen = phiLength + margin * 2
  if (effectiveLen <= 0) return false
  if (effectiveLen >= TWO_PI - 1e-5) return true

  const shiftedStart = normalizePhi(phiStart - margin)
  const offset = normalizePhi(normalizePhi(phi) - shiftedStart)
  return offset <= effectiveLen + 1e-7
}

/**
 * Checks whether angle phi lies within [start, end], supporting both
 * standard (start <= end) and 0/2*PI wrap-around (start > end) arcs.
 */
export function isPhiInRange(phi, start, end, margin = 0) {
  const spanRaw = end - start
  let phiStart
  let phiLength

  if (spanRaw >= TWO_PI - 1e-5) {
    phiStart = normalizePhi(start)
    phiLength = TWO_PI
  } else if (start <= end) {
    phiStart = normalizePhi(start)
    phiLength = spanRaw
  } else {
    phiStart = normalizePhi(start)
    phiLength = TWO_PI - phiStart + normalizePhi(end)
  }

  return isPhiInArc(phi, phiStart, phiLength, margin)
}

/**
 * Checks whether angle phi sits within any interval in `arcs`.
 */
export function isPhiInArcs(phi, arcs, margin = 0) {
  if (!Array.isArray(arcs) || arcs.length === 0) return false
  for (let i = 0; i < arcs.length; i++) {
    const arc = arcs[i]
    if (!arc) continue
    if (typeof arc.phiStart === 'number' && typeof arc.phiLength === 'number') {
      if (isPhiInArc(phi, arc.phiStart, arc.phiLength, margin)) return true
    } else if (typeof arc.start === 'number' && typeof arc.end === 'number') {
      if (isPhiInRange(phi, arc.start, arc.end, margin)) return true
    }
  }
  return false
}

/**
 * Checks whether angle phi sits too close to a radial cut plane.
 */
export function isPhiNearBoundary(phi, boundaries, tolerance = 0.048) {
  if (!Array.isArray(boundaries) || boundaries.length === 0) return false
  const n = normalizePhi(phi)
  for (let i = 0; i < boundaries.length; i++) {
    const diff = Math.abs(n - normalizePhi(boundaries[i]))
    const wrapped = Math.min(diff, TWO_PI - diff)
    if (wrapped < tolerance) return true
  }
  return false
}

/**
 * Deterministically filters decoration/candle items to those inside [startPhi, endPhi]
 * (with wrap-around support and optional negative/positive margin).
 */
export function filterItemsByArc(items, startPhi, endPhi, margin = 0, getPhi = null) {
  if (!Array.isArray(items) || items.length === 0) return []
  const readPhi = typeof getPhi === 'function' ? getPhi : (item) => item?.phi

  if (startPhi && typeof startPhi === 'object') {
    const arc = startPhi
    const arcMargin = typeof endPhi === 'number' ? endPhi : 0
    const arcGetPhi = typeof margin === 'function' ? margin : readPhi
    if (typeof arc.phiStart === 'number' && typeof arc.phiLength === 'number') {
      return items.filter((item) => {
        const phi = arcGetPhi(item)
        return Number.isFinite(phi) && isPhiInArc(phi, arc.phiStart, arc.phiLength, arcMargin)
      })
    }
    return items.filter((item) => {
      const phi = arcGetPhi(item)
      return Number.isFinite(phi) && isPhiInRange(phi, arc.start, arc.end, arcMargin)
    })
  }

  return items.filter((item) => {
    const phi = readPhi(item)
    return Number.isFinite(phi) && isPhiInRange(phi, startPhi, endPhi, margin)
  })
}

export const filterByArc = filterItemsByArc

/**
 * Normalizes and merges linear [start, end] sub-intervals on [0, 2*PI].
 */
function normalizeLinearArcs(arcs, epsilon = 1e-4) {
  if (!Array.isArray(arcs)) return []
  const segments = []

  for (let i = 0; i < arcs.length; i++) {
    const raw = arcs[i]
    if (!raw) continue

    let s
    let e
    if (typeof raw.phiStart === 'number' && typeof raw.phiLength === 'number') {
      if (!Number.isFinite(raw.phiStart) || !Number.isFinite(raw.phiLength)) continue
      if (raw.phiLength <= epsilon) continue
      if (raw.phiLength >= TWO_PI - epsilon) {
        segments.push({ start: 0, end: TWO_PI })
        continue
      }
      s = normalizePhi(raw.phiStart)
      const endUnwrapped = s + raw.phiLength
      if (endUnwrapped > TWO_PI + epsilon) {
        segments.push({ start: s, end: TWO_PI })
        segments.push({ start: 0, end: Math.min(TWO_PI, endUnwrapped - TWO_PI) })
      } else {
        segments.push({ start: s, end: Math.min(TWO_PI, endUnwrapped) })
      }
      continue
    }

    s = raw.start
    e = raw.end
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue

    const span = e - s
    if (span >= TWO_PI - epsilon) {
      segments.push({ start: 0, end: TWO_PI })
      continue
    }

    const ns = normalizePhi(s)
    if (s < e) {
      if (span > epsilon) {
        const endFromNs = ns + span
        if (endFromNs <= TWO_PI + epsilon) {
          segments.push({ start: ns, end: Math.min(TWO_PI, endFromNs) })
        } else {
          if (TWO_PI - ns > epsilon) segments.push({ start: ns, end: TWO_PI })
          const wrappedEnd = normalizePhi(endFromNs)
          if (wrappedEnd > epsilon) segments.push({ start: 0, end: wrappedEnd })
        }
      }
    } else if (s > e) {
      const ne = e >= TWO_PI - epsilon && e <= TWO_PI + epsilon ? TWO_PI : normalizePhi(e)
      if (TWO_PI - ns > epsilon) segments.push({ start: ns, end: TWO_PI })
      if (ne > epsilon) segments.push({ start: 0, end: ne })
    }
  }

  const valid = segments
    .map((seg) => ({
      start: Math.max(0, Math.min(TWO_PI, seg.start)),
      end: Math.max(0, Math.min(TWO_PI, seg.end)),
    }))
    .filter((seg) => seg.end - seg.start > epsilon)
    .sort((a, b) => a.start - b.start)

  const merged = []
  for (let i = 0; i < valid.length; i++) {
    const cur = valid[i]
    if (merged.length === 0) {
      merged.push({ start: cur.start, end: cur.end })
      continue
    }
    const prev = merged[merged.length - 1]
    if (cur.start <= prev.end + epsilon) {
      prev.end = Math.max(prev.end, cur.end)
    } else {
      merged.push({ start: cur.start, end: cur.end })
    }
  }

  return merged
}

/**
 * Merges touching linear [0, 2*PI] intervals and seamlessly wraps arcs that touch
 * across the 0 / 2*PI boundary into single contiguous circular sectors.
 */
export function coalesceCircularArcs(remainingArcs, epsilon = 1e-4) {
  const linear = normalizeLinearArcs(remainingArcs, epsilon)
  if (linear.length === 0) return []

  const circular = linear.map((seg) => {
    const phiLength = seg.end - seg.start
    const isFull = phiLength >= TWO_PI - epsilon
    return {
      phiStart: seg.start,
      phiLength,
      start: seg.start,
      end: isFull ? TWO_PI : seg.end >= TWO_PI - epsilon ? 0 : seg.end,
      isFull,
    }
  })

  if (circular.length > 1) {
    const first = circular[0]
    const last = circular[circular.length - 1]
    const lastEnd = last.phiStart + last.phiLength
    if (first.phiStart <= epsilon && lastEnd >= TWO_PI - epsilon) {
      const wrappedLength = TWO_PI - last.phiStart + (first.phiStart + first.phiLength)
      const isFull = wrappedLength >= TWO_PI - epsilon
      const mergedArc = {
        phiStart: isFull ? 0 : last.phiStart,
        phiLength: isFull ? TWO_PI : wrappedLength,
        start: isFull ? 0 : last.phiStart,
        end: isFull ? TWO_PI : normalizePhi(last.phiStart + wrappedLength),
        isFull,
      }
      circular.shift()
      circular[circular.length - 1] = mergedArc
    }
  } else if (circular[0].isFull) {
    circular[0].phiStart = 0
    circular[0].phiLength = TWO_PI
    circular[0].start = 0
    circular[0].end = TWO_PI
  }

  return circular
}

function subtractLinearRange(linearArcs, cutStart, cutEnd, epsilon) {
  const next = []
  for (let i = 0; i < linearArcs.length; i++) {
    const arc = linearArcs[i]
    if (cutEnd <= arc.start + epsilon || cutStart >= arc.end - epsilon) {
      next.push(arc)
      continue
    }
    if (cutStart > arc.start + epsilon) {
      next.push({ start: arc.start, end: Math.min(arc.end, cutStart) })
    }
    if (cutEnd < arc.end - epsilon) {
      next.push({ start: Math.max(arc.start, cutEnd), end: arc.end })
    }
  }
  return next
}

/**
 * Validates a user-defined two-stroke radial wedge (angleA, angleB) against
 * `remainingArcs` and returns the subtracted intervals plus remaining cake state.
 */
export function validateAndSubtractWedge(remainingArcs, angleA, angleB, options = {}) {
  const {
    minWidth = 0.24,
    maxWidth = 1.45,
    minRemainingFraction = 0.08,
    epsilon = 1e-4,
    direction = 'shorter',
  } = options

  if (!Number.isFinite(angleA) || !Number.isFinite(angleB)) {
    return {
      ok: false,
      reason: 'INVALID_ANGLES',
      message: 'Please draw two valid radial cuts from the cake edge toward the centre.',
    }
  }

  const linear = normalizeLinearArcs(remainingArcs, epsilon)
  if (linear.length === 0) {
    return {
      ok: false,
      reason: 'NO_CAKE_LEFT',
      message: 'No cake remains to slice.',
    }
  }

  const a = normalizePhi(angleA)
  const b = normalizePhi(angleB)
  const cwDiff = normalizePhi(b - a)
  const ccwDiff = TWO_PI - cwDiff

  if (Math.min(cwDiff, ccwDiff) < epsilon) {
    return {
      ok: false,
      reason: 'ZERO_WIDTH',
      message: 'Those two cuts are at the same spot. Draw your second cut a little further around the cake.',
    }
  }

  let start
  let width
  if (direction === 'cw') {
    start = a
    width = cwDiff
  } else if (direction === 'ccw') {
    start = b
    width = ccwDiff
  } else if (cwDiff <= Math.PI) {
    start = a
    width = cwDiff
  } else {
    start = b
    width = ccwDiff
  }

  const end = normalizePhi(start + width)
  const mid = normalizePhi(start + width * 0.5)

  if (width < minWidth) {
    return {
      ok: false,
      reason: 'TOO_NARROW',
      message: 'That slice is too thin to lift cleanly. Space your two cuts a little wider.',
    }
  }

  if (width > maxWidth) {
    return {
      ok: false,
      reason: 'TOO_WIDE',
      message: 'That slice is too wide! Keep your two cuts closer together for a neat slice.',
    }
  }

  const coalesced = coalesceCircularArcs(linear, epsilon)
  let contained = false
  for (let i = 0; i < coalesced.length; i++) {
    const arc = coalesced[i]
    if (arc.phiLength >= TWO_PI - epsilon) {
      contained = true
      break
    }
    const offset = normalizePhi(start - arc.phiStart)
    const dist = TWO_PI - offset <= epsilon ? 0 : offset
    if (dist >= -epsilon && dist + width <= arc.phiLength + epsilon) {
      contained = true
      break
    }
  }

  if (!contained) {
    return {
      ok: false,
      reason: 'OVERLAP_REMOVED',
      message: 'That cut crosses an already-served area. Try cutting in an uncut section of the cake.',
    }
  }

  const endUnwrapped = start + width
  let nextLinear = linear
  if (endUnwrapped > TWO_PI + epsilon) {
    nextLinear = subtractLinearRange(nextLinear, start, TWO_PI, epsilon)
    nextLinear = subtractLinearRange(nextLinear, 0, endUnwrapped - TWO_PI, epsilon)
  } else {
    nextLinear = subtractLinearRange(nextLinear, start, Math.min(TWO_PI, endUnwrapped), epsilon)
  }

  const nextRemainingArcs = normalizeLinearArcs(nextLinear, epsilon)
  let totalRemaining = 0
  for (let i = 0; i < nextRemainingArcs.length; i++) {
    totalRemaining += nextRemainingArcs[i].end - nextRemainingArcs[i].start
  }

  const remainingFraction = THREE.MathUtils.clamp(totalRemaining / TWO_PI, 0, 1)
  const coalescedNext = coalesceCircularArcs(nextRemainingArcs, epsilon)
  let maxArc = 0
  for (let i = 0; i < coalescedNext.length; i++) {
    if (coalescedNext[i].phiLength > maxArc) {
      maxArc = coalescedNext[i].phiLength
    }
  }

  const canCutMore = remainingFraction >= minRemainingFraction && maxArc >= minWidth

  return {
    ok: true,
    wedge: { start, end, width, mid },
    remainingArcs: nextRemainingArcs,
    remainingFraction,
    canCutMore,
  }
}

/**
 * M1 compatibility shim for pre-M2 BirthdayCake.jsx.
 */
export function getCutAngles(slicesCut) {
  if (slicesCut <= 0) {
    return {
      isCut: false,
      totalStart: 0,
      totalEnd: 0,
      sliceStart: 0,
      sliceEnd: 0,
      sliceMid: 0,
      remainingStart: 0,
      remainingLength: TWO_PI,
      boundaries: [],
    }
  }

  const clampedIdx = Math.min(slicesCut, MAX_SLICES) - 1
  const totalStart = SLICE_RANGES[0].start
  const totalEnd = SLICE_RANGES[clampedIdx].end
  const sliceStart = SLICE_RANGES[clampedIdx].start
  const sliceEnd = SLICE_RANGES[clampedIdx].end
  const sliceMid = (sliceStart + sliceEnd) * 0.5
  const remainingStart = totalEnd
  const remainingLength = TWO_PI - (totalEnd - totalStart)

  return {
    isCut: true,
    totalStart,
    totalEnd,
    sliceStart,
    sliceEnd,
    sliceMid,
    remainingStart,
    remainingLength,
    boundaries: [totalStart, totalEnd],
  }
}

/**
 * Rewrites LatheGeometry UVs to arc-length-normalized [0, 1] v and proportional
 * [0, 1] u so texel density stays uniform across full cakes and narrow wedges.
 */
function applyArcLengthLatheUVs(geometry, points, segments, phiLength) {
  const cumLen = new Float64Array(points.length)
  for (let j = 1; j < points.length; j++) {
    cumLen[j] = cumLen[j - 1] + points[j].distanceTo(points[j - 1])
  }
  const totalLen = Math.max(1e-6, cumLen[points.length - 1])
  const uvAttr = geometry.getAttribute('uv')
  const arcFraction = THREE.MathUtils.clamp(phiLength / TWO_PI, 0, 1)

  for (let i = 0; i <= segments; i++) {
    const u = THREE.MathUtils.clamp((i / segments) * arcFraction, 0, 1)
    for (let j = 0; j < points.length; j++) {
      const v = THREE.MathUtils.clamp(cumLen[j] / totalLen, 0, 1)
      uvAttr.setXY(i * points.length + j, u, v)
    }
  }
  uvAttr.needsUpdate = true
}

/**
 * Validates finite positions, normals, and [0, 1] UVs on a BufferGeometry.
 */
function validateBufferGeometry(geometry, label = 'geometry') {
  if (!geometry || !(geometry instanceof THREE.BufferGeometry)) {
    throw new Error(`Invalid BufferGeometry (${label})`)
  }
  const pos = geometry.getAttribute('position')
  const norm = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')

  if (!pos || pos.count === 0) {
    throw new Error(`Empty position attribute (${label})`)
  }
  if (!norm || norm.count !== pos.count) {
    throw new Error(`Missing or mismatched normal attribute (${label})`)
  }
  if (!uv || uv.count !== pos.count) {
    throw new Error(`Missing or mismatched uv attribute (${label})`)
  }

  for (let i = 0; i < pos.count; i++) {
    if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
      throw new Error(`Non-finite position vertex at ${i} (${label})`)
    }
    if (!Number.isFinite(norm.getX(i)) || !Number.isFinite(norm.getY(i)) || !Number.isFinite(norm.getZ(i))) {
      throw new Error(`Non-finite normal vertex at ${i} (${label})`)
    }
    const u = uv.getX(i)
    const v = uv.getY(i)
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < -1e-5 || u > 1 + 1e-5 || v < -1e-5 || v > 1 + 1e-5) {
      throw new Error(`Out-of-bounds UV (${u}, ${v}) at ${i} (${label})`)
    }
  }

  return geometry
}

/**
 * Builds a LatheGeometry profile for a bevelled cylindrical tier or frosting cap,
 * supporting both full 360° and arbitrary radial sectors with arc-length [0, 1] UVs.
 */
export function createTierLatheGeometry(
  radius,
  height,
  bevel = 0.045,
  radialSegments = 48,
  phiStart = 0,
  phiLength = TWO_PI,
) {
  const safePhiLength = THREE.MathUtils.clamp(phiLength, 1e-4, TWO_PI)
  const rInner = Math.max(0.04, radius - bevel)
  const points = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(rInner, 0),
    new THREE.Vector2(radius - bevel * 0.32, bevel * 0.22),
    new THREE.Vector2(radius, bevel),
    new THREE.Vector2(radius, height - bevel),
    new THREE.Vector2(radius - bevel * 0.32, height - bevel * 0.22),
    new THREE.Vector2(rInner, height),
    new THREE.Vector2(0, height),
  ]

  const clampedSegments = Math.max(8, Math.round((safePhiLength / TWO_PI) * radialSegments))
  const geometry = new THREE.LatheGeometry(points, clampedSegments, phiStart, safePhiLength)
  applyArcLengthLatheUVs(geometry, points, clampedSegments, safePhiLength)
  return validateBufferGeometry(geometry, 'tierLathe')
}

/**
 * Builds a solid open-ended ribbon band around a tier using LatheGeometry
 * with arc-length-normalized [0, 1] UVs.
 */
export function createRibbonSectorGeometry(
  innerRadius,
  outerRadius,
  height,
  radialSegments = 48,
  phiStart = 0,
  phiLength = TWO_PI,
) {
  const safePhiLength = THREE.MathUtils.clamp(phiLength, 1e-4, TWO_PI)
  const points = [
    new THREE.Vector2(innerRadius, 0),
    new THREE.Vector2(outerRadius, 0),
    new THREE.Vector2(outerRadius, height),
    new THREE.Vector2(innerRadius, height),
  ]
  const clampedSegments = Math.max(8, Math.round((safePhiLength / TWO_PI) * radialSegments))
  const geometry = new THREE.LatheGeometry(points, clampedSegments, phiStart, safePhiLength)
  applyArcLengthLatheUVs(geometry, points, clampedSegments, safePhiLength)
  return validateBufferGeometry(geometry, 'ribbonSector')
}

function normalizeShapeGeometryUVs(geometry, uOffset, uSpan, vOffset, vSpan) {
  const posAttr = geometry.getAttribute('position')
  const uvAttr = geometry.getAttribute('uv')
  const normAttr = geometry.getAttribute('normal')
  const safeUSpan = Math.max(1e-6, uSpan)
  const safeVSpan = Math.max(1e-6, vSpan)

  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i)
    const py = posAttr.getY(i)
    const u = THREE.MathUtils.clamp((Math.abs(px) - uOffset) / safeUSpan, 0, 1)
    const v = THREE.MathUtils.clamp((py - vOffset) / safeVSpan, 0, 1)
    uvAttr.setXY(i, u, v)
    if (normAttr) {
      normAttr.setXYZ(i, 0, 0, 1)
    }
  }
  uvAttr.needsUpdate = true
  if (normAttr) normAttr.needsUpdate = true
  return geometry
}

/**
 * Builds the non-overlapping outer frosting C-frame silhouette surrounding the
 * sponge/cream interior on a radial cut face.
 */
function createOuterFrostingCFrame(radius, height, bevel, innerR, yBottom, yTop, bodyTopY, mirrored) {
  const s = mirrored ? -1 : 1
  const rInner = Math.max(innerR + 0.004, radius - bevel)

  const outerPts = [
    [0, 0],
    [s * rInner, 0],
    [s * (radius - bevel * 0.32), bevel * 0.22],
    [s * radius, bevel],
  ]

  if (bodyTopY < height - 1e-4) {
    outerPts.push([s * radius, bodyTopY])
    outerPts.push([0, bodyTopY])
  } else {
    outerPts.push([s * radius, height - bevel])
    outerPts.push([s * (radius - bevel * 0.32), height - bevel * 0.22])
    outerPts.push([s * rInner, height])
    outerPts.push([0, height])
  }

  // Carve interior cutout [0, innerR] x [yBottom, yTop] without self-intersection
  const pts = [
    ...outerPts,
    [0, yTop],
    [s * innerR, yTop],
    [s * innerR, yBottom],
    [0, yBottom],
  ]

  // Maintain CCW winding in XY for +Z face normal
  const ordered = mirrored ? [pts[0], ...pts.slice(1).reverse()] : pts
  const shape = new THREE.Shape()
  shape.moveTo(ordered[0][0], ordered[0][1])
  for (let i = 1; i < ordered.length; i++) {
    shape.lineTo(ordered[i][0], ordered[i][1])
  }
  shape.closePath()

  const geometry = new THREE.ShapeGeometry(shape)
  normalizeShapeGeometryUVs(geometry, 0, radius, 0, bodyTopY)
  return validateBufferGeometry(geometry, 'outerFrostingCFrame')
}

/**
 * Builds the bevel-matched top cap end-cap silhouette sitting above bodyTopY.
 */
function createCapCutSilhouette(capSpec, mirrored) {
  const s = mirrored ? -1 : 1
  const { y, radius, height, bevel } = capSpec
  const rInner = Math.max(0.04, radius - bevel)
  const pts = [
    [0, y],
    [s * rInner, y],
    [s * (radius - bevel * 0.32), y + bevel * 0.22],
    [s * radius, y + bevel],
    [s * radius, y + height - bevel],
    [s * (radius - bevel * 0.32), y + height - bevel * 0.22],
    [s * rInner, y + height],
    [0, y + height],
  ]

  const ordered = mirrored ? [pts[0], ...pts.slice(1).reverse()] : pts
  const shape = new THREE.Shape()
  shape.moveTo(ordered[0][0], ordered[0][1])
  for (let i = 1; i < ordered.length; i++) {
    shape.lineTo(ordered[i][0], ordered[i][1])
  }
  shape.closePath()

  const geometry = new THREE.ShapeGeometry(shape)
  normalizeShapeGeometryUVs(geometry, 0, radius, y, height)
  return validateBufferGeometry(geometry, 'capCutSilhouette')
}

/**
 * Builds the disjoint ribbon end-cap quad sealing ribbonGeo at radial boundaries.
 */
function createRibbonEndCap(radius, ribbonSpec, mirrored) {
  const rMin = radius
  const rMax = Math.max(rMin + 0.004, ribbonSpec.outer)
  const yMin = ribbonSpec.y
  const yMax = ribbonSpec.y + ribbonSpec.height

  const x0 = mirrored ? -rMax : rMin
  const x1 = mirrored ? -rMin : rMax

  const shape = new THREE.Shape()
  shape.moveTo(x0, yMin)
  shape.lineTo(x1, yMin)
  shape.lineTo(x1, yMax)
  shape.lineTo(x0, yMax)
  shape.closePath()

  const geometry = new THREE.ShapeGeometry(shape)
  normalizeShapeGeometryUVs(geometry, rMin, rMax - rMin, yMin, ribbonSpec.height)
  return validateBufferGeometry(geometry, 'ribbonEndCap')
}

/**
 * Builds one vertex-shared undulating interior band (sponge, cream, or berry)
 * with strictly non-overlapping indices, +Z normal, and normalized [0, 1] UVs.
 */
function createUndulatingBandGeometry(rSamples, yLow, yHigh, radius, height, mirrored) {
  const count = rSamples.length
  const vertCount = count * 2
  const positions = new Float32Array(vertCount * 3)
  const normals = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const indices = []

  const sign = mirrored ? -1 : 1
  const safeR = Math.max(1e-6, radius)
  const safeH = Math.max(1e-6, height)

  for (let k = 0; k < count; k++) {
    const r = rSamples[k]
    const x = sign * r
    const u = THREE.MathUtils.clamp(r / safeR, 0, 1)
    const vLow = THREE.MathUtils.clamp(yLow[k] / safeH, 0, 1)
    const vHigh = THREE.MathUtils.clamp(yHigh[k] / safeH, 0, 1)

    const iLow = k * 2
    const iHigh = k * 2 + 1

    positions[iLow * 3] = x
    positions[iLow * 3 + 1] = yLow[k]
    positions[iLow * 3 + 2] = 0

    positions[iHigh * 3] = x
    positions[iHigh * 3 + 1] = yHigh[k]
    positions[iHigh * 3 + 2] = 0

    normals[iLow * 3] = 0
    normals[iLow * 3 + 1] = 0
    normals[iLow * 3 + 2] = 1

    normals[iHigh * 3] = 0
    normals[iHigh * 3 + 1] = 0
    normals[iHigh * 3 + 2] = 1

    uvs[iLow * 2] = u
    uvs[iLow * 2 + 1] = vLow
    uvs[iHigh * 2] = u
    uvs[iHigh * 2 + 1] = vHigh
  }

  for (let k = 0; k < count - 1; k++) {
    const bl = k * 2
    const tl = k * 2 + 1
    const br = (k + 1) * 2
    const tr = (k + 1) * 2 + 1

    if (!mirrored) {
      indices.push(bl, br, tr, bl, tr, tl)
    } else {
      indices.push(bl, tr, br, bl, tl, tr)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setIndex(indices)

  return validateBufferGeometry(geometry, 'undulatingBand')
}

/**
 * Generates deterministic, monotonic, non-crossing horizontal boundary curves
 * for interior sponge, cream filling, and berry compote bands.
 */
function buildUndulatingBoundaries(rSamples, innerR, yBottom, yTop, baseFractions, phaseSeed) {
  const span = yTop - yBottom
  const minClearance = Math.min(0.014, span / (baseFractions.length * 2.5))
  const curves = [rSamples.map(() => yBottom)]

  for (let b = 0; b < baseFractions.length; b++) {
    const baseY = yBottom + span * baseFractions[b]
    const amp = Math.min(0.0085, minClearance * 0.45)
    const freq1 = 2.4 + b * 0.7
    const freq2 = 5.1 + b * 0.9
    const phase = phaseSeed + b * 1.37
    const prevCurve = curves[curves.length - 1]
    const curve = new Array(rSamples.length)

    for (let k = 0; k < rSamples.length; k++) {
      const t = rSamples[k] / Math.max(1e-6, innerR)
      // Taper undulation smoothly to 0 at edges so bands stay strictly inside [yBottom, yTop]
      const envelope = Math.sin(t * Math.PI)
      const wave =
        (Math.sin(t * Math.PI * freq1 + phase) * 0.65 +
          Math.cos(t * Math.PI * freq2 - phase * 0.7) * 0.35) *
        amp *
        envelope
      const minAllowed = prevCurve[k] + minClearance
      const remainingBands = baseFractions.length - b
      const maxAllowed = yTop - remainingBands * minClearance
      curve[k] = THREE.MathUtils.clamp(baseY + wave, minAllowed, Math.max(minAllowed, maxAllowed))
    }
    curves.push(curve)
  }

  curves.push(rSamples.map(() => yTop))
  return curves
}

/**
 * Builds strictly non-overlapping layered cross-section geometry descriptors
 * for one radial cut plane of a tier:
 * - Outer frosting C-frame (zOffset: 0)
 * - Undulating golden sponge, cream filling, and berry compote bands (zOffset: 0)
 * - Disjoint top cap and ribbon end-caps when present (zOffset: 0)
 */
export function buildTierCutFaceLayers(tierSpec, mirrored) {
  const createdGeometries = []
  try {
    const {
      key,
      radius,
      height,
      bevel,
      outerColor,
      spongeColor,
      creamColor,
      berryColor,
      capColor,
      cap,
      ribbon,
    } = tierSpec

    const rInner = Math.max(0.04, radius - bevel)
    const bodyTopY = cap ? Math.min(height, cap.y) : height
    const frostSide = Math.max(bevel + 0.008, 0.048)
    const innerR = Math.min(rInner - 0.006, Math.max(0.08, radius - frostSide))
    const yBottom = 0.032
    const yTop = Math.min(bodyTopY - 0.032, height - 0.042)

    if (innerR <= 0.02 || yTop <= yBottom + 0.06) {
      throw new Error(`Degenerate cut-face bounds for tier ${key || 'unknown'}`)
    }

    const layers = []

    // 1. Disjoint outer frosting C-frame
    const frostingGeo = createOuterFrostingCFrame(
      radius,
      height,
      bevel,
      innerR,
      yBottom,
      yTop,
      bodyTopY,
      mirrored,
    )
    createdGeometries.push(frostingGeo)
    layers.push({
      kind: 'frosting',
      color: outerColor,
      geometry: frostingGeo,
      zOffset: 0,
    })

    // 2. Disjoint top glaze/buttercream cap end-cap
    if (cap) {
      const capCutGeo = createCapCutSilhouette(cap, mirrored)
      createdGeometries.push(capCutGeo)
      layers.push({
        kind: 'cap',
        color: cap.color || capColor || outerColor,
        geometry: capCutGeo,
        zOffset: 0,
      })
    }

    // 3. Disjoint ribbon end-cap
    if (ribbon) {
      const ribbonCutGeo = createRibbonEndCap(radius, ribbon, mirrored)
      createdGeometries.push(ribbonCutGeo)
      layers.push({
        kind: 'ribbon',
        color: ribbon.color || outerColor,
        geometry: ribbonCutGeo,
        zOffset: 0,
      })
    }

    // 4. Vertex-shared undulating interior bands (sponge -> cream -> berry -> cream -> sponge...)
    const radialSteps = 14
    const rSamples = Array.from(
      { length: radialSteps + 1 },
      (_, idx) => (idx / radialSteps) * innerR,
    )
    const phaseSeed = (key ? key.charCodeAt(key.length - 1) : 1) * 0.83

    const bandSpec =
      height >= 0.5
        ? {
            fractions: [0.3, 0.37, 0.42, 0.49, 0.72, 0.81],
            kinds: ['sponge', 'filling', 'berry', 'filling', 'sponge', 'filling', 'sponge'],
          }
        : {
            fractions: [0.34, 0.42, 0.48, 0.56],
            kinds: ['sponge', 'filling', 'berry', 'filling', 'sponge'],
          }

    const curves = buildUndulatingBoundaries(
      rSamples,
      innerR,
      yBottom,
      yTop,
      bandSpec.fractions,
      phaseSeed,
    )

    const colorForKind = (kind) => {
      if (kind === 'sponge') return spongeColor
      if (kind === 'filling') return creamColor
      return berryColor
    }

    for (let i = 0; i < bandSpec.kinds.length; i++) {
      const kind = bandSpec.kinds[i]
      const bandGeo = createUndulatingBandGeometry(
        rSamples,
        curves[i],
        curves[i + 1],
        radius,
        height,
        mirrored,
      )
      createdGeometries.push(bandGeo)
      layers.push({
        kind,
        color: colorForKind(kind),
        geometry: bandGeo,
        zOffset: 0,
      })
    }

    return layers
  } catch (err) {
    createdGeometries.forEach((geo) => geo.dispose())
    throw err
  }
}

/**
 * Generates a sculpted pedestal cake stand with a flared base, waisted stem,
 * and bevelled serving platter.
 */
export function createCakeStandGeometry() {
  const points = [
    new THREE.Vector2(0, -1.35),
    new THREE.Vector2(0.84, -1.35),
    new THREE.Vector2(0.88, -1.32),
    new THREE.Vector2(0.85, -1.27),
    new THREE.Vector2(0.42, -1.19),
    new THREE.Vector2(0.21, -1.04),
    new THREE.Vector2(0.16, -0.88),
    new THREE.Vector2(0.2, -0.74),
    new THREE.Vector2(0.46, -0.66),
    new THREE.Vector2(1.36, -0.59),
    new THREE.Vector2(1.44, -0.54),
    new THREE.Vector2(1.43, -0.485),
    new THREE.Vector2(1.36, -0.48),
    new THREE.Vector2(0, -0.48),
  ]
  const geometry = new THREE.LatheGeometry(points, 56)
  applyArcLengthLatheUVs(geometry, points, 56, TWO_PI)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Generates a delicate small porcelain side plate for serving the cut cake slice.
 */
export function createSlicePlateGeometry() {
  const points = [
    new THREE.Vector2(0, -0.045),
    new THREE.Vector2(0.32, -0.045),
    new THREE.Vector2(0.38, -0.03),
    new THREE.Vector2(0.55, 0.005),
    new THREE.Vector2(0.58, 0.032),
    new THREE.Vector2(0.54, 0.038),
    new THREE.Vector2(0.44, 0.014),
    new THREE.Vector2(0, 0.012),
  ]
  const geometry = new THREE.LatheGeometry(points, 40)
  applyArcLengthLatheUVs(geometry, points, 40, TWO_PI)
  geometry.computeVertexNormals()
  return geometry
}

export function createStrawberryGeometry() {
  const points = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.042, 0.015),
    new THREE.Vector2(0.068, 0.052),
    new THREE.Vector2(0.062, 0.095),
    new THREE.Vector2(0.036, 0.128),
    new THREE.Vector2(0, 0.142),
  ]
  const geometry = new THREE.LatheGeometry(points, 20)
  applyArcLengthLatheUVs(geometry, points, 20, TWO_PI)
  geometry.computeVertexNormals()
  return geometry
}

export function createMiniHeartGeometry() {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0.35)
  shape.bezierCurveTo(0.2, 0.9, 0.92, 0.94, 0.94, 0.28)
  shape.bezierCurveTo(0.96, -0.2, 0.42, -0.6, 0, -0.92)
  shape.bezierCurveTo(-0.42, -0.6, -0.96, -0.2, -0.94, 0.28)
  shape.bezierCurveTo(-0.92, 0.94, -0.2, 0.9, 0, 0.35)

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.07,
    bevelThickness: 0.09,
    curveSegments: 20,
  })
  geometry.center()
  geometry.computeVertexNormals()
  return geometry
}

export const TIER_SPECS = [
  {
    key: 't1',
    y: -0.48,
    radius: 1.12,
    height: 0.58,
    bevel: 0.05,
    segments: 52,
    outerColor: '#f4b6ca',
    spongeColor: '#f2cf7d',
    creamColor: '#fcf5f0',
    berryColor: '#a82c4e',
    roughness: 0.68,
    clearcoat: 0,
    sheen: 0.16,
    sheenColor: '#fff0f5',
    ribbon: {
      y: 0.215,
      inner: 1.115,
      outer: 1.132,
      height: 0.13,
      color: '#fbf0ec',
      roughness: 0.68,
      clearcoat: 0,
    },
  },
  {
    key: 't2',
    y: 0.1,
    radius: 0.82,
    height: 0.52,
    bevel: 0.045,
    segments: 48,
    outerColor: '#fbf0ec',
    spongeColor: '#f2cf7d',
    creamColor: '#fcf5f0',
    berryColor: '#a82c4e',
    capColor: '#f8cbda',
    roughness: 0.68,
    clearcoat: 0,
    sheen: 0.16,
    sheenColor: '#fff5f8',
    ribbon: {
      y: 0.175,
      inner: 0.815,
      outer: 0.831,
      height: 0.11,
      color: '#eb9fbb',
      roughness: 0.66,
      clearcoat: 0,
    },
    cap: {
      y: 0.475,
      radius: 0.835,
      height: 0.065,
      bevel: 0.025,
      color: '#f8cbda',
      roughness: 0.62,
      clearcoat: 0,
    },
  },
  {
    key: 't3',
    y: 0.625,
    radius: 0.56,
    height: 0.45,
    bevel: 0.042,
    segments: 44,
    outerColor: '#f4b6ca',
    spongeColor: '#f2cf7d',
    creamColor: '#fcf5f0',
    berryColor: '#a82c4e',
    capColor: '#f8cbda',
    roughness: 0.68,
    clearcoat: 0,
    sheen: 0.16,
    sheenColor: '#fff0f5',
    cap: {
      y: 0.41,
      radius: 0.575,
      height: 0.06,
      bevel: 0.024,
      color: '#f8cbda',
      roughness: 0.62,
      clearcoat: 0,
    },
  },
]

function buildSectorForTier(spec, phiStart, phiLength) {
  let bodyGeo = null
  let ribbonGeo = null
  let capGeo = null
  let startCutLayers = []
  let endCutLayers = []

  try {
    const isFull = phiLength >= TWO_PI - 0.001
    bodyGeo = createTierLatheGeometry(
      spec.radius,
      spec.height,
      spec.bevel,
      spec.segments,
      phiStart,
      phiLength,
    )
    ribbonGeo = spec.ribbon
      ? createRibbonSectorGeometry(
          spec.ribbon.inner,
          spec.ribbon.outer,
          spec.ribbon.height,
          spec.segments,
          phiStart,
          phiLength,
        )
      : null
    capGeo = spec.cap
      ? createTierLatheGeometry(
          spec.cap.radius,
          spec.cap.height,
          spec.cap.bevel,
          spec.segments,
          phiStart,
          phiLength,
        )
      : null

    startCutLayers = isFull ? [] : buildTierCutFaceLayers(spec, false)
    endCutLayers = isFull ? [] : buildTierCutFaceLayers(spec, true)

    return {
      spec,
      bodyGeo,
      ribbonGeo,
      capGeo,
      phiStart,
      phiEnd: normalizePhi(phiStart + phiLength),
      phiLength,
      castShadow: CAKE_SHADOW_DEFAULTS.castShadow,
      receiveShadow: CAKE_SHADOW_DEFAULTS.receiveShadow,
      startCutLayers,
      endCutLayers,
    }
  } catch (err) {
    if (bodyGeo) bodyGeo.dispose()
    if (ribbonGeo) ribbonGeo.dispose()
    if (capGeo) capGeo.dispose()
    startCutLayers.forEach((layer) => layer.geometry?.dispose())
    endCutLayers.forEach((layer) => layer.geometry?.dispose())
    throw err
  }
}

/**
 * Builds radial-sector tier meshes for every coalesced arc in `remainingArcs`.
 * Returns null safely (disposing partial buffers) if any geometry invariant fails.
 */
export function buildCakeSectors(remainingArcs, tierSpecs = TIER_SPECS) {
  const builtSectors = []
  let activeTiers = []
  try {
    const coalesced = coalesceCircularArcs(remainingArcs)
    for (let i = 0; i < coalesced.length; i++) {
      const arc = coalesced[i]
      activeTiers = []
      for (let j = 0; j < tierSpecs.length; j++) {
        activeTiers.push(buildSectorForTier(tierSpecs[j], arc.phiStart, arc.phiLength))
      }
      builtSectors.push({
        phiStart: arc.phiStart,
        phiLength: arc.phiLength,
        start: arc.start,
        end: arc.end,
        isFull: arc.isFull,
        tiers: activeTiers,
      })
      activeTiers = []
    }
    return builtSectors
  } catch {
    disposeCakeGeometry([builtSectors, activeTiers])
    return null
  }
}

/**
 * Builds the 3-tier mesh bundle for an individual cut slice wedge.
 * Returns null safely (disposing partial buffers) if any geometry invariant fails.
 */
export function buildSliceWedge(wedge, tierSpecs = TIER_SPECS) {
  if (!wedge || !Number.isFinite(wedge.start)) return null
  const width = Number.isFinite(wedge.width)
    ? wedge.width
    : Number.isFinite(wedge.end)
      ? normalizePhi(wedge.end - wedge.start)
      : 0

  if (width <= 1e-4) return null

  const tiers = []
  try {
    for (let i = 0; i < tierSpecs.length; i++) {
      tiers.push(buildSectorForTier(tierSpecs[i], wedge.start, width))
    }
    return {
      wedge: {
        start: normalizePhi(wedge.start),
        end: normalizePhi(wedge.start + width),
        width,
        mid: Number.isFinite(wedge.mid) ? normalizePhi(wedge.mid) : normalizePhi(wedge.start + width * 0.5),
      },
      phiStart: normalizePhi(wedge.start),
      phiLength: width,
      tiers,
    }
  } catch {
    disposeCakeGeometry(tiers)
    return null
  }
}

/**
 * M1 compatibility shim: builds the remaining cake and detached slice wedge
 * geometries for legacy `slicesCut`.
 */
export function buildCakeAssembly(slicesCut) {
  const cut = getCutAngles(slicesCut)
  const remainingTiers = []
  const sliceTiers = []

  try {
    for (let i = 0; i < TIER_SPECS.length; i++) {
      remainingTiers.push(
        buildSectorForTier(TIER_SPECS[i], cut.remainingStart, cut.remainingLength),
      )
    }

    if (cut.isCut) {
      const sliceLength = cut.sliceEnd - cut.sliceStart
      for (let i = 0; i < TIER_SPECS.length; i++) {
        sliceTiers.push(
          buildSectorForTier(TIER_SPECS[i], cut.sliceStart, sliceLength),
        )
      }
    }

    return {
      cut,
      remainingTiers,
      sliceTiers,
    }
  } catch {
    disposeCakeGeometry({ remainingTiers, sliceTiers })
    return {
      cut,
      remainingTiers: [],
      sliceTiers: [],
    }
  }
}

/**
 * Recursively disposes any BufferGeometry, layer, sector, sector bundle,
 * wedge, or assembly returned by cakeGeometry builders.
 */
export function disposeCakeGeometry(target, seen = new Set()) {
  if (!target) return

  if (typeof target.dispose === 'function') {
    if (!seen.has(target)) {
      seen.add(target)
      target.dispose()
    }
    return
  }

  if (Array.isArray(target)) {
    for (let i = 0; i < target.length; i++) {
      disposeCakeGeometry(target[i], seen)
    }
    return
  }

  if (typeof target === 'object') {
    if (target.geometry) disposeCakeGeometry(target.geometry, seen)
    if (target.bodyGeo) disposeCakeGeometry(target.bodyGeo, seen)
    if (target.ribbonGeo) disposeCakeGeometry(target.ribbonGeo, seen)
    if (target.capGeo) disposeCakeGeometry(target.capGeo, seen)
    if (target.startCutLayers) disposeCakeGeometry(target.startCutLayers, seen)
    if (target.endCutLayers) disposeCakeGeometry(target.endCutLayers, seen)
    if (target.tiers) disposeCakeGeometry(target.tiers, seen)
    if (target.remainingTiers) disposeCakeGeometry(target.remainingTiers, seen)
    if (target.sliceTiers) disposeCakeGeometry(target.sliceTiers, seen)
  }
}

export const disposeCakeMeshes = disposeCakeGeometry
export const disposeCakeAssembly = disposeCakeGeometry
