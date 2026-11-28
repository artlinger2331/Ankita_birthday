import {
  playEnvelopeAndLetterOpenSound,
  playHeartBurnMagicSound,
  playTouchStarSound,
} from '../../utils/soundEffects.js'

/**
 * Isolated state store dedicated exclusively to the Love Letter page so
 * `LoveLetter3D` (WebGL) and `LetterExperience` (HTML overlay) stay tightly
 * synchronized across sub-stages without touching App-level routing or state.
 *
 * Sub-stages:
 * - 'intro': dark sky + single pulsing pink star waiting for click/tap or skip
 * - 'intro_constellation': expanding starlight wave + emerging heart constellation -> envelope
 * - 'envelope': matte-black 3D envelope floating gently, waiting for seal click or CTA
 * - 'opening': 5-beat choreography (heartbeat cracks -> 3D seal shatter -> flap -> emerge -> reveal)
 * - 'reading': Pori's editable letter + optional chocolate & ice-cream Easter eggs
 * - 'finale': particles gather into 3D pink heart + wave of light + "Happy Birthday, Pori. 🖤"
 */

const initialState = {
  subStage: 'intro',
  activeEgg: null,
  discoveredEggs: [],
}

let state = { ...initialState }
const listeners = new Set()

function emit() {
  for (const fn of listeners) {
    fn(state)
  }
}

export function getLetterState() {
  return state
}

export function subscribeLetterState(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function resetLetterSession(startStage = 'intro') {
  state = {
    subStage: startStage,
    activeEgg: null,
    discoveredEggs: [],
  }
  emit()
}

export function setLetterSubStage(nextSubStage) {
  if (state.subStage === nextSubStage) return
  const prevSubStage = state.subStage

  if (prevSubStage === 'intro' && nextSubStage === 'intro_constellation') {
    playTouchStarSound()
  } else if (prevSubStage === 'envelope' && nextSubStage === 'opening') {
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    playEnvelopeAndLetterOpenSound({ reducedMotion: reduced })
  } else if (prevSubStage === 'finale' && nextSubStage === 'finale_incinerate') {
    playHeartBurnMagicSound()
  }

  state = {
    ...state,
    subStage: nextSubStage,
  }
  emit()
}

export function toggleEasterEgg(eggId) {
  const nextEgg = state.activeEgg === eggId ? null : eggId
  const discovered =
    nextEgg && !state.discoveredEggs.includes(nextEgg)
      ? [...state.discoveredEggs, nextEgg]
      : state.discoveredEggs
  state = {
    ...state,
    activeEgg: nextEgg,
    discoveredEggs: discovered,
  }
  emit()
}

export function closeEasterEgg() {
  if (!state.activeEgg) return
  state = {
    ...state,
    activeEgg: null,
  }
  emit()
}
