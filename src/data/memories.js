/**
 * Central configuration for "Our Memories" (Day 3).
 *
 * Photographs are organized into three categories matching `pictures/`:
 *   - couple_pic
 *   - Durga_puja_collection
 *   - single
 *
 * Edit any title, date, caption, or text here, or add new entries using
 * paths under `/pictures/<folder>/<filename>`.
 *
 * Additional available photos in `public/pictures/`:
 *   couple_pic: 10.jpeg, 14.jpeg, 15.jpeg, 17.jpeg, 18.jpeg,
 *     WhatsApp Image 2026-11-25 at 4.16.59 PM.jpeg,
 *     WhatsApp Image 2026-11-25 at 4.17.00 PM.jpeg
 *   Durga_puja_collection: 6.jpeg, 7.jpeg, 8.jpeg,
 *     WhatsApp Image 2026-11-25 at 4.17.10 PM.jpeg
 *   single: 5.jpeg, 6.jpeg, 8.jpeg, 9.jpeg, 11.jpeg, 12.jpeg, 15.jpeg,
 *     16.jpeg, 17.jpeg, 36.jpeg,
 *     WhatsApp Image 2026-11-25 at 4.16.55 PM.jpeg
 */

export const MEMORY_CATEGORIES = {
  couple_pic: 'Together',
  Durga_puja_collection: 'Durga Puja',
  single: 'Just You',
}

