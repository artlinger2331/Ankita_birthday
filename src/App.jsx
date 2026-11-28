import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { validateAndSubtractWedge, TWO_PI, normalizePhi } from './utils/cakeGeometry.js'
import { MEMORIES, findDiscoveryById } from './data/memories.js'
import { FINAL_SURPRISE_CONTENT } from './data/letter.js'
import { romanticSoundtrack } from './utils/romanticMusic.js'
import { playCandleMagicSound, playMakeWishSound } from './utils/soundEffects.js'
import GalaxyScene from './components/GalaxyScene.jsx'
import CelebrateQuizModal from './components/CelebrateQuizModal.jsx'
import LetterExperience from './components/LetterExperience.jsx'
import MemoriesExperience from './components/MemoriesExperience.jsx'
import './App.css'

const EASE_OUT_CINEMATIC = [0.22, 1, 0.36, 1]
const INITIAL_CANDLES = [false, false, false, false, false]
const FULL_ARC = [{ start: 0, end: TWO_PI }]

function usePrefersReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handleChange = (event) => {
      setReducedMotion(event.matches)
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])

  return reducedMotion
}

export default function App() {
  // Scene flow state ('opening' | 'entered' | 'cake' | 'memories' | 'letter' | 'surprise')
  const [phase, setPhase] = useState('opening')
  const [showCelebrateQuiz, setShowCelebrateQuiz] = useState(false)
  const [letterStage, setLetterStage] = useState('sealed')
  const [pulseSignal, setPulseSignal] = useState(0)
  const [burstSignal, setBurstSignal] = useState(0)

  // Day 3 Memory Constellation state
  const [selectedMemoryId, setSelectedMemoryId] = useState(null)
  const [selectedFlipped, setSelectedFlipped] = useState(false)
  const [activeDiscoveryId, setActiveDiscoveryId] = useState(null)
  const [discoveredStarIds, setDiscoveredStarIds] = useState([])
  const [memoriesResetSignal, setMemoriesResetSignal] = useState(0)
  const [memoriesFocusSignal, setMemoriesFocusSignal] = useState(0)
  const [memoryBurstSignal, setMemoryBurstSignal] = useState(0)
  const [orbitZoomEnabled, setOrbitZoomEnabled] = useState(false)
  const memoriesScrollRef = useRef({
    progress: 0,
    scrollY: 0,
    focusBurstId: null,
    focusBurstSeq: 0,
    heartBurstSeq: 0,
  })

  // Birthday cake candles, wish, camera preset
  const [candlesLit, setCandlesLit] = useState(INITIAL_CANDLES)
  const [lightAllBurstSignal, setLightAllBurstSignal] = useState(0)
  const [wishBurstSignal, setWishBurstSignal] = useState(0)
  const [wishMade, setWishMade] = useState(false)
  const [wishAnimating, setWishAnimating] = useState(false)
  const [cameraPreset, setCameraPreset] = useState({ id: 0, type: 'front' })

  // Cake mode: 'explore' (orbit freely) | 'cut' (pointer-controlled cutting)
  const [cakeMode, setCakeMode] = useState('explore')

  // Multi-slice cutting state
  const [remainingArcs, setRemainingArcs] = useState(FULL_ARC)
  // Each served slice: { start, end, width, mid }
  const [servedSlices, setServedSlices] = useState([])
  // Two-stroke cutting progress
  const [strokeCount, setStrokeCount] = useState(0)
  const [stroke1Phi, setStroke1Phi] = useState(null)
  const [cutError, setCutError] = useState(null)
  const [lastCutBurstSignal, setLastCutBurstSignal] = useState(0)

  const wishTimerRef = useRef(null)
  const lastLightBurstRef = useRef(0)
  const reducedMotion = usePrefersReducedMotion()
  const [soundtrackState, setSoundtrackState] = useState(() => romanticSoundtrack.getState())

  useEffect(() => romanticSoundtrack.subscribe(setSoundtrackState), [])

  const litCount = candlesLit.reduce((sum, isLit) => sum + (isLit ? 1 : 0), 0)
  const allLit = litCount === 5

  // Remaining cake fraction [0..1]
  const remainingFraction =
    remainingArcs.reduce((sum, arc) => sum + (arc.end - arc.start), 0) / TWO_PI

  const allServed = remainingFraction < 0.05

  const clearWishTimer = useCallback(() => {
    if (wishTimerRef.current) {
      clearTimeout(wishTimerRef.current)
      wishTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!wishMade || typeof Image === 'undefined') return undefined
    const imgs = MEMORIES.map((m) => {
      const img = new Image()
      img.decoding = 'async'
      img.src = encodeURI(m.image)
      return img
    })
    return () => {
      imgs.length = 0
    }
  }, [wishMade])

  useEffect(() => {
    return () => {
      clearWishTimer()
    }
  }, [clearWishTimer])

  const handleEnterUniverse = useCallback(() => {
    romanticSoundtrack.start()
    setPulseSignal((prev) => prev + 1)
    setBurstSignal((prev) => prev + 1)
    setPhase('entered')
  }, [])

  const handleToggleMusic = useCallback(() => {
    romanticSoundtrack.toggleMute()
  }, [])

  const handleReturnOpening = useCallback(() => {
    setShowCelebrateQuiz(false)
    setPulseSignal((prev) => prev + 1)
    setPhase('opening')
  }, [])

  const handleHeartClick = useCallback(() => {
    setPulseSignal((prev) => prev + 1)
    setBurstSignal((prev) => prev + 1)
  }, [])

  const handleOpenCelebrateQuiz = useCallback(() => {
    setShowCelebrateQuiz(true)
  }, [])

  const handleCloseCelebrateQuiz = useCallback(() => {
    setShowCelebrateQuiz(false)
  }, [])

  const handleStartCelebrate = useCallback(() => {
    clearWishTimer()
    setShowCelebrateQuiz(false)
    setWishMade(false)
    setWishAnimating(false)
    setCakeMode('explore')
    setRemainingArcs(FULL_ARC)
    setServedSlices([])
    setStrokeCount(0)
    setStroke1Phi(null)
    setCutError(null)
    setPhase('cake')
  }, [clearWishTimer])

  const handleToggleCandle = useCallback((index) => {
    setCandlesLit((prev) => prev.map((lit, idx) => (idx === index ? !lit : lit)))
  }, [])

  const handleLightAllCandles = useCallback(() => {
    const now = performance.now()
    if (allLit || now - lastLightBurstRef.current < 400) return
    lastLightBurstRef.current = now
    playCandleMagicSound()
    setCandlesLit([true, true, true, true, true])
    setLightAllBurstSignal((sig) => sig + 1)
  }, [allLit])

  const handleMakeAWish = useCallback(() => {
    if (!allLit || wishMade || wishAnimating) return
    clearWishTimer()
    playMakeWishSound()
    setWishAnimating(true)
    setWishMade(true)
    setWishBurstSignal((prev) => prev + 1)

    wishTimerRef.current = setTimeout(() => {
      setWishAnimating(false)
      wishTimerRef.current = null
    }, reducedMotion ? 500 : 1450)
  }, [allLit, wishMade, wishAnimating, clearWishTimer, reducedMotion])

  const handleResetCandles = useCallback(() => {
    clearWishTimer()
    setWishAnimating(false)
    setWishMade(false)
    setCandlesLit(INITIAL_CANDLES)
  }, [clearWishTimer])

  // Toggle between explore (orbit) and cut (pointer-controlled knife) modes
  const handleSetExplore = useCallback(() => {
    setCakeMode('explore')
    setStrokeCount(0)
    setStroke1Phi(null)
    setCutError(null)
  }, [])

  const handleSetCut = useCallback(() => {
    setCakeMode('cut')
    setStrokeCount(0)
    setStroke1Phi(null)
    setCutError(null)
  }, [])

  // Called from BirthdayCake when user completes a radial drag stroke
  const handleStrokeComplete = useCallback(
    (phi) => {
      // Fixed wedge angle for each click
      const wedgeAngle = 0.3 // radians (~17°)

      const startPhi = phi
      const endPhi = normalizePhi(startPhi + wedgeAngle)

      const result = validateAndSubtractWedge(remainingArcs, startPhi, endPhi)
      if (!result.ok) {
        setCutError(result.message)
        return
      }

      setServedSlices((prev) => [...prev, result.wedge])
      setRemainingArcs(result.remainingArcs)
      setLastCutBurstSignal((prev) => prev + 1)
      setCutError(null)

      if (!result.canCutMore) {
        setCakeMode('explore')
      }
    },
    [remainingArcs],
  )

  const handleStrokeError = useCallback((message) => {
    setCutError(message)
  }, [])

  // Cancel an in-progress first stroke
  const handleCancelStroke = useCallback(() => {
    setStrokeCount(0)
    setStroke1Phi(null)
    setCutError(null)
  }, [])

  // Reset cake back to full
  const handleResetCake = useCallback(() => {
    setRemainingArcs(FULL_ARC)
    setServedSlices([])
    setStrokeCount(0)
    setStroke1Phi(null)
    setCutError(null)
    setCakeMode('explore')
  }, [])

  const resetCelebrationState = useCallback(() => {
    clearWishTimer()
    setShowCelebrateQuiz(false)
    setWishAnimating(false)
    setWishMade(false)
    setCandlesLit(INITIAL_CANDLES)
    setRemainingArcs(FULL_ARC)
    setServedSlices([])
    setStrokeCount(0)
    setStroke1Phi(null)
    setCutError(null)
    setCakeMode('explore')
    setSelectedMemoryId(null)
    setSelectedFlipped(false)
    setActiveDiscoveryId(null)
    setOrbitZoomEnabled(false)
    setPulseSignal((prev) => prev + 1)
  }, [clearWishTimer])

  const handleReturnToUniverse = useCallback(() => {
    resetCelebrationState()
    setPhase('entered')
  }, [resetCelebrationState])

  const handleExploreMemories = useCallback(() => {
    setSelectedMemoryId(null)
    setSelectedFlipped(false)
    setActiveDiscoveryId(null)
    setOrbitZoomEnabled(false)
    memoriesScrollRef.current = {
      progress: 0,
      scrollY: 0,
      anchors: null,
      subFocusId: null,
      cameraPos: [0, 0.2, 11.6],
    }
    if (typeof window !== 'undefined') window.scrollTo(0, 0)
    setPhase('memories')
  }, [])

  const handleReturnToCake = useCallback(() => {
    setSelectedFlipped(false)
    setActiveDiscoveryId(null)
    setOrbitZoomEnabled(false)
    if (typeof window !== 'undefined') window.scrollTo(0, 0)
    setPhase('cake')
  }, [])

  const handleSelectMemory = useCallback((id) => {
    setSelectedMemoryId(id)
    setSelectedFlipped(false)
    setMemoryBurstSignal((prev) => prev + 1)
  }, [])

  const handleCloseMemory = useCallback(() => {
    setSelectedMemoryId(null)
    setSelectedFlipped(false)
  }, [])

  const handlePrevMemory = useCallback(() => {
    setSelectedMemoryId((prevId) => {
      const idx = MEMORIES.findIndex((m) => m.id === prevId)
      if (idx === -1) return MEMORIES[0]?.id ?? null
      return MEMORIES[(idx - 1 + MEMORIES.length) % MEMORIES.length].id
    })
    setSelectedFlipped(false)
    setMemoryBurstSignal((prev) => prev + 1)
  }, [])

  const handleNextMemory = useCallback(() => {
    setSelectedMemoryId((prevId) => {
      const idx = MEMORIES.findIndex((m) => m.id === prevId)
      if (idx === -1) return MEMORIES[0]?.id ?? null
      return MEMORIES[(idx + 1) % MEMORIES.length].id
    })
    setSelectedFlipped(false)
    setMemoryBurstSignal((prev) => prev + 1)
  }, [])

  const handleToggleFlip = useCallback(() => {
    setSelectedFlipped((prev) => !prev)
  }, [])

  const handleFocusSelectedMemory = useCallback(() => {
    setMemoriesFocusSignal((prev) => prev + 1)
  }, [])

  const handleSelectDiscovery = useCallback((id) => {
    if (typeof window !== 'undefined' && memoriesScrollRef.current) {
      memoriesScrollRef.current.discoveryOriginScrollY =
        window.scrollY || document.documentElement.scrollTop || 0
    }
    setActiveDiscoveryId((prev) => (prev === id ? null : id))
    setDiscoveredStarIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  }, [])

  const handleCloseDiscovery = useCallback(() => {
    setActiveDiscoveryId(null)
  }, [])

  const handleToggleOrbitZoom = useCallback(() => {
    setOrbitZoomEnabled((prev) => !prev)
  }, [])

  const handleMemoriesScroll = useCallback((progress, scrollY, anchors = null, subFocusId = null) => {
    memoriesScrollRef.current.progress = progress
    memoriesScrollRef.current.scrollY = scrollY
    if (anchors) memoriesScrollRef.current.anchors = anchors
    memoriesScrollRef.current.subFocusId = subFocusId
  }, [])

  const handleScrollFocusBurst = useCallback((memoryId) => {
    if (!memoryId) return
    memoriesScrollRef.current.focusBurstId = memoryId
    memoriesScrollRef.current.focusBurstSeq = (memoriesScrollRef.current.focusBurstSeq || 0) + 1
  }, [])

  const handleHeartTransformBurst = useCallback(() => {
    memoriesScrollRef.current.heartBurstSeq = (memoriesScrollRef.current.heartBurstSeq || 0) + 1
  }, [])

  const handleResetMemoriesView = useCallback(() => {
    setSelectedMemoryId(null)
    setSelectedFlipped(false)
    setActiveDiscoveryId(null)
    setOrbitZoomEnabled(false)
    setMemoriesResetSignal((prev) => prev + 1)
  }, [])

  const handleContinueToLetter = useCallback(() => {
    setActiveDiscoveryId(null)
    setOrbitZoomEnabled(false)
    setLetterStage('sealed')
    if (typeof window !== 'undefined') window.scrollTo(0, 0)
    setPhase('letter')
  }, [])

  const handleStartOpenLetter = useCallback(() => {
    setLetterStage((prev) => (prev === 'sealed' ? 'opening' : prev))
  }, [])

  const handleLetterOpenComplete = useCallback(() => {
    setLetterStage('reading')
  }, [])

  const handleResetLetterSeal = useCallback(() => {
    setLetterStage('sealed')
  }, [])

  const handleBackToMemoriesFromLetter = useCallback(() => {
    setActiveDiscoveryId(null)
    setOrbitZoomEnabled(false)
    if (typeof window !== 'undefined') window.scrollTo(0, 0)
    setPhase('memories')
  }, [])

  const handleOpenSurprise = useCallback(() => {
    setPhase('surprise')
    setPulseSignal((prev) => prev + 1)
    setBurstSignal((prev) => prev + 1)
  }, [])

  const handleRevisitLetter = useCallback(() => {
    setLetterStage('reading')
    setPhase('letter')
  }, [])

  const handleCelebrateAgain = useCallback(() => {
    resetCelebrationState()
    setDiscoveredStarIds([])
    setCameraPreset((prev) => ({ id: prev.id + 1, type: 'front' }))
    setLetterStage('sealed')
    memoriesScrollRef.current = {
      progress: 0,
      scrollY: 0,
      focusBurstId: null,
      focusBurstSeq: 0,
      heartBurstSeq: 0,
    }
    if (typeof window !== 'undefined') window.scrollTo(0, 0)
    setBurstSignal((prev) => prev + 1)
    setPhase('opening')
  }, [resetCelebrationState])

  const makeReveal = (delay, distance = 14) => {
    if (reducedMotion) {
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0.2 } },
        exit: { opacity: 0, transition: { duration: 0.16 } },
      }
    }

    return {
      initial: { opacity: 0, y: distance },
      animate: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.52, delay, ease: EASE_OUT_CINEMATIC },
      },
      exit: {
        opacity: 0,
        y: -10,
        transition: { duration: 0.24, ease: EASE_OUT_CINEMATIC },
      },
    }
  }

  const auraClassName = [
    'cosmos-heart-aura',
    phase === 'entered' || phase === 'surprise' ? 'cosmos-heart-aura--entered' : '',
    phase === 'cake' ? 'cosmos-heart-aura--cake' : '',
    phase === 'cake' && wishMade ? 'cosmos-heart-aura--wished' : '',
    phase === 'memories' ? 'cosmos-heart-aura--memories' : '',
    phase === 'letter' ? 'cosmos-heart-aura--letter' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const hasServedSlices = servedSlices.length > 0
  const selectedMemory = selectedMemoryId
    ? MEMORIES.find((m) => m.id === selectedMemoryId) ?? null
    : null
  const selectedMemoryIndex = selectedMemory
    ? MEMORIES.findIndex((m) => m.id === selectedMemory.id)
    : -1
  const activeDiscovery = findDiscoveryById(activeDiscoveryId)

  return (
    <MotionConfig reducedMotion="user">
      <div className="universe-shell">
        <div
          className={`cosmos-backdrop ${phase === 'memories' ? 'cosmos-backdrop--memories' : ''}`}
          aria-hidden="true"
        />
        <div className={auraClassName} aria-hidden="true" />
        {phase === 'memories' ? <div className="memories-vignette" aria-hidden="true" /> : null}

        {/* Single persistent WebGL canvas shared across Day 1, Day 2 & Day 3 scenes */}
        <GalaxyScene
          phase={phase}
          pulseSignal={pulseSignal}
          burstSignal={burstSignal}
          candlesLit={candlesLit}
          allLit={allLit}
          wishMade={wishMade}
          cakeMode={cakeMode}
          remainingArcs={remainingArcs}
          servedSlices={servedSlices}
          stroke1Phi={stroke1Phi}
          cameraPreset={cameraPreset}
          selectedMemoryId={selectedMemoryId}
          selectedFlipped={selectedFlipped}
          activeDiscoveryId={activeDiscoveryId}
          discoveredStarIds={discoveredStarIds}
          memoriesResetSignal={memoriesResetSignal}
          memoriesFocusSignal={memoriesFocusSignal}
          memoriesScrollRef={memoriesScrollRef}
          orbitZoomEnabled={orbitZoomEnabled}
          lightAllBurstSignal={lightAllBurstSignal}
          wishBurstSignal={wishBurstSignal}
          lastCutBurstSignal={lastCutBurstSignal}
          memoryBurstSignal={memoryBurstSignal}
          reducedMotion={reducedMotion}
          onHeartClick={handleHeartClick}
          onToggleCandle={handleToggleCandle}
          onStrokeComplete={handleStrokeComplete}
          onStrokeError={handleStrokeError}
          onSelectMemory={handleSelectMemory}
          onSelectDiscovery={handleSelectDiscovery}
          letterStage={letterStage}
          onStartOpenLetter={handleStartOpenLetter}
          onLetterOpenComplete={handleLetterOpenComplete}
        />

        <main
          className={`experience-overlay ${phase === 'cake' ? 'experience-overlay--cake' : ''} ${phase === 'memories' ? 'experience-overlay--memories' : ''} ${phase === 'letter' ? 'experience-overlay--letter' : ''}`}
        >
          {phase === 'opening' || phase === 'entered' ? (
            <section className="hero-column" aria-live="polite">
              <motion.p
                className="hero-eyebrow"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: {
                    duration: reducedMotion ? 0.2 : 0.45,
                    delay: reducedMotion ? 0 : 0.05,
                    ease: EASE_OUT_CINEMATIC,
                  },
                }}
              >
                A LITTLE WORLD MADE FOR YOU
              </motion.p>

              <div className="heart-stage-spacer" aria-hidden="true" />

              <AnimatePresence mode="wait">
                {phase === 'opening' ? (
                  <motion.div
                    key="opening"
                    className="hero-content-group"
                    initial="initial"
                    animate="animate"
                    exit="exit"
                  >
                    <motion.h1
                      className="hero-headline"
                      variants={makeReveal(0.14, 16)}
                    >
                      <span className="headline-line">Somewhere in this universe,</span>
                      <span className="headline-line">
                        I found <span className="headline-accent">you.</span>
                      </span>
                    </motion.h1>

                    <motion.p
                      className="hero-subtitle"
                      variants={makeReveal(0.28, 10)}
                    >
                      A tiny universe, a thousand stars, and one person who makes
                      everything feel special.
                    </motion.p>

                    <motion.div
                      className="hero-actions"
                      variants={makeReveal(0.42, 10)}
                    >
                      <motion.button
                        type="button"
                        className="universe-btn"
                        onClick={handleEnterUniverse}
                        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                      >
                        <span>Enter Your Universe</span>
                        <span className="btn-glyph" aria-hidden="true">
                          ✦
                        </span>
                      </motion.button>

                      <p className="hero-date">29 NOVEMBER 2026</p>
                    </motion.div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="entered"
                    className="hero-content-group"
                    initial="initial"
                    animate="animate"
                    exit="exit"
                  >
                    <motion.h1
                      className="hero-headline hero-headline--welcome"
                      variants={makeReveal(0.06, 14)}
                    >
                      This little universe was made just for{' '}
                      <span className="headline-accent">you.</span>
                    </motion.h1>

                    <motion.p
                      className="hero-subtitle hero-subtitle--welcome"
                      variants={makeReveal(0.18, 10)}
                    >
                      And this is only the beginning. ❤️
                    </motion.p>

                    <motion.div
                      className="hero-actions"
                      variants={makeReveal(0.3, 10)}
                    >
                      <div className="hero-button-stack">
                        <motion.button
                          type="button"
                          className="universe-btn"
                          onClick={handleOpenCelebrateQuiz}
                          whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                        >
                          <span>Let&apos;s Celebrate Your Birthday</span>
                          <span className="btn-glyph" aria-hidden="true">
                            ✨
                          </span>
                        </motion.button>

                        <motion.button
                          type="button"
                          className="universe-btn universe-btn--secondary"
                          onClick={handleReturnOpening}
                          whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                        >
                          <span>Return to the beginning</span>
                          <span className="btn-glyph" aria-hidden="true">
                            ↺
                          </span>
                        </motion.button>
                      </div>

                      <p className="hero-date">29 NOVEMBER 2026</p>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          ) : phase === 'cake' ? (
            <section className="cake-scene-layout" aria-live="polite">
              {/* Unobstructed central & upper stage for the 3D cake and wish banner */}
              <div className="cake-stage-spacer" aria-hidden="true" />

              <div className="cake-controls">
                {/* Cut mode instruction / error feedback */}
                <AnimatePresence mode="wait">
                  {cakeMode === 'cut' ? (
                    <motion.div
                      key="cut-instructions"
                      className="cut-instruction-box"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0, transition: { duration: 0.3 } }}
                      exit={{ opacity: 0, transition: { duration: 0.18 } }}
                    >
                      <p className="cut-instruction-text">
                        Drag the knife across the cake to cut
                      </p>
                      {cutError ? (
                        <p className="cut-instruction-text cut-instruction-text--error">
                          {cutError}
                        </p>
                      ) : strokeCount === 0 ? (
                        <p className="cut-instruction-text">
                          Step 1 of 2: Drag from the outer edge toward the centre.
                        </p>
                      ) : (
                        <p className="cut-instruction-text cut-instruction-text--active">
                          Step 2 of 2: Drag a second cut from the edge toward the centre!
                        </p>
                      )}
                    </motion.div>
                  ) : hasServedSlices ? (
                    <motion.p
                      key="slice-message"
                      className="slice-reveal-note"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        transition: { duration: 0.35, ease: EASE_OUT_CINEMATIC },
                      }}
                      exit={{ opacity: 0, transition: { duration: 0.16 } }}
                    >
                      {allServed
                        ? 'The whole cake has been shared with love. ❤️'
                        : 'You made the sweetest slice. ❤️'}
                    </motion.p>
                  ) : null}
                </AnimatePresence>

                {!wishMade && cakeMode !== 'cut' ? (
                  <div
                    className="candle-toggle-row"
                    role="group"
                    aria-label="Individual birthday candles"
                  >
                    {candlesLit.map((isLit, index) => (
                      <button
                        key={`candle-btn-${index}`}
                        type="button"
                        className={`candle-pill ${isLit ? 'candle-pill--lit' : ''}`}
                        aria-pressed={isLit}
                        aria-label={`Candle ${index + 1}, ${isLit ? 'lit' : 'unlit'}`}
                        onClick={() => handleToggleCandle(index)}
                      >
                        <span className="candle-dot" aria-hidden="true" />
                        <span>Candle {index + 1}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="cake-action-row">
                  {!wishMade && cakeMode !== 'cut' ? (
                    <>
                      <motion.button
                        type="button"
                        className={`universe-btn cake-btn ${allLit ? 'universe-btn--secondary' : ''}`}
                        onClick={handleLightAllCandles}
                        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                      >
                        <span>Light All the Candles</span>
                        <span className="btn-glyph" aria-hidden="true">
                          🕯️
                        </span>
                      </motion.button>

                      <motion.button
                        type="button"
                        className="universe-btn cake-btn"
                        disabled={!allLit || wishAnimating}
                        aria-disabled={!allLit || wishAnimating}
                        onClick={handleMakeAWish}
                        whileTap={
                          !allLit || wishAnimating || reducedMotion
                            ? undefined
                            : { scale: 0.97 }
                        }
                      >
                        <span>Make a Wish</span>
                        <span className="btn-glyph" aria-hidden="true">
                          ✨
                        </span>
                      </motion.button>
                    </>
                  ) : null}

                  {/* Explore Mode / Cut Mode toggle (always accessible in cake scene) */}
                  <div className="cake-mode-toggle" role="group" aria-label="Cake interaction mode">
                    <button
                      type="button"
                      className={`cake-mode-btn ${cakeMode === 'explore' ? 'cake-mode-btn--active' : ''}`}
                      onClick={handleSetExplore}
                      aria-pressed={cakeMode === 'explore'}
                    >
                      Explore Mode
                    </button>
                    <button
                      type="button"
                      className={`cake-mode-btn ${cakeMode === 'cut' ? 'cake-mode-btn--active' : ''}`}
                      onClick={handleSetCut}
                      aria-pressed={cakeMode === 'cut'}
                      disabled={allServed}
                      aria-disabled={allServed}
                    >
                      Cut Mode
                    </button>
                  </div>

                  {/* Cut Mode action buttons */}
                  {cakeMode === 'cut' ? (
                    <>
                      {strokeCount === 1 ? (
                        <motion.button
                          type="button"
                          className="universe-btn cake-btn universe-btn--secondary"
                          onClick={handleCancelStroke}
                          whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                        >
                          <span>Cancel Stroke</span>
                          <span className="btn-glyph" aria-hidden="true">✕</span>
                        </motion.button>
                      ) : null}

                      <motion.button
                        type="button"
                        className="universe-btn cake-btn"
                        onClick={handleSetExplore}
                        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                      >
                        <span>Finish Cut</span>
                        <span className="btn-glyph" aria-hidden="true">✔</span>
                      </motion.button>

                      <motion.button
                        type="button"
                        className="universe-btn cake-btn universe-btn--secondary"
                        onClick={handleSetExplore}
                        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                      >
                        <span>Return to Explore Mode</span>
                      </motion.button>
                    </>
                  ) : null}

                  {/* Reset Cake (available in Cut Mode or whenever slices have been served) */}
                  {hasServedSlices || cakeMode === 'cut' ? (
                    <motion.button
                      type="button"
                      className="universe-btn cake-btn universe-btn--secondary"
                      onClick={handleResetCake}
                      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                    >
                      <span>Reset Cake</span>
                      <span className="btn-glyph" aria-hidden="true">↺</span>
                    </motion.button>
                  ) : null}

                  {/* Day 3 transition button after completing the wish */}
                  {wishMade && cakeMode !== 'cut' ? (
                    <motion.button
                      type="button"
                      className="universe-btn cake-btn"
                      onClick={handleExploreMemories}
                      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                    >
                      <span>Explore Our Memories ✨</span>
                    </motion.button>
                  ) : null}
                </div>

                <div className="cake-subnav-row">
                  <button
                    type="button"
                    className="cake-link-btn"
                    onClick={handleReturnToUniverse}
                  >
                    Return to the Universe ↺
                  </button>

                  {wishMade || litCount > 0 ? (
                    <button
                      type="button"
                      className="cake-link-btn"
                      onClick={handleResetCandles}
                    >
                      Reset Candles
                    </button>
                  ) : null}
                </div>
              </div>
            </section>
          ) : phase === 'memories' ? (
            <MemoriesExperience
              selectedMemory={selectedMemory}
              selectedMemoryIndex={selectedMemoryIndex}
              selectedFlipped={selectedFlipped}
              activeDiscovery={activeDiscovery}
              discoveredStarIds={discoveredStarIds}
              memoriesScrollRef={memoriesScrollRef}
              orbitZoomEnabled={orbitZoomEnabled}
              reducedMotion={reducedMotion}
              onMemoriesScroll={handleMemoriesScroll}
              onScrollFocusBurst={handleScrollFocusBurst}
              onHeartTransformBurst={handleHeartTransformBurst}
              onSelectMemory={handleSelectMemory}
              onCloseMemory={handleCloseMemory}
              onPrevMemory={handlePrevMemory}
              onNextMemory={handleNextMemory}
              onToggleFlip={handleToggleFlip}
              onFocusSelectedMemory={handleFocusSelectedMemory}
              onSelectDiscovery={handleSelectDiscovery}
              onCloseDiscovery={handleCloseDiscovery}
              onToggleOrbitZoom={handleToggleOrbitZoom}
              onResetView={handleResetMemoriesView}
              onReturnToCake={handleReturnToCake}
              onContinueToLetter={handleContinueToLetter}
            />
          ) : phase === 'letter' ? (
            <LetterExperience
              letterStage={letterStage}
              reducedMotion={reducedMotion}
              onStartOpen={handleStartOpenLetter}
              onResetSeal={handleResetLetterSeal}
              onBackToMemories={handleBackToMemoriesFromLetter}
              onOpenSurprise={handleOpenSurprise}
            />
          ) : (
            <section className="hero-column surprise-column" aria-live="polite">
              <div className="heart-stage-spacer" aria-hidden="true" />

              <motion.p
                className="hero-eyebrow"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: reducedMotion ? 0.2 : 0.45, ease: EASE_OUT_CINEMATIC },
                }}
              >
                {FINAL_SURPRISE_CONTENT.eyebrow}
              </motion.p>

              <motion.div
                key="surprise-card"
                className="hero-content-group"
                initial="initial"
                animate="animate"
              >
                <motion.h1
                  className="hero-headline hero-headline--welcome"
                  variants={makeReveal(0.08, 14)}
                >
                  <span className="headline-accent">{FINAL_SURPRISE_CONTENT.headline}</span>
                </motion.h1>

                <motion.p
                  className="hero-subtitle hero-subtitle--welcome"
                  variants={makeReveal(0.22, 10)}
                >
                  {FINAL_SURPRISE_CONTENT.supportingMessage}
                </motion.p>

                <motion.div
                  className="hero-actions"
                  variants={makeReveal(0.36, 10)}
                >
                  <div className="hero-button-stack">
                    <motion.button
                      type="button"
                      className="universe-btn"
                      onClick={handleCelebrateAgain}
                      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                    >
                      <span>Celebrate Again</span>
                      <span className="btn-glyph" aria-hidden="true">✨</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="universe-btn universe-btn--secondary"
                      onClick={handleRevisitLetter}
                      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                    >
                      <span>Read My Letter Again 💌</span>
                    </motion.button>
                  </div>

                  <div className="cake-subnav-row">
                    <button
                      type="button"
                      className="cake-link-btn"
                      onClick={handleBackToMemoriesFromLetter}
                    >
                      Back to Our Memories
                    </button>
                    <button
                      type="button"
                      className="cake-link-btn"
                      onClick={handleReturnToCake}
                    >
                      Back to Cake
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            </section>
          )}
        </main>

        <CelebrateQuizModal
          open={phase === 'entered' && showCelebrateQuiz}
          reducedMotion={reducedMotion}
          onClose={handleCloseCelebrateQuiz}
          onAnswerYes={handleHeartClick}
          onComplete={handleStartCelebrate}
        />

        {soundtrackState.started ? (
          <button
            type="button"
            className={`music-toggle-pill ${soundtrackState.isMuted ? 'music-toggle-pill--muted' : ''}`}
            onClick={handleToggleMusic}
            aria-label={soundtrackState.isMuted ? 'Unmute romantic music' : 'Mute romantic music'}
            aria-pressed={!soundtrackState.isMuted}
            title={soundtrackState.isMuted ? 'Turn music on' : 'Mute music'}
          >
            <span className="music-toggle-icon" aria-hidden="true">
              {soundtrackState.isMuted ? '🔇' : '♪'}
            </span>
            <span className="music-toggle-label">
              {soundtrackState.isMuted ? 'Muted' : 'Music'}
            </span>
          </button>
        ) : null}
      </div>
    </MotionConfig>
  )
}
