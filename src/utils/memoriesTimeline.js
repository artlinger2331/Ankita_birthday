import { MEMORIES } from '../data/memories.js'

/**
 * Curated genuine memory sequences preserving all real metadata and categories.
 */
export const LITTLE_MOMENTS_SEQUENCE = [
  'fell-for-you',
  'durga-puja-cute-funny',
  'at-nandan',
]

export const SOLO_SEQUENCE = MEMORIES.filter((m) => m.category === 'single').map((m) => m.id)

export const WORLD_SEQUENCE = [
  'my-favorite-picture',
  'first-unofficial-date',
  'first-movie-date',
  'movie-date',
  'stealing-you',
  'at-nandan',
  'fell-for-you',
].filter((id) => MEMORIES.some((m) => m.id === id))

/**
 * Authoritative master scroll stops across the pinned 0% -> 100% timeline.
 */
export const TIMELINE_STOPS = {
  arrival: 0.0,
  approach: 0.09,
  firstMemory: 0.21,
  littleMomentsB: 0.39,
  littleMomentsC: 0.505,
  herUniverse: 0.605,
  ourWorld: 0.80,
  heartFormation: 0.90,
  finale: 1.0,
}

export const CHAPTER_LABEL_STOPS = {
  'chapter-our-story': 0.0,
  'chapter-little-moments': 0.21,
  'chapter-her-universe': 0.605,
  'chapter-our-world': 0.80,
  'chapter-finale': 0.985,
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v))
}

function smoothstep(edge0, edge1, x) {
  const span = Math.max(0.0001, edge1 - edge0)
  const t = clamp01((x - edge0) / span)
  return t * t * (3 - 2 * t)
}

function easeOutCubic(t) {
  const u = 1 - clamp01(t)
  return 1 - u * u * u
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

/**
 * Magnetic orbital progression: softly lingers around centered integer focus
 * poses while retaining continuous nonzero velocity across every scroll tick.
 */
function easeInOutOrbit(continuous) {
  const k = Math.floor(continuous)
  const f = continuous - k
  return k + lerp(f, smoothstep(0.12, 0.88, f), 0.32)
}

function resolveGroupProgress(p, start, end, sequence) {
  if (!sequence || sequence.length === 0) {
    return { idx: 0, continuous: 0, id: null }
  }
  const u = clamp01((p - start) / Math.max(0.0001, end - start))
  const continuous = u * (sequence.length - 1)
  const idx = Math.min(sequence.length - 1, Math.round(continuous))
  return { idx, continuous, id: sequence[idx] ?? null }
}

function evaluateMonotone1D(knots, x) {
  const n = knots.length
  if (x <= knots[0][0]) return knots[0][1]
  if (x >= knots[n - 1][0]) return knots[n - 1][1]
  let i = 0
  while (i < n - 2 && x > knots[i + 1][0]) i += 1
  const x0 = knots[i][0]
  const y0 = knots[i][1]
  const x1 = knots[i + 1][0]
  const y1 = knots[i + 1][1]
  const h = Math.max(0.0001, x1 - x0)
  const t = clamp01((x - x0) / h)
  const slope = (idx) => {
    if (idx === 0) return (knots[1][1] - knots[0][1]) / Math.max(0.0001, knots[1][0] - knots[0][0])
    if (idx === n - 1) return (knots[idx][1] - knots[idx - 1][1]) / Math.max(0.0001, knots[idx][0] - knots[idx - 1][0])
    const dp = Math.max(0.0001, knots[idx][0] - knots[idx - 1][0])
    const dn = Math.max(0.0001, knots[idx + 1][0] - knots[idx][0])
    const sp = (knots[idx][1] - knots[idx - 1][1]) / dp
    const sn = (knots[idx + 1][1] - knots[idx][1]) / dn
    if (sp * sn <= 0) return 0
    return (sp * dn + sn * dp) / (dp + dn)
  }
  const t2 = t * t
  const t3 = t2 * t
  const m0 = slope(i)
  const m1 = slope(i + 1)
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * h * m0 +
    (-2 * t3 + 3 * t2) * y1 +
    (t3 - t2) * h * m1
  )
}