export const MEMORIES = [
  {
    id: 'fell-for-you',
    category: 'couple_pic',
    title: 'The Moment I Fell for You',
    date: 'Together',
    image: '/pictures/couple_pic/The moment I fell for you.jpeg',
    caption: 'The moment everything quietly changed.',
    text: 'Some moments stay with you forever. Add your personal story for this memory here.',
    position: [-2.85, 0.22, 0.9],
    rotation: [0.02, 0.22, -0.02],
    tierScale: 1.02,
  },
  {
    id: 'stealing-you',
    category: 'couple_pic',
    title: 'The Moment I Started Stealing You',
    date: 'Together',
    image: '/pictures/couple_pic/the moment I started stealing you.jpeg',
    caption: 'A little moment I still smile about.',
    text: 'A memory from when our story was just beginning. Replace this with your own words.',
    position: [-3.95, 0.92, -1.65],
    rotation: [0.04, 0.18, 0.02],
    tierScale: 0.88,
  },
  {
    id: 'first-unofficial-date',
    category: 'couple_pic',
    title: 'First Unofficial Date',
    date: 'Together',
    image: '/pictures/couple_pic/first unoficial date.jpeg',
    caption: 'Before we even called it a date.',
    text: 'A favorite early memory together. Replace this with what made that day unforgettable.',
    position: [-2.7, -1.35, 0.55],
    rotation: [-0.03, 0.14, -0.02],
    tierScale: 0.98,
  },
  {
    id: 'first-movie-date',
    category: 'couple_pic',
    title: 'First Movie Date',
    date: 'Together',
    image: '/pictures/couple_pic/first movie date.jpeg',
    caption: 'Our very first movie together.',
    text: 'Sitting side by side in the dark, sharing a moment worth keeping forever.',
    position: [2.82, 0.65, 0.45],
    rotation: [0.03, -0.16, 0.02],
    tierScale: 0.96,
  },
  {
    id: 'at-nandan',
    category: 'couple_pic',
    title: 'At Nandan',
    date: 'Together',
    image: '/pictures/couple_pic/at Nandan.jpeg',
    caption: 'Together at Nandan.',
    text: 'A quiet, warm memory from our time at Nandan. Add your personal note here.',
    position: [-4.48, -0.35, -0.18],
    rotation: [-0.03, 0.22, 0.02],
    tierScale: 0.95,
  },
  {
    id: 'movie-date',
    category: 'couple_pic',
    title: 'Movie Date',
    date: 'Together',
    image: '/pictures/couple_pic/Movie date.jpeg',
    caption: 'Another favorite cinema memory.',
    text: 'Another day spent together that feels like a little piece of home.',
    position: [2.72, -1.42, 0.48],
    rotation: [-0.04, -0.14, -0.02],
    tierScale: 0.98,
  },
  {
    id: 'my-favorite-picture',
    category: 'couple_pic',
    title: 'My Favorite Picture',
    date: 'Together',
    image: '/pictures/couple_pic/My favorite picture.jpeg',
    caption: 'One I never get tired of looking at.',
    text: 'Out of every photograph, this one holds a special place in my heart.',
    position: [3.62, -0.52, 0.95],
    rotation: [0.02, -0.2, -0.02],
    tierScale: 1.04,
  },
  {
    id: 'durga-puja-cute-funny',
    category: 'Durga_puja_collection',
    title: 'Cute & Funny',
    date: 'Durga Puja Collection',
    image: '/pictures/Durga_puja_collection/cute and funy.jpeg',
    caption: 'Festive lights and laughter.',
    text: 'A joyful, candid moment from Durga Puja that always brings a smile.',
    position: [4.75, 0.88, -0.25],
    rotation: [0.04, -0.25, 0.02],
    tierScale: 0.96,
  },
  {
    id: 'durga-puja-1',
    category: 'Durga_puja_collection',
    title: 'Durga Puja Glow',
    date: 'Durga Puja Collection',
    image: '/pictures/Durga_puja_collection/1.jpeg',
    caption: 'A festive evening worth remembering.',
    text: 'Captured during Durga Puja. Add your personal memory for this photograph here.',
    position: [5.22, -0.48, -1.1],
    rotation: [-0.03, -0.26, -0.03],
    tierScale: 0.9,
  },
  {
    id: 'durga-puja-5',
    category: 'Durga_puja_collection',
    title: 'Festive Moments',
    date: 'Durga Puja Collection',
    image: '/pictures/Durga_puja_collection/5.jpeg',
    caption: 'Warmth in the middle of the celebration.',
    text: 'Another treasured frame from our Durga Puja collection.',
    position: [4.38, -1.68, -1.68],
    rotation: [-0.04, -0.16, 0.02],
    tierScale: 0.86,
  },
  {
    id: 'single-cute-pic',
    category: 'single',
    title: 'Cute Pic',
    date: 'Just You',
    image: '/pictures/single/cute pic.jpeg',
    caption: 'Just you, effortlessly bright.',
    text: 'A portrait that reminds me why every moment with you feels special.',
    position: [-5.38, -1.25, -1.15],
    rotation: [0.02, 0.28, 0.02],
    tierScale: 0.88,
  },
  {
    id: 'single-cute-pic-2',
    category: 'single',
    title: 'Cute Pic II',
    date: 'Just You',
    image: '/pictures/single/cute pic 2.jpeg',
    caption: 'Another favorite portrait of you.',
    text: 'A sweet photograph I wanted to keep right here among the stars.',
    position: [-4.12, -1.78, -1.72],
    rotation: [0.03, 0.14, -0.02],
    tierScale: 0.86,
  },
  {
    id: 'single-2',
    category: 'single',
    title: 'Starlight Portrait',
    date: 'Just You',
    image: '/pictures/single/2.jpeg',
    caption: 'A quiet moment captured in time.',
    text: 'Add your personal note about why you love this photograph.',
    position: [-5.42, 0.48, -1.28],
    rotation: [0.04, 0.26, 0.01],
    tierScale: 0.85,
  },
  {
    id: 'single-4',
    category: 'single',
    title: 'Golden Frame',
    date: 'Just You',
    image: '/pictures/single/4.jpeg',
    caption: 'A memory worth keeping forever.',
    text: 'Add your personal story for this photograph here.',
    position: [2.75, 1.48, -1.95],
    rotation: [0.04, -0.16, 0.02],
    tierScale: 0.84,
  },
]

/**
 * Pairs of memory indices connected by thin constellation lines.
 */
export const CONSTELLATION_EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 7],
  [7, 8],
  [8, 9],
  [9, 5],
  [5, 6],
  [6, 3],
  [0, 4],
  [4, 5],
  [0, 10],
  [10, 13],
  [13, 11],
  [11, 12],
  [12, 1],
  [11, 4],
]

