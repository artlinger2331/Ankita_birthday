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
 * Key checkpoints (0%, 20%, 40%, 60%, 80%, 100%) each land squarely inside
 * a distinct composed beat rather than mid-fade boundaries.
 */
export const TIMELINE_STOPS = {
  arrival: 0.0,
  approach: 0.09,
  firstMemory: 0.21,
  littleMomentsB: 0.38,
  littleMomentsC: 0.495,
  herUniverse: 0.615,
  ourWorld: 0.775,
  heartFormation: 0.90,
  finale: 1.0,
}

export const CHAPTER_LABEL_STOPS = {
  'chapter-our-story': 0.0,
  'chapter-little-moments': 0.21,
  'chapter-her-universe': 0.615,
  'chapter-our-world': 0.775,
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

function resolveGroupProgress(p, start, end, sequence) {
  if (!sequence || sequence.length === 0) {
    return { idx: 0, continuous: 0, id: null }
  }
  const u = clamp01((p - start) / Math.max(0.0001, end - start))
  const continuous = u * (sequence.length - 1)
  const idx = Math.min(sequence.length - 1, Math.floor(u * sequence.length))
  return { idx, continuous, id: sequence[idx] ?? null }
}

/**
 * Single authoritative source of normalized scroll state [0..1] synchronized with GSAP ScrollTrigger:
 * drives active chapter pill, phase label, camera waypoints, 3D card positions,
 * single story panel slot, and background parallax simultaneously.
 */
export function getChapterTimelineState(progress) {
  const p = clamp01(progress)

  // Arrival header & Scroll Cue: clear at 0%, swiftly lifting out as camera surges forward
  const arrivalWeight = 1 - smoothstep(0.01, 0.11, p)
  const heroOpacity = 1 - smoothstep(0.015, 0.105, p)
  const heroOffsetY = lerp(0, -32, easeOutCubic(clamp01(p / 0.11)))
  const cueOpacity = 1 - smoothstep(0.0, 0.05, p)

  // Overlapping continuous 3D chapter & focus weights (0..1)
  const approachWeight = smoothstep(0.01, 0.11, p) * (1 - smoothstep(0.14, 0.21, p))

  const feat0Weight = smoothstep(0.10, 0.185, p) * (1 - smoothstep(0.275, 0.305, p))
  const feat1Weight = smoothstep(0.305, 0.345, p) * (1 - smoothstep(0.415, 0.445, p))
  const feat2Weight = smoothstep(0.445, 0.48, p) * (1 - smoothstep(0.515, 0.545, p))

  const soloWeight = smoothstep(0.535, 0.57, p) * (1 - smoothstep(0.672, 0.70, p))
  const worldWeight = smoothstep(0.688, 0.722, p) * (1 - smoothstep(0.832, 0.865, p))
  const momentsWeight = Math.max(feat0Weight, feat1Weight, feat2Weight)

  // Heart formation pullback (85.5% -> 95%) and settled Finale composition (94% -> 100%)
  const heartFormationWeight = smoothstep(0.848, 0.942, p)
  const finaleWeight = smoothstep(0.90, 0.962, p)
  const finaleFooterOpacity = smoothstep(0.928, 0.976, p)
  const finaleFooterY = lerp(16, 0, finaleFooterOpacity)

  const focusCalm = Math.max(
    feat0Weight,
    feat1Weight,
    feat2Weight,
    soloWeight * 0.78,
    worldWeight * 0.78,
  )

  const soloPick = resolveGroupProgress(p, 0.555, 0.682, SOLO_SEQUENCE)
  const worldPick = resolveGroupProgress(p, 0.708, 0.842, WORLD_SEQUENCE)

  // Unified classification & panel state — guaranteed identical thresholds across pill, phase, and panel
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
    group: null,
    stepIdx: 0,
    stepTotal: 0,
    ctaLabel: 'View in Constellation ✦',
  }

  if (p < 0.08) {
    phaseKey = 'arrival'
    activeChapterId = 'chapter-our-story'
  } else if (p < 0.145) {
    phaseKey = 'approach'
    activeChapterId = 'chapter-our-story'
    spotlightId = LITTLE_MOMENTS_SEQUENCE[0]
  } else if (p < 0.305) {
    phaseKey = 'first-memory'
    activeChapterId = 'chapter-little-moments'
    spotlightId = LITTLE_MOMENTS_SEQUENCE[0]

    const fadeIn = smoothstep(0.145, 0.175, p)
    const fadeOut = 1 - smoothstep(0.28, 0.305, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(12, 0, fadeIn) : lerp(0, -10, 1 - fadeOut)
    panelSlot = {
      visible: opacity > 0.005,
      memoryId: LITTLE_MOMENTS_SEQUENCE[0],
      kicker: 'CHAPTER 01 · FIRST MEMORY',
      heading: 'The moment everything shifted.',
      lead: '',
      align: 'right',
      opacity,
      yOffset,
      group: 'moments',
      stepIdx: 0,
      stepTotal: LITTLE_MOMENTS_SEQUENCE.length,
      ctaLabel: 'View in Constellation ✦',
    }
  } else if (p < 0.445) {
    phaseKey = 'little-moments'
    activeChapterId = 'chapter-little-moments'
    spotlightId = LITTLE_MOMENTS_SEQUENCE[1]

    const fadeIn = smoothstep(0.305, 0.335, p)
    const fadeOut = 1 - smoothstep(0.42, 0.445, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(12, 0, fadeIn) : lerp(0, -10, 1 - fadeOut)
    panelSlot = {
      visible: opacity > 0.005,
      memoryId: LITTLE_MOMENTS_SEQUENCE[1],
      kicker: 'CHAPTER 02 · LITTLE MOMENTS',
      heading: 'The moments I keep.',
      lead: '',
      align: 'right',
      opacity,
      yOffset,
      group: 'moments',
      stepIdx: 1,
      stepTotal: LITTLE_MOMENTS_SEQUENCE.length,
      ctaLabel: 'View in Constellation ✦',
    }
  } else if (p < 0.545) {
    phaseKey = 'little-moments'
    activeChapterId = 'chapter-little-moments'
    spotlightId = LITTLE_MOMENTS_SEQUENCE[2]

    const fadeIn = smoothstep(0.445, 0.475, p)
    const fadeOut = 1 - smoothstep(0.52, 0.545, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(12, 0, fadeIn) : lerp(0, -10, 1 - fadeOut)
    panelSlot = {
      visible: opacity > 0.005,
      memoryId: LITTLE_MOMENTS_SEQUENCE[2],
      kicker: 'CHAPTER 02 · LITTLE MOMENTS',
      heading: 'The moments I keep.',
      lead: '',
      align: 'right',
      opacity,
      yOffset,
      group: 'moments',
      stepIdx: 2,
      stepTotal: LITTLE_MOMENTS_SEQUENCE.length,
      ctaLabel: 'View in Constellation ✦',
    }
  } else if (p < 0.695) {
    phaseKey = 'her-universe'
    activeChapterId = 'chapter-her-universe'
    spotlightId = soloPick.id

    const fadeIn = smoothstep(0.545, 0.57, p)
    const fadeOut = 1 - smoothstep(0.672, 0.695, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(12, 0, fadeIn) : lerp(0, -10, 1 - fadeOut)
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
        group: 'solo',
        stepIdx: soloPick.idx,
        stepTotal: SOLO_SEQUENCE.length,
        ctaLabel: 'Inspect Memory ✦',
      }
    }
  } else if (p < 0.855) {
    phaseKey = 'our-world'
    activeChapterId = 'chapter-our-world'
    spotlightId = worldPick.id

    const fadeIn = smoothstep(0.695, 0.72, p)
    const fadeOut = 1 - smoothstep(0.832, 0.855, p)
    const opacity = clamp01(fadeIn * fadeOut)
    const yOffset = fadeIn < 1 ? lerp(12, 0, fadeIn) : lerp(0, -10, 1 - fadeOut)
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
    soloIdx: soloPick.idx,
    soloContinuous: soloPick.continuous,
    worldIdx: worldPick.idx,
    worldContinuous: worldPick.continuous,
    heroOpacity,
    heroOffsetY,
    cueOpacity,
    arrivalWeight,
    approachWeight,
    feat0Weight,
    feat1Weight,
    feat2Weight,
    momentsWeight,
    soloWeight,
    worldWeight,
    heartFormationWeight,
    finaleWeight,
    finaleFooterOpacity,
    finaleFooterY,
    focusCalm,
    panelSlot,
  }
}

function easeInOutPlateau(continuous) {
  const k = Math.floor(continuous)
  const f = continuous - k
  // Hold calmly near integer beat through middle band while orbiting smoothly between beats
  return k + smoothstep(0.14, 0.86, f)
}

/**
 * Continuous elliptical 3D orbit for Personal Portraits ("Her Universe"):
 * zero integer jumps — as progress scrubs forward/backward, all 4 portraits
 * glide continuously around the showcase ellipse with guaranteed separation.
 */
export function getSoloArcPose(soloIndex, total, continuousIdx, layout, isMobile = false) {
  if (total <= 0) return { x: 0, y: 0, z: 0, scaleMult: 1, focusFactor: 0 }
  const activePos = easeInOutPlateau(continuousIdx)
  let diff = soloIndex - activePos
  while (diff > total / 2) diff -= total
  while (diff < -total / 2) diff += total

  const angle = (diff / total) * Math.PI * 2
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const frontFactor = clamp01((c + 0.15) / 1.15)

  if (isMobile) {
    return {
      x: s * 1.18,
      y: lerp(1.02, 0.6, frontFactor) + layout.offsetY * 0.12,
      z: -0.25 + c * 1.65,
      scaleMult: lerp(0.52, 0.84, Math.pow(frontFactor, 1.35)),
      focusFactor: clamp01((c - 0.65) / 0.35),
    }
  }

  // Desktop left showcase orbit (entirely clear of right Story Panel)
  const cx = -2.35
  const cy = 0.04 + layout.offsetY * 0.18
  const cz = 0.05
  return {
    x: cx + c * 0.82,
    y: cy + s * 1.04,
    z: cz + c * 1.46,
    scaleMult: lerp(0.68, 1.04, Math.pow(frontFactor, 1.25)),
    focusFactor: clamp01((c - 0.72) / 0.28),
  }
}

/**
 * Continuous elliptical 3D depth conveyor for Couple Memories ("Our World"):
 * ordered strictly by WORLD_SEQUENCE so active cards glide cleanly in front on
 * the right showcase without overlapping faces or spilling behind the left panel.
 */
export function getWorldArcPose(worldIndex, total, continuousIdx, layout, isMobile = false) {
  if (total <= 0) return { x: 0, y: 0, z: 0, scaleMult: 1, focusFactor: 0 }
  const activePos = easeInOutPlateau(continuousIdx)
  let diff = worldIndex - activePos
  while (diff > total / 2) diff -= total
  while (diff < -total / 2) diff += total

  const angle = (diff / total) * Math.PI * 2
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const frontFactor = clamp01((c + 0.3) / 1.3)

  if (isMobile) {
    return {
      x: s * 1.24,
      y: lerp(1.06, 0.6, frontFactor) + layout.offsetY * 0.12,
      z: -0.45 + c * 1.85,
      scaleMult: lerp(0.46, 0.84, Math.pow(frontFactor, 1.4)),
      focusFactor: clamp01((c - 0.75) / 0.25),
    }
  }

  // Desktop right showcase crescent (active card sits closest toward x = +1.50, rear cards curve outward-right & deep)
  const cx = 3.05
  const cy = 0.04 + layout.offsetY * 0.18
  const cz = -0.38
  return {
    x: cx - c * 1.54,
    y: cy + s * 1.26,
    z: cz + c * 1.9,
    scaleMult: lerp(0.54, 1.04, Math.pow(frontFactor, 1.4)),
    focusFactor: clamp01((c - 0.78) / 0.22),
  }
}

export function getPlanetScrollOffset(progress, isMobile = false) {
  const p = clamp01(progress)
  const amp = isMobile ? 0.48 : 1.0
  const driftOut = smoothstep(0.06, 0.72, p)
  const finaleSettle = smoothstep(0.84, 0.96, p)
  // Glides gently rightward in finale so the small ringed planet frames the right lobe instead of sitting over it
  const offsetX = lerp(-0.95 * amp * driftOut, 0.62 * amp, finaleSettle)
  const finaleLift = finaleSettle * 0.28
  return { offsetX, finaleLift }
}

/**
 * Continuous 7-waypoint 3D camera choreography spanning:
 * Arrival (0%) -> Immediate Approach -> First Memory (20%) -> Little Moments (40%) ->
 * Personal Portraits (60%) -> Couple Memories (80%) -> Heart Formation Pullback -> Finale (100%).
 */
export function computeScrollCameraPose(progress, layout, isMobile = false) {
  const p = clamp01(progress)
  const baseZ = layout.cameraDistance
  const amp = isMobile ? 0.52 : 1.0

  const wArrival = {
    camX: 0,
    camY: 0.2,
    camZ: baseZ,
    tgtX: 0,
    tgtY: -0.06,
    tgtZ: -0.65,
    fov: 42.0,
  }

  const wApproach = {
    camX: -0.44 * amp,
    camY: 0.24,
    camZ: baseZ - 3.35 * amp,
    tgtX: -0.46 * amp,
    tgtY: 0.0,
    tgtZ: -0.15,
    fov: 40.6,
  }

  const wFirstMemory = isMobile
    ? { camX: -0.08, camY: -0.32, camZ: 7.35, tgtX: -0.02, tgtY: -0.16, tgtZ: 0.35, fov: 40.5 }
    : { camX: 0.28, camY: 0.12, camZ: 6.18, tgtX: 0.18, tgtY: -0.02, tgtZ: 0.35, fov: 40.0 }

  const wLittleMomentB = isMobile
    ? { camX: 0.14, camY: -0.3, camZ: 7.28, tgtX: 0.06, tgtY: -0.14, tgtZ: 0.35, fov: 40.2 }
    : { camX: 0.6, camY: 0.2, camZ: 6.08, tgtX: 0.38, tgtY: 0.04, tgtZ: 0.25, fov: 39.8 }

  const wLittleMomentC = isMobile
    ? { camX: -0.12, camY: -0.32, camZ: 7.34, tgtX: -0.05, tgtY: -0.16, tgtZ: 0.35, fov: 40.4 }
    : { camX: -0.24, camY: 0.08, camZ: 6.16, tgtX: -0.16, tgtY: -0.04, tgtZ: 0.3, fov: 40.1 }

  const wHerUniverse = isMobile
    ? { camX: 0.0, camY: -0.26, camZ: 7.55, tgtX: 0.0, tgtY: -0.14, tgtZ: 0.28, fov: 41.0 }
    : { camX: -0.58, camY: 0.14, camZ: 6.48, tgtX: -0.52, tgtY: 0.02, tgtZ: 0.22, fov: 40.6 }

  const wOurWorld = isMobile
    ? { camX: 0.0, camY: -0.26, camZ: 7.58, tgtX: 0.0, tgtY: -0.14, tgtZ: 0.28, fov: 41.0 }
    : { camX: 0.62, camY: 0.12, camZ: 6.52, tgtX: 0.54, tgtY: 0.02, tgtZ: 0.2, fov: 40.6 }

  const wHeartFinale = isMobile
    ? { camX: 0, camY: 0.1, camZ: baseZ + 0.68, tgtX: 0, tgtY: -0.22, tgtZ: -1.55, fov: 42.6 }
    : { camX: 0, camY: 0.12, camZ: baseZ + 0.35, tgtX: 0, tgtY: -0.14, tgtZ: -1.55, fov: 42.4 }

  const lerpPose = (A, B, t) => ({
    camX: lerp(A.camX, B.camX, t),
    camY: lerp(A.camY, B.camY, t),
    camZ: lerp(A.camZ, B.camZ, t),
    tgtX: lerp(A.tgtX, B.tgtX, t),
    tgtY: lerp(A.tgtY, B.tgtY, t),
    tgtZ: lerp(A.tgtZ, B.tgtZ, t),
    fov: lerp(A.fov, B.fov, t),
  })

  // Immediate cubic-out launch from 0.00 so the very first scroll ticks move the 3D camera unmistakably
  if (p <= 0.12) {
    return lerpPose(wArrival, wApproach, easeOutCubic(p / 0.12))
  }
  if (p <= 0.21) {
    return lerpPose(wApproach, wFirstMemory, smoothstep(0.12, 0.21, p))
  }
  if (p <= 0.31) {
    const holdU = clamp01((p - 0.21) / 0.1)
    return {
      ...wFirstMemory,
      camX: wFirstMemory.camX + (holdU - 0.5) * 0.22 * amp,
      camZ: wFirstMemory.camZ - Math.sin(holdU * Math.PI) * 0.16,
    }
  }
  if (p <= 0.45) {
    return lerpPose(wFirstMemory, wLittleMomentB, smoothstep(0.305, 0.38, p))
  }
  if (p <= 0.545) {
    return lerpPose(wLittleMomentB, wLittleMomentC, smoothstep(0.445, 0.505, p))
  }
  if (p <= 0.695) {
    return lerpPose(wLittleMomentC, wHerUniverse, smoothstep(0.54, 0.60, p))
  }
  if (p <= 0.855) {
    return lerpPose(wHerUniverse, wOurWorld, smoothstep(0.69, 0.745, p))
  }
  // 85.5% -> 95% sweeps continuously back through the center axis to unveil the Cosmic Heart
  const pullU = smoothstep(0.855, 0.955, p)
  const finalePose = lerpPose(wOurWorld, wHeartFinale, pullU)
  const arcY = Math.sin(pullU * Math.PI) * 0.28
  return {
    ...finalePose,
    camY: finalePose.camY + arcY,
  }
}

/**
 * Computes each card's continuous 3D position, Z-depth parallax shift,
 * focus weight, and target scale from the master ScrollTrigger progress.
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

  // Depth parallax factor: closer cards peel noticeably across foreground during initial forward push
  const depthFactor = clamp01((basePosition[2] + 2.1) / 3.2)
  const lateralAmp = lerp(0.32, 1.08, depthFactor)
  const initialSurge = easeOutCubic(clamp01(p / 0.16)) * (1 - timeline.heartFormationWeight)
  const parallaxDriftZ = lerp(0.18, 0.76, depthFactor) * initialSurge
  const parallaxDriftX = Math.sin(index * 1.47 + 0.5) * 0.34 * lateralAmp * initialSurge
  const parallaxDriftY = Math.cos(index * 1.13 + 0.2) * 0.22 * lateralAmp * initialSurge

  let featBlend = 0
  if (memory.id === LITTLE_MOMENTS_SEQUENCE[0]) featBlend = timeline.feat0Weight
  else if (memory.id === LITTLE_MOMENTS_SEQUENCE[1]) featBlend = timeline.feat1Weight
  else if (memory.id === LITTLE_MOMENTS_SEQUENCE[2]) featBlend = timeline.feat2Weight

  const soloIdx = SOLO_SEQUENCE.indexOf(memory.id)
  const worldIdx = WORLD_SEQUENCE.indexOf(memory.id)
  const soloPose =
    soloIdx >= 0 && timeline.soloWeight > 0.001
      ? getSoloArcPose(soloIdx, SOLO_SEQUENCE.length, timeline.soloContinuous, effectiveLayout, isMobile)
      : null
  const worldPose =
    worldIdx >= 0 && timeline.worldWeight > 0.001
      ? getWorldArcPose(worldIdx, WORLD_SEQUENCE.length, timeline.worldContinuous, effectiveLayout, isMobile)
      : null

  const soloBlend = soloPose ? timeline.soloWeight : 0
  const worldBlend = worldPose ? timeline.worldWeight : 0
  const heartBlend = finalePosition ? timeline.heartFormationWeight : 0

  let x = basePosition[0] + parallaxDriftX
  let y = basePosition[1] + parallaxDriftY
  let z = basePosition[2] + parallaxDriftZ

  const baseWeight = Math.max(0.001, 1 - Math.max(soloBlend, worldBlend, heartBlend))
  const totalGroupW = baseWeight + soloBlend + worldBlend + heartBlend

  x =
    (x * baseWeight +
      (soloPose ? soloPose.x : x) * soloBlend +
      (worldPose ? worldPose.x : x) * worldBlend +
      (finalePosition ? finalePosition[0] : x) * heartBlend) /
    totalGroupW
  y =
    (y * baseWeight +
      (soloPose ? soloPose.y : y) * soloBlend +
      (worldPose ? worldPose.y : y) * worldBlend +
      (finalePosition ? finalePosition[1] : y) * heartBlend) /
    totalGroupW
  z =
    (z * baseWeight +
      (soloPose ? soloPose.z : z) * soloBlend +
      (worldPose ? worldPose.z : z) * worldBlend +
      (finalePosition ? finalePosition[2] : z) * heartBlend) /
    totalGroupW

  // Foreground focal pedestal slot during Moments (left on desktop, clean upper window on mobile)
  if (featBlend > 0.001 && !isSelected) {
    const focusX = isMobile ? cameraPose.tgtX * 0.25 : cameraPose.tgtX - 1.02
    const focusY = isMobile ? 0.62 : cameraPose.tgtY + 0.03
    const focusZ = isMobile ? 1.42 : 1.72
    const arcLift = Math.sin(featBlend * Math.PI) * (basePosition[0] > 0 ? 0.28 : -0.16)
    x = lerp(x, focusX, featBlend) + arcLift * (1 - featBlend) * 0.42
    y = lerp(y, focusY, featBlend) + Math.sin(featBlend * Math.PI) * 0.1
    z = lerp(z, focusZ, featBlend)
  }

  // Sweep non-group background cards well behind the active showcase & out from behind any frosted story panel
  let recede = 0
  if (!isSelected && featBlend < 0.15) {
    const anyFeat = Math.max(timeline.feat0Weight, timeline.feat1Weight, timeline.feat2Weight)
    const sideSign = basePosition[0] >= 0 ? 1 : -1

    if (anyFeat > 0.05) {
      recede = anyFeat * (2.05 + (1 - depthFactor) * 0.95)
      // Gently clear away from right Story Panel hemisphere during Moments
      if (basePosition[0] > -0.4 && basePosition[0] < 4.5) {
        x += anyFeat * 1.65
      }
    }

    if (timeline.soloWeight > 0.05 && memory.category !== 'single') {
      recede = Math.max(recede, timeline.soloWeight * 3.85)
      x += sideSign * timeline.soloWeight * 2.75 * (1 - heartBlend)
    }

    if (timeline.worldWeight > 0.05 && worldIdx < 0) {
      recede = Math.max(recede, timeline.worldWeight * 3.85)
      x += sideSign * timeline.worldWeight * 2.85 * (1 - heartBlend)
    }
  }

  z -= recede

  // Restrained, gradual scale hierarchy (mobile focal photo stays compact so it never touches panel)
  const soloScaleTarget = soloPose ? soloPose.scaleMult : tierScale * 0.62
  const worldScaleTarget = worldPose ? worldPose.scaleMult : tierScale * 0.62
  const chapterBaseScale = lerp(
    tierScale,
    soloBlend > 0.05
      ? lerp(tierScale, soloScaleTarget, soloBlend)
      : worldBlend > 0.05
        ? lerp(tierScale, worldScaleTarget, worldBlend)
        : 0.78,
    Math.max(soloBlend, worldBlend, heartBlend),
  )

  const mobileFeatScale = isMobile ? -0.12 : 0.08
  const focusScaleMult = 1 + featBlend * mobileFeatScale - Math.min(0.32, recede * 0.11)

  const isShowcaseFocused =
    featBlend > 0.35 ||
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