function resolveMomentsProgress(p) {
  const continuous = evaluateMonotone1D(
    [
      [0.21, 0],
      [0.30, 0.5],
      [0.39, 1.0],
      [0.505, 2.0],
    ],
    p,
  )
  const idx = Math.min(LITTLE_MOMENTS_SEQUENCE.length - 1, Math.round(continuous))
  return {
    idx,
    continuous,
    id: LITTLE_MOMENTS_SEQUENCE[idx] ?? null,
  }
}

/**
 * Crisp copy transition strictly near the exact halfway crossover (dist in [0.465, 0.498])
 * so both frosted box and story copy sit at ~1.0 opacity across >93% of every hold band.
 */
function resolveSubBeatCopyEnvelope(continuous, idx) {
  const dist = Math.abs(continuous - idx)
  const copyOpacity = 1 - smoothstep(0.465, 0.498, dist)
  const dir = continuous >= idx ? -1 : 1
  const copyOffsetY = (1 - copyOpacity) * dir * 5
  return { copyOpacity, copyOffsetY }
}

/**
 * C1 piecewise cubic Hermite spline across uneven progress knots so camera
 * position and look-at target glide smoothly without jumps or plateaus.
 */
function evaluatePoseSpline(keyframes, p) {
  const n = keyframes.length
  if (n === 0) {
    return { camX: 0, camY: 0.26, camZ: 11.6, tgtX: 0, tgtY: -0.04, tgtZ: -0.7, fov: 42 }
  }
  if (p <= keyframes[0].p) return { ...keyframes[0].pose }
  if (p >= keyframes[n - 1].p) return { ...keyframes[n - 1].pose }

  let i = 0
  while (i < n - 2 && p > keyframes[i + 1].p) {
    i += 1
  }

  const k0 = keyframes[i]
  const k1 = keyframes[i + 1]
  const h = Math.max(0.0001, k1.p - k0.p)
  const t = clamp01((p - k0.p) / h)
  const t2 = t * t
  const t3 = t2 * t

  const H00 = 2 * t3 - 3 * t2 + 1
  const H10 = t3 - 2 * t2 + t
  const H01 = -2 * t3 + 3 * t2
  const H11 = t3 - t2

  const computeSlope = (idx, key) => {
    const vCurr = keyframes[idx].pose[key]
    if (idx === 0) {
      const dtNext = Math.max(0.0001, keyframes[1].p - keyframes[0].p)
      return ((keyframes[1].pose[key] - vCurr) / dtNext) * 0.9
    }
    if (idx === n - 1) {
      const dtPrev = Math.max(0.0001, keyframes[idx].p - keyframes[idx - 1].p)
      return ((vCurr - keyframes[idx - 1].pose[key]) / dtPrev) * 0.2
    }
    const dtPrev = Math.max(0.0001, keyframes[idx].p - keyframes[idx - 1].p)
    const dtNext = Math.max(0.0001, keyframes[idx + 1].p - keyframes[idx].p)
    const sPrev = (vCurr - keyframes[idx - 1].pose[key]) / dtPrev
    const sNext = (keyframes[idx + 1].pose[key] - vCurr) / dtNext
    // Fritsch-Carlson monotonicity guard prevents spline overshoot and velocity surges across uneven knots
    if (sPrev * sNext <= 0) {
      return 0
    }
    const weighted = (sPrev * dtNext + sNext * dtPrev) / (dtPrev + dtNext)
    const cap = 2.2 * Math.min(Math.abs(sPrev), Math.abs(sNext))
    return Math.sign(weighted) * Math.min(Math.abs(weighted), cap)
  }

  const out = {}
  const keys = ['camX', 'camY', 'camZ', 'tgtX', 'tgtY', 'tgtZ', 'fov']
  for (const key of keys) {
    const m0 = computeSlope(i, key)
    const m1 = computeSlope(i + 1, key)
    out[key] =
      H00 * k0.pose[key] +
      H10 * h * m0 +
      H01 * k1.pose[key] +
      H11 * h * m1
  }
  return out
}

/**
 * Orthonormal view basis for aligning showcase carousels cleanly into open screen
 * space relative to the actively travelling 3D camera.
 */