/**
 * Optional secret-message stars around the outer constellation margins.
 * Edit labels and notes freely.
 */
export const DISCOVERY_STARS = [
  {
    id: 'star-wish',
    label: 'Secret Star I',
    message: 'A quiet little note hidden among the stars — add your personal message here.',
    position: [-6.15, 1.95, -3.2],
  },
  {
    id: 'star-orbit',
    label: 'Secret Star II',
    message: 'Another starlight wish waiting to be personalized with your own words.',
    position: [6.05, 1.88, -3.1],
  },
  {
    id: 'star-forever',
    label: 'Secret Star III',
    message: 'One more secret constellation note — replace this placeholder anytime.',
    position: [0.1, -2.35, -3.0],
  },
]

/**
 * Editable configuration for the interactive 3D Rose at the edge of the constellation.
 * Customize label and message freely.
 */
export const ROSE_DISCOVERY = {
  id: 'cosmic-rose',
  kind: 'rose',
  label: 'Cosmic Rose',
  message: 'A quiet bloom kept along the edge of our universe.',
  position: [5.85, -2.25, -1.15],
  mobilePosition: [2.15, -2.42, -1.35],
}

/**
 * Editable configuration for interactive Celestial Crystals framing the sky.
 * Customize labels and messages freely.
 */
export const CELESTIAL_CRYSTALS = [
  {
    id: 'crystal-amethyst',
    kind: 'crystal',
    label: 'Amethyst Prism',
    variant: 'amethyst',
    message: 'Deep amethyst facet holding a quiet moment of starlight.',
    position: [-5.62, 2.42, -1.95],
    mobilePosition: [-2.18, 1.88, -1.95],
  },
  {
    id: 'crystal-lavender',
    kind: 'crystal',
    label: 'Lavender Quartz',
    variant: 'lavender',
    message: 'Pale lavender crystal drifting gently beside our sky.',
    position: [4.65, 2.45, -1.95],
    mobilePosition: [2.12, 1.85, -2.05],
  },
  {
    id: 'crystal-starlight',
    kind: 'crystal',
    label: 'Moonlight Crystal',
    variant: 'starlight',
    message: 'Cool silver-white quartz catching the glow of the nebula.',
    position: [-5.92, -2.28, -1.25],
    mobilePosition: [-2.15, -2.38, -1.35],
  },
]

export const ALL_COSMIC_DISCOVERIES = [
  ...DISCOVERY_STARS,
  ROSE_DISCOVERY,
  ...CELESTIAL_CRYSTALS,
]

export function findDiscoveryById(id) {
  if (!id) return null
  return ALL_COSMIC_DISCOVERIES.find((item) => item.id === id) ?? null
}

/**
 * Memory IDs featured in Section 3 ("The moments I keep").
 */
export const FEATURED_MOMENT_IDS = [
  'fell-for-you',
  'durga-puja-cute-funny',
  'at-nandan',
]

const AUTHORING_PLACEHOLDER_PATTERN =
  /(add your personal|replace this|waiting to be personalized|placeholder|your own words)/i

/**
 * Strips authoring instructions from user-editable copy so draft prompts
 * never appear in finished UI text while preserving all genuine notes.
 */
export function sanitizePersonalCopy(rawText, fallback = '') {
  if (!rawText || typeof rawText !== 'string') return fallback
  const parts = rawText
    .split(/(?<=[.!?])\s+/)
    .map((sentence) =>
      sentence
        .replace(/\s*[—–-]\s*[^—–-]*?(?:add your personal|replace this|waiting to be personalized|placeholder|your own words)[^.!?]*[.!?]?$/i, '.')
        .trim(),
    )
    .filter((sentence) => sentence && !AUTHORING_PLACEHOLDER_PATTERN.test(sentence))

  const cleaned = parts.join(' ').replace(/\s+/g, ' ').trim()
  return cleaned || fallback
}

export function getDisplayMemoryText(memory) {
  if (!memory) return ''
  return sanitizePersonalCopy(memory.text, '')
}

export function getDisplayStarMessage(star) {
  if (!star) return ''
  return sanitizePersonalCopy(star.message, 'A quiet light glowing among the constellations.')
}