function buildCameraBasis(pose) {
  let fx = pose.tgtX - pose.camX
  let fy = pose.tgtY - pose.camY
  let fz = pose.tgtZ - pose.camZ
  const fLen = Math.hypot(fx, fy, fz) || 1
  fx /= fLen
  fy /= fLen
  fz /= fLen

  // world up = (0, 1, 0) -> right = normalize(F x Up) = (-fz, 0, fx)
  let rx = -fz
  let ry = 0
  let rz = fx
  const rLen = Math.hypot(rx, ry, rz) || 1
  rx /= rLen
  rz /= rLen

  // up = R x F
  const ux = ry * fz - rz * fy
  const uy = rz * fx - rx * fz
  const uz = rx * fy - ry * fx

  return {
    fx,
    fy,
    fz,
    rx,
    ry,
    rz,
    ux,
    uy,
    uz,
  }
}

/**
 * Single authoritative source of normalized scroll state [0..1] synchronized with GSAP ScrollTrigger.
 */
export function getChapterTimelineState(progress) {
  const p = clamp01(progress)

  const arrivalWeight = 1 - smoothstep(0.01, 0.11, p)
  const heroOpacity = 1 - smoothstep(0.015, 0.105, p)
  const heroOffsetY = lerp(0, -32, easeOutCubic(clamp01(p / 0.11)))
  const cueOpacity = 1 - smoothstep(0.0, 0.05, p)

  const approachWeight = smoothstep(0.01, 0.11, p) * (1 - smoothstep(0.145, 0.205, p))
  const momentsWeight = smoothstep(0.085, 0.175, p) * (1 - smoothstep(0.508, 0.552, p))
  const soloWeight = smoothstep(0.495, 0.548, p) * (1 - smoothstep(0.684, 0.722, p))
  const worldWeight = smoothstep(0.692, 0.742, p) * (1 - smoothstep(0.848, 0.895, p))

  const narrativeBackdropWeight = smoothstep(0.095, 0.175, p) * (1 - smoothstep(0.848, 0.925, p))

  const heartFormationWeight = smoothstep(0.848, 0.945, p)
  const finaleWeight = smoothstep(0.9, 0.962, p)
  const finaleFooterOpacity = smoothstep(0.928, 0.976, p)
  const finaleFooterY = lerp(16, 0, finaleFooterOpacity)

  const focusCalm = Math.max(
    momentsWeight * 0.92,
    soloWeight * 0.85,
    worldWeight * 0.85,
  )

  const momentsPick = resolveMomentsProgress(p)
  const soloPick = resolveGroupProgress(p, 0.55, 0.692, SOLO_SEQUENCE)
  const worldPick = resolveGroupProgress(p, 0.735, 0.865, WORLD_SEQUENCE)

  let phaseKey = 'arrival'
  let activeChapterId = 'chapter-our-story'
  let spotlightId = null
  let panelSlot = {
    visible: false,
    memoryId: null,
    kicker: '',
    heading: '',
    lead: '',
    align: 'right',
    opacity: 0,
    yOffset: 12,
    copyOpacity: 1,
    copyOffsetY: 0,
    group: null,
    stepIdx: 0,
    stepTotal: 0,
    ctaLabel: 'Inspect Memory ✦',
  }

  if (p < 0.08) {
    phaseKey = 'arrival'
    activeChapterId = 'chapter-our-story'
  } else if (p < 0.15) {
    phaseKey = 'approach'
    activeChapterId = 'chapter-our-story'
    spotlightId = LITTLE_MOMENTS_SEQUENCE[0]
  } else if (p < 0.532) {
    phaseKey = momentsPick.idx === 0 ? 'first-memory' : 'little-moments'
    activeChapterId = 'chapter-little-moments'
    spotlightId = momentsPick.id

    const fadeIn = smoothstep(0.15, 0.162, p)
    const fadeOut = 1 - smoothstep(0.52, 0.532, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(8, 0, fadeIn) : lerp(0, -6, 1 - fadeOut)
    const { copyOpacity, copyOffsetY } = resolveSubBeatCopyEnvelope(momentsPick.continuous, momentsPick.idx)
    const isFirst = momentsPick.idx === 0
    panelSlot = {
      visible: opacity > 0.005,
      memoryId: momentsPick.id,
      kicker: isFirst ? 'CHAPTER 01 · FIRST MEMORY' : 'CHAPTER 02 · LITTLE MOMENTS',
      heading: isFirst ? 'The moment everything shifted.' : 'The moments I keep.',
      lead: '',
      align: 'right',
      opacity,
      yOffset,
      copyOpacity,
      copyOffsetY,
      group: 'moments',
      stepIdx: momentsPick.idx,
      stepTotal: LITTLE_MOMENTS_SEQUENCE.length,
      ctaLabel: 'View in Constellation ✦',
    }
  } else if (p < 0.715) {
    phaseKey = 'her-universe'
    activeChapterId = 'chapter-her-universe'
    spotlightId = soloPick.id

    const fadeIn = smoothstep(0.532, 0.543, p)
    const fadeOut = 1 - smoothstep(0.703, 0.715, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(8, 0, fadeIn) : lerp(0, -6, 1 - fadeOut)
    const { copyOpacity, copyOffsetY } = resolveSubBeatCopyEnvelope(soloPick.continuous, soloPick.idx)
    if (SOLO_SEQUENCE.length > 0) {
      panelSlot = {
        visible: opacity > 0.005,
        memoryId: soloPick.id,
        kicker: 'YOUR OWN LITTLE UNIVERSE',
        heading: 'Your own little universe.',
        lead: 'A few of the little things that make you so wonderfully you.',
        align: 'right',
        opacity,
        yOffset,
        copyOpacity,
        copyOffsetY,
        group: 'solo',
        stepIdx: soloPick.idx,
        stepTotal: SOLO_SEQUENCE.length,
        ctaLabel: 'Inspect Memory ✦',
      }
    }
  } else if (p < 0.872) {
    phaseKey = 'our-world'
    activeChapterId = 'chapter-our-world'
    spotlightId = worldPick.id

    const fadeIn = smoothstep(0.715, 0.726, p)
    const fadeOut = 1 - smoothstep(0.86, 0.872, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(8, 0, fadeIn) : lerp(0, -6, 1 - fadeOut)
    const { copyOpacity, copyOffsetY } = resolveSubBeatCopyEnvelope(worldPick.continuous, worldPick.idx)
    if (WORLD_SEQUENCE.length > 0) {
      panelSlot = {
        visible: opacity > 0.005,
        memoryId: worldPick.id,
        kicker: 'OUR OWN LITTLE WORLD',
        heading: 'Our own little world.',
        lead: 'Out of all the places in this universe, these moments are my favourites.',
        align: 'left',
        opacity,
        yOffset,
        copyOpacity,
        copyOffsetY,
        group: 'world',
        stepIdx: worldPick.idx,
        stepTotal: WORLD_SEQUENCE.length,
        ctaLabel: 'Inspect Memory ✦',
      }
    }
  } else if (p < 0.942) {
    phaseKey = 'heart-formation'
    activeChapterId = 'chapter-finale'
  } else {
    phaseKey = 'finale'
    activeChapterId = 'chapter-finale'
  }

  return {
    progress: p,
    phaseKey,
    activeChapterId,
    spotlightId,
    momentsIdx: momentsPick.idx,
    momentsContinuous: momentsPick.continuous,
    soloIdx: soloPick.idx,
    soloContinuous: soloPick.continuous,
    worldIdx: worldPick.idx,
    worldContinuous: worldPick.continuous,
    heroOpacity,
    heroOffsetY,
    cueOpacity,
    arrivalWeight,
    approachWeight,
    momentsWeight,
    soloWeight,
    worldWeight,
    narrativeBackdropWeight,
    heartFormationWeight,
    finaleWeight,
    finaleFooterOpacity,
    finaleFooterY,
    focusCalm,
    panelSlot,
  }
}

function projectStageOrbitPoint(cameraPose, basis, baseDepth, lateralCenter, offsetForward, offsetRight, offsetUp) {
  const depth = baseDepth - offsetForward
  return {
    x:
      cameraPose.camX +
      basis.fx * depth +
      basis.rx * (lateralCenter + offsetRight) +
      basis.ux * offsetUp,
    y:
      cameraPose.camY +
      basis.fy * depth +
      basis.ry * (lateralCenter + offsetRight) +
      basis.uy * offsetUp,
    z:
      cameraPose.camZ +
      basis.fz * depth +
      basis.rz * (lateralCenter + offsetRight) +
      basis.uz * offsetUp,
  }
}

/**
 * 3-card depth arc for "Little Moments" placed cleanly inside the open viewport half
 * in camera coordinates so strong 3D camera sweeps move the entire background world behind it.
 */
export function getMomentsArcPose(momentIdx, continuousIdx, cameraPose, basis, layout, isMobile = false) {
  const activePos = easeInOutOrbit(continuousIdx)
  const diff = momentIdx - activePos
  const angle = diff * Math.PI * 0.56
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const frontFactor = clamp01((c + 0.34) / 1.34)

  if (isMobile) {
    const pt = projectStageOrbitPoint(
      cameraPose,
      basis,
      5.15,
      0,
      c * 1.1 - 0.5,
      s * 1.1,
      lerp(0.95, 0.56, frontFactor) + layout.offsetY * 0.12,
    )
    return {
      ...pt,
      scaleMult: lerp(0.7, 0.9, Math.pow(frontFactor, 1.15)),
      focusFactor: clamp01((c - 0.68) / 0.32),
    }
  }

  const pt = projectStageOrbitPoint(
    cameraPose,
    basis,
    5.45,
    -1.92,
    c * 1.15 - 0.35,
    c * 0.85,
    s * 0.88 + 0.04,
  )
  return {
    ...pt,
    scaleMult: lerp(0.74, 0.96, Math.pow(frontFactor, 1.15)),
    focusFactor: clamp01((c - 0.72) / 0.28),
  }
}

/**
 * Elliptical 3D orbit for Personal Portraits ("Her Universe") coordinated with camera travel.
 */
export function getSoloArcPose(soloIndex, total, continuousIdx, cameraPose, basis, layout, isMobile = false) {
  if (total <= 0) return { x: 0, y: 0, z: 0, scaleMult: 1, focusFactor: 0 }
  const activePos = easeInOutOrbit(continuousIdx)
  let diff = soloIndex - activePos
  while (diff > total / 2) diff -= total
  while (diff < -total / 2) diff += total

  const angle = (diff / total) * Math.PI * 2
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const frontFactor = clamp01((c + 0.2) / 1.2)

  if (isMobile) {
    const pt = projectStageOrbitPoint(
      cameraPose,
      basis,
      5.2,
      0,
      c * 1.15 - 0.45,
      s * 1.12,
      lerp(0.98, 0.56, frontFactor) + layout.offsetY * 0.12,
    )
    return {
      ...pt,
      scaleMult: lerp(0.68, 0.88, Math.pow(frontFactor, 1.15)),
      focusFactor: clamp01((c - 0.65) / 0.35),
    }
  }

  const pt = projectStageOrbitPoint(
    cameraPose,
    basis,
    5.55,
    -2.0,
    c * 1.22 - 0.28,
    c * 0.88,
    s * 1.02 + 0.04,
  )
  return {
    ...pt,
    scaleMult: lerp(0.74, 0.96, Math.pow(frontFactor, 1.15)),
    focusFactor: clamp01((c - 0.72) / 0.28),
  }
}

/**
 * Elliptical 3D depth conveyor for Couple Memories ("Our World") on the right showcase.
 */
export function getWorldArcPose(worldIndex, total, continuousIdx, cameraPose, basis, layout, isMobile = false) {
  if (total <= 0) return { x: 0, y: 0, z: 0, scaleMult: 1, focusFactor: 0 }
  const activePos = easeInOutOrbit(continuousIdx)
  let diff = worldIndex - activePos
  while (diff > total / 2) diff -= total
  while (diff < -total / 2) diff += total

  const angle = (diff / total) * Math.PI * 2
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const frontFactor = clamp01((c + 0.3) / 1.3)

  if (isMobile) {
    const pt = projectStageOrbitPoint(
      cameraPose,
      basis,
      5.25,
      0,
      c * 1.2 - 0.45,
      s * 1.16,
      lerp(1.0, 0.56, frontFactor) + layout.offsetY * 0.12,
    )
    return {
      ...pt,
      scaleMult: lerp(0.66, 0.88, Math.pow(frontFactor, 1.18)),
      focusFactor: clamp01((c - 0.75) / 0.25),
    }
  }

  const pt = projectStageOrbitPoint(
    cameraPose,
    basis,
    5.8,
    2.55,
    c * 1.35 - 0.35,
    -c * 1.28,
    s * 1.16 + 0.04,
  )
  return {
    ...pt,
    scaleMult: lerp(0.7, 0.96, Math.pow(frontFactor, 1.18)),
    focusFactor: clamp01((c - 0.78) / 0.22),
  }
}

/**
 * Subtle finale framing offset for the central purple planet so it sits naturally in 3D space
 * during travel without cancelling real camera parallax sweeps.
 */
export function getPlanetScrollOffset(progress, isMobile = false) {
  const p = clamp01(progress)
  const amp = isMobile ? 0.48 : 1.0
  const travelDepth = Math.sin(p * Math.PI) * 0.85
  const finaleSettle = smoothstep(0.84, 0.96, p)
  const offsetX = lerp(0, 0.24 * amp, finaleSettle)
  const finaleLift = finaleSettle * 0.24 + travelDepth * 0.08
  return { offsetX, finaleLift, travelDepth }
}

/**
 * Genuine 3D spatial camera journey across the constellation:
 * Opening wide view -> Left-wing sweep (First Memory) -> Deep cross-heart sweep
 * (Cute & Funny / At Nandan) -> Left portrait arc (Her Universe) -> High heart
 * bridge -> Right constellation sweep (Our World) -> Pullback & serene settle (Finale).
 */
export function computeScrollCameraPose(progress, layout, isMobile = false) {
  const p = clamp01(progress)
  const baseZ = layout.cameraDistance

  const keyframes = isMobile
    ? [
        { p: 0.0, pose: { camX: 0, camY: 0.24, camZ: baseZ, tgtX: 0, tgtY: -0.04, tgtZ: -0.7, fov: 42.0 } },
        { p: 0.105, pose: { camX: 0.48, camY: 0.14, camZ: baseZ - 3.3, tgtX: 0.12, tgtY: -0.02, tgtZ: -0.95, fov: 41.4 } },
        { p: 0.21, pose: { camX: 0.92, camY: 0.02, camZ: 7.65, tgtX: 0.24, tgtY: -0.04, tgtZ: -1.25, fov: 40.8 } },
        { p: 0.39, pose: { camX: -0.18, camY: 0.28, camZ: 6.55, tgtX: -0.05, tgtY: 0.02, tgtZ: -1.48, fov: 40.4 } },
        { p: 0.505, pose: { camX: -0.45, camY: 0.2, camZ: 6.75, tgtX: -0.08, tgtY: 0.0, tgtZ: -1.45, fov: 40.6 } },
        { p: 0.605, pose: { camX: -0.28, camY: -0.08, camZ: 7.2, tgtX: 0.02, tgtY: 0.0, tgtZ: -1.32, fov: 41.0 } },
        { p: 0.705, pose: { camX: 0.36, camY: 0.2, camZ: 7.35, tgtX: 0.24, tgtY: 0.0, tgtZ: -1.32, fov: 41.1 } },
        { p: 0.80, pose: { camX: 1.18, camY: 0.26, camZ: 6.95, tgtX: 0.62, tgtY: 0.0, tgtZ: -1.25, fov: 40.8 } },
        { p: 0.90, pose: { camX: 0.42, camY: 0.24, camZ: baseZ - 2.6, tgtX: 0.12, tgtY: -0.12, tgtZ: -1.1, fov: 41.9 } },
        { p: 1.0, pose: { camX: 0, camY: 0.1, camZ: baseZ + 0.68, tgtX: 0, tgtY: -0.22, tgtZ: -1.55, fov: 42.6 } },
      ]
    : [
        { p: 0.0, pose: { camX: 0, camY: 0.24, camZ: baseZ, tgtX: 0, tgtY: -0.04, tgtZ: -0.7, fov: 42.0 } },
        { p: 0.105, pose: { camX: 0.68, camY: 0.14, camZ: baseZ - 2.55, tgtX: 0.16, tgtY: -0.02, tgtZ: -0.95, fov: 41.3 } },
        { p: 0.21, pose: { camX: 1.35, camY: 0.04, camZ: 6.45, tgtX: 0.35, tgtY: -0.02, tgtZ: -1.28, fov: 40.6 } },
        { p: 0.39, pose: { camX: -0.25, camY: 0.34, camZ: 5.55, tgtX: -0.08, tgtY: 0.04, tgtZ: -1.48, fov: 40.2 } },
        { p: 0.505, pose: { camX: -0.68, camY: 0.24, camZ: 5.75, tgtX: -0.12, tgtY: 0.02, tgtZ: -1.45, fov: 40.5 } },
        { p: 0.605, pose: { camX: -0.42, camY: -0.06, camZ: 6.18, tgtX: 0.04, tgtY: 0.02, tgtZ: -1.36, fov: 40.9 } },
        { p: 0.705, pose: { camX: 0.58, camY: 0.24, camZ: 6.15, tgtX: 0.42, tgtY: 0.04, tgtZ: -1.35, fov: 41.0 } },
        { p: 0.80, pose: { camX: 1.82, camY: 0.32, camZ: 5.75, tgtX: 0.95, tgtY: 0.02, tgtZ: -1.35, fov: 40.7 } },
        { p: 0.90, pose: { camX: 0.62, camY: 0.28, camZ: baseZ - 2.15, tgtX: 0.18, tgtY: -0.06, tgtZ: -1.25, fov: 41.8 } },
        { p: 1.0, pose: { camX: 0, camY: 0.14, camZ: baseZ + 0.9, tgtX: 0, tgtY: -0.14, tgtZ: -1.55, fov: 42.6 } },
      ]

  return evaluatePoseSpline(keyframes, p)
}

/**
 * Computes each card's continuous 3D position, gentle scale gradient, and focus weight.
 */
export function computeCardScrollPose({
  memory,
  index,
  basePosition,
  finalePosition,
  timeline,
  cameraPose,
  layout,
  isMobile,
  isSelected,
}) {
  const tierScale = memory.tierScale ?? 1.0
  const p = timeline.progress
  const effectiveLayout = layout || {
    spreadX: 1.0,
    spreadY: 0.88,
    spreadZ: 1.0,
    offsetY: -0.18,
    cardScale: 0.92,
    cameraDistance: 11.6,
  }
  const activeCameraPose = cameraPose || computeScrollCameraPose(p, effectiveLayout, isMobile)
  const basis = buildCameraBasis(activeCameraPose)

  // Depth parallax factor: nearer cards drift slightly more across foreground as camera approaches
  const depthFactor = clamp01((basePosition[2] + 2.1) / 3.2)
  const lateralAmp = lerp(0.32, 1.05, depthFactor)
  const initialSurge = easeOutCubic(clamp01(p / 0.16)) * (1 - timeline.heartFormationWeight)
  const parallaxDriftZ = lerp(0.16, 0.65, depthFactor) * initialSurge
  const parallaxDriftX = Math.sin(index * 1.47 + 0.5) * 0.28 * lateralAmp * initialSurge
  const parallaxDriftY = Math.cos(index * 1.13 + 0.2) * 0.2 * lateralAmp * initialSurge

  const momentIdx = LITTLE_MOMENTS_SEQUENCE.indexOf(memory.id)
  const soloIdx = SOLO_SEQUENCE.indexOf(memory.id)
  const worldIdx = WORLD_SEQUENCE.indexOf(memory.id)

  const momentsPose =
    momentIdx >= 0 && timeline.momentsWeight > 0.001
      ? getMomentsArcPose(momentIdx, timeline.momentsContinuous, activeCameraPose, basis, effectiveLayout, isMobile)
      : null
  const soloPose =
    soloIdx >= 0 && timeline.soloWeight > 0.001
      ? getSoloArcPose(soloIdx, SOLO_SEQUENCE.length, timeline.soloContinuous, activeCameraPose, basis, effectiveLayout, isMobile)
      : null
  const worldPose =
    worldIdx >= 0 && timeline.worldWeight > 0.001
      ? getWorldArcPose(worldIdx, WORLD_SEQUENCE.length, timeline.worldContinuous, activeCameraPose, basis, effectiveLayout, isMobile)
      : null

  const momentsBlend = momentsPose ? timeline.momentsWeight : 0
  const soloBlend = soloPose ? timeline.soloWeight : 0
  const worldBlend = worldPose ? timeline.worldWeight : 0
  const heartBlend = finalePosition ? timeline.heartFormationWeight : 0

  let x = basePosition[0] + parallaxDriftX
  let y = basePosition[1] + parallaxDriftY
  let z = basePosition[2] + parallaxDriftZ

  const baseWeight = Math.max(
    0.001,
    1 - Math.min(1, Math.max(momentsBlend, soloBlend, worldBlend, heartBlend)),
  )
  const totalGroupW = baseWeight + momentsBlend + soloBlend + worldBlend + heartBlend

  x =
    (x * baseWeight +
      (momentsPose ? momentsPose.x : x) * momentsBlend +
      (soloPose ? soloPose.x : x) * soloBlend +
      (worldPose ? worldPose.x : x) * worldBlend +
      (finalePosition ? finalePosition[0] : x) * heartBlend) /
    totalGroupW
  y =
    (y * baseWeight +
      (momentsPose ? momentsPose.y : y) * momentsBlend +
      (soloPose ? soloPose.y : y) * soloBlend +
      (worldPose ? worldPose.y : y) * worldBlend +
      (finalePosition ? finalePosition[1] : y) * heartBlend) /
    totalGroupW
  z =
    (z * baseWeight +
      (momentsPose ? momentsPose.z : z) * momentsBlend +
      (soloPose ? soloPose.z : z) * soloBlend +
      (worldPose ? worldPose.z : z) * worldBlend +
      (finalePosition ? finalePosition[2] : z) * heartBlend) /
    totalGroupW

  // Curve right-wing cards behind depth plane when entering left-stage chapters so they never cross the right Story Panel
  if (momentsBlend > 0.01 && momentsBlend < 0.99 && basePosition[0] > 0.25) {
    z -= Math.sin(momentsBlend * Math.PI) * 2.0
  }
  if (soloBlend > 0.01 && soloBlend < 0.99 && basePosition[0] > 0.25) {
    z -= Math.sin(soloBlend * Math.PI) * 2.2
  }
  if (timeline.worldWeight > 0.05 && worldIdx < 0) {
    z -= timeline.worldWeight * 2.6
    if (!isMobile && x < 0.35) {
      x -= timeline.worldWeight * 2.1
    }
  }

  const activeGroupBlend = Math.max(momentsBlend, soloBlend, worldBlend)

  // Calmly recess supporting background cards throughout narrative chapters
  let recede = 0
  if (!isSelected && activeGroupBlend < 0.85) {
    const bgWeight = timeline.narrativeBackdropWeight * (1 - activeGroupBlend)
    if (bgWeight > 0.01) {
      recede = bgWeight * (2.65 + (1 - depthFactor) * 0.85)
      const rightPanelBias = Math.max(timeline.momentsWeight, timeline.soloWeight)
      const leftPanelBias = timeline.worldWeight
      const sideSign = basePosition[0] >= 0 ? 1 : -1

      x += sideSign * bgWeight * 1.95 * (1 - heartBlend)
      if (!isMobile && rightPanelBias > 0.05 && x > activeCameraPose.tgtX - 0.5) {
        x += rightPanelBias * bgWeight * 2.1 * (1 - heartBlend)
      }
      if (!isMobile && leftPanelBias > 0.05 && x < activeCameraPose.tgtX + 0.5) {
        x -= leftPanelBias * bgWeight * 2.1 * (1 - heartBlend)
      }
    }
  }

  z -= recede

  const momentsScaleTarget = momentsPose ? momentsPose.scaleMult : tierScale * 0.74
  const soloScaleTarget = soloPose ? soloPose.scaleMult : tierScale * 0.74
  const worldScaleTarget = worldPose ? worldPose.scaleMult : tierScale * 0.74

  let activeTargetScale = tierScale * 0.78
  const totalBlend = momentsBlend + soloBlend + worldBlend + heartBlend
  if (totalBlend > 0.02) {
    const denom = Math.max(0.02, momentsBlend + soloBlend + worldBlend + heartBlend)
    activeTargetScale =
      (momentsScaleTarget * momentsBlend +
        soloScaleTarget * soloBlend +
        worldScaleTarget * worldBlend +
        0.88 * heartBlend) /
      denom
  }
  const chapterBaseScale = lerp(tierScale, activeTargetScale, clamp01(totalBlend))

  const featBlend = momentsPose ? momentsPose.focusFactor * timeline.momentsWeight : 0
  const mobileFeatScale = isMobile ? -0.05 : 0.03
  const focusScaleMult = 1 + featBlend * mobileFeatScale - Math.min(0.24, recede * 0.07)

  const isShowcaseFocused =
    featBlend > 0.45 ||
    Boolean(soloPose && soloPose.focusFactor > 0.45 && timeline.soloWeight > 0.35) ||
    Boolean(worldPose && worldPose.focusFactor > 0.45 && timeline.worldWeight > 0.35)

  return {
    x,
    y,
    z,
    featBlend,
    recede,
    chapterBaseScale,
    focusScaleMult,
    soloBlend,
    worldBlend,
    heartBlend,
    isShowcaseFocused,
  }
}
