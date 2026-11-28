import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { LETTER_CONTENT } from '../data/letter.js'
import {
  closeEasterEgg,
  getLetterState,
  resetLetterSession,
  setLetterSubStage,
  subscribeLetterState,
  toggleEasterEgg,
} from './letter/letterStore.js'
import './letter/LetterExperience.css'

const EASE_CINEMATIC = [0.22, 1, 0.36, 1]

function getViewportSheetSize() {
  if (typeof window === 'undefined') return { width: 720, height: 540 }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const isDesktop = vw >= 900
  return {
    width: isDesktop
      ? Math.min(760, Math.max(600, Math.round(vw * 0.5)))
      : Math.min(440, Math.max(290, vw - 24)),
    height: isDesktop
      ? Math.min(556, Math.max(400, vh - 190))
      : Math.min(510, Math.max(300, vh - 238)),
  }
}

/**
 * Paragraph-by-paragraph editorial reader mounted exclusively during `subStage === 'reading'`.
 */
function PoriLetterReader({
  sheetSize,
  activeEgg,
  reducedMotion,
  onFinishToFinale,
  onToggleEgg,
}) {
  const paragraphsCount = LETTER_CONTENT.paragraphs.length
  const totalSteps = 1 + paragraphsCount + 3 // greeting + 8 paragraphs + birthdayLine + closing + signature

  // Show greeting + first sentence right away so stationery never looks empty while paragraphs fade in
  const [visibleSteps, setVisibleSteps] = useState(() => (reducedMotion ? totalSteps : Math.min(totalSteps, 2)))
  const [isPaused, setIsPaused] = useState(false)
  const [userScrolled, setUserScrolled] = useState(false)
  const bodyRef = useRef(null)

  const effectiveSteps = reducedMotion ? totalSteps : visibleSteps
  const isComplete = effectiveSteps >= totalSteps

  useEffect(() => {
    if (reducedMotion || isPaused || isComplete) return undefined
    const intervalMs = 640
    const timer = window.setInterval(() => {
      setVisibleSteps((prev) => (prev >= totalSteps ? prev : prev + 1))
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [reducedMotion, isPaused, isComplete, totalSteps])

  useEffect(() => {
    if (userScrolled || !bodyRef.current) return
    const el = bodyRef.current
    if (el.scrollHeight > el.clientHeight + 10) {
      el.scrollTo({
        top: el.scrollHeight - el.clientHeight,
        behavior: reducedMotion ? 'auto' : 'smooth',
      })
    }
  }, [effectiveSteps, userScrolled, reducedMotion])

  const handleScroll = useCallback(() => {
    if (!bodyRef.current || isComplete) return
    const el = bodyRef.current
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 36
    setUserScrolled(!nearBottom)
  }, [isComplete])

  const handleReadWhole = useCallback(() => {
    setVisibleSteps(totalSteps)
    setIsPaused(false)
  }, [totalSteps])

  const handleReplayText = useCallback(() => {
    setUserScrolled(false)
    if (bodyRef.current) bodyRef.current.scrollTop = 0
    if (reducedMotion) {
      setVisibleSteps(totalSteps)
    } else {
      setVisibleSteps(1)
      setIsPaused(false)
    }
  }, [reducedMotion, totalSteps])

  const revealMotion = useCallback(
    (stepIdx) =>
      reducedMotion
        ? { initial: { opacity: 0 }, animate: { opacity: 1, transition: { duration: 0.2 } } }
        : {
            initial: { opacity: 0, y: 8 },
            animate: {
              opacity: 1,
              y: 0,
              transition: { duration: 0.55, delay: stepIdx === 0 ? 0.05 : 0, ease: EASE_CINEMATIC },
            },
          },
    [reducedMotion],
  )

  return (
    <motion.div
      key="pori-reading-sheet"
      className="pori-sheet-anchor"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985, y: 4 }}
      animate={{
        opacity: 1,
        scale: 1,
        y: 0,
        transition: { duration: reducedMotion ? 0.18 : 0.28, ease: EASE_CINEMATIC },
      }}
      exit={{ opacity: 0, transition: { duration: 0.18 } }}
    >
      <article
        className="pori-parchment-card"
        style={{ width: `${sheetSize.width}px`, height: `${sheetSize.height}px` }}
        aria-label="Birthday Love Letter for Pori"
      >
        <div
          ref={bodyRef}
          className="pori-scroll-body"
          onScroll={handleScroll}
          tabIndex={0}
        >
          <p className="pori-stationery-mark" aria-hidden="true">
            ✦ &nbsp; FOR MY PORI &nbsp; ✦
          </p>
          <motion.h2 className="pori-greeting" {...revealMotion(0)}>
            {LETTER_CONTENT.greeting}
          </motion.h2>

          {LETTER_CONTENT.paragraphs.map((text, idx) =>
            effectiveSteps > idx + 1 ? (
              <motion.p key={`p-${idx}`} className="pori-paragraph" {...revealMotion(idx + 1)}>
                {text.split(/(\*[^*]+\*)/g).map((chunk, ci) =>
                  chunk.startsWith('*') && chunk.endsWith('*') && chunk.length > 2 ? (
                    <em key={ci}>{chunk.slice(1, -1)}</em>
                  ) : (
                    chunk
                  ),
                )}
              </motion.p>
            ) : null,
          )}

          {effectiveSteps > 1 + paragraphsCount ? (
            <motion.p className="pori-birthday-bold" {...revealMotion(1 + paragraphsCount)}>
              {LETTER_CONTENT.birthdayLine}
            </motion.p>
          ) : null}

          {effectiveSteps > 2 + paragraphsCount ? (
            <motion.p className="pori-closing" {...revealMotion(2 + paragraphsCount)}>
              {LETTER_CONTENT.closing}
            </motion.p>
          ) : null}

          {effectiveSteps > 3 + paragraphsCount && LETTER_CONTENT.signature ? (
            <motion.p className="pori-signature" {...revealMotion(3 + paragraphsCount)}>
              {LETTER_CONTENT.signature}
            </motion.p>
          ) : null}
        </div>

        <footer className="pori-card-footer">
          <div className="pori-footer-row">
            {!isComplete ? (
              <>
                <button
                  type="button"
                  className="pori-dark-pill"
                  onClick={() => setIsPaused((prev) => !prev)}
                >
                  {isPaused ? 'Resume' : 'Pause'}
                </button>
                <button
                  type="button"
                  className="pori-dark-pill"
                  onClick={handleReadWhole}
                >
                  Read the whole letter
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="pori-dark-pill"
                  onClick={handleReplayText}
                >
                  Replay Text ↺
                </button>
                <button
                  type="button"
                  className="pori-rose-pill"
                  onClick={onFinishToFinale}
                >
                  Finish Reading · Make a Wish 🖤
                </button>
              </>
            )}
          </div>

          <div className="pori-egg-bar" aria-label="Optional cosmic Easter eggs">
            <button
              type="button"
              className={`pori-egg-chip ${activeEgg === 'chocolate' ? 'pori-egg-chip--active' : ''}`}
              aria-pressed={activeEgg === 'chocolate'}
              onClick={() => onToggleEgg('chocolate')}
            >
              🍫 Chocolate World
            </button>
            <button
              type="button"
              className={`pori-egg-chip ${activeEgg === 'icecream' ? 'pori-egg-chip--active' : ''}`}
              aria-pressed={activeEgg === 'icecream'}
              onClick={() => onToggleEgg('icecream')}
            >
              🍦 Ice-Cream Moon
            </button>
          </div>
        </footer>
      </article>
    </motion.div>
  )
}

/**
 * Isolated HTML overlay for Pori's Love Letter scene (`phase === 'letter'`).
 * Coordinates intro, sealed matte-black envelope, paragraph reveal reader,
 * Chocolate & Ice-Cream Easter eggs, letter-local finale, and preserved exits.
 */
export default function LetterExperience({
  letterStage,
  reducedMotion,
  onStartOpen,
  onResetSeal,
  onBackToMemories,
  onOpenSurprise,
}) {
  const [letterState, setLetterState] = useState(getLetterState)
  const [sheetSize, setSheetSize] = useState(getViewportSheetSize)
  const initializedRef = useRef(false)

  useEffect(() => subscribeLetterState(setLetterState), [])

  // Initialize session cleanly on mount based on whether user arrives fresh or returns from Surprise
  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    const startStage = letterStage === 'reading' ? 'reading' : 'intro'
    resetLetterSession(startStage)
  }, [letterStage])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const handleResize = () => setSheetSize(getViewportSheetSize())
    window.addEventListener('resize', handleResize, { passive: true })
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const { subStage, activeEgg } = letterState
  const activeEggData = useMemo(
    () => (activeEgg ? LETTER_CONTENT.easterEggs[activeEgg] ?? null : null),
    [activeEgg],
  )

  const handleOpenEnvelope = useCallback(() => {
    if (subStage !== 'envelope') return
    setLetterSubStage('opening')
    onStartOpen?.()
  }, [subStage, onStartOpen])

  const handleSkipIntro = useCallback(() => {
    setLetterSubStage('envelope')
  }, [])

  const handleReplayScene = useCallback(() => {
    resetLetterSession('intro')
    onResetSeal?.()
  }, [onResetSeal])

  const handleRefoldEnvelope = useCallback(() => {
    resetLetterSession('envelope')
    onResetSeal?.()
  }, [onResetSeal])

  const handleTriggerSurprise = useCallback(() => {
    if (reducedMotion) {
      onOpenSurprise?.()
      return
    }
    setLetterSubStage('finale_incinerate')
  }, [reducedMotion, onOpenSurprise])

  useEffect(() => {
    if (subStage === 'finale_done') {
      setLetterSubStage('finale')
      onOpenSurprise?.()
    }
  }, [subStage, onOpenSurprise])

  return (
    <section className="pori-letter-root" aria-live="polite">
      {/* Top navigation preserving existing Memories back link + local Replay */}
      <header className="pori-letter-topbar">
        <button
          type="button"
          className="pori-nav-btn"
          onClick={onBackToMemories}
        >
          <span aria-hidden="true">←</span>
          <span>Back to Our Memories</span>
        </button>

        {subStage === 'reading' || subStage === 'finale' ? (
          <button
            type="button"
            className="pori-nav-btn"
            onClick={handleRefoldEnvelope}
          >
            <span aria-hidden="true">↺</span>
            <span>Refold Envelope</span>
          </button>
        ) : null}
      </header>

      {/* Substage 1: Pulsing Pink Star Introduction */}
      <AnimatePresence>
        {subStage === 'intro' ? (
          <motion.div
            key="pori-intro-ui"
            className="pori-stage-chrome"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: reducedMotion ? 0.2 : 0.7, delay: reducedMotion ? 0 : 0.22, ease: EASE_CINEMATIC },
            }}
            exit={{ opacity: 0, transition: { duration: 0.28 } }}
          >
            <div className="pori-stage-header">
              <p className="pori-stage-eyebrow">OUR LITTLE UNIVERSE · FOR PORI</p>
              <h1 className="pori-stage-title">{LETTER_CONTENT.introQuote}</h1>
            </div>

            <div className="pori-stage-window" aria-hidden="true" />

            <div className="pori-stage-actions">
              <div className="pori-action-row">
                <button
                  type="button"
                  className="pori-primary-cta"
                  onClick={() => setLetterSubStage('intro_constellation')}
                >
                  <span>Touch the Star ✨</span>
                </button>
                <button
                  type="button"
                  className="pori-nav-btn"
                  onClick={handleSkipIntro}
                >
                  Skip Intro →
                </button>
              </div>
              <p className="pori-hint-text">{LETTER_CONTENT.introHint}</p>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Substage 2: Sealed Matte-Black Envelope UI */}
      <AnimatePresence>
        {subStage === 'envelope' ? (
          <motion.div
            key="pori-envelope-ui"
            className="pori-stage-chrome"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.48, ease: EASE_CINEMATIC } }}
            exit={{ opacity: 0, transition: { duration: 0.24 } }}
          >
            <div className="pori-stage-header">
              <p className="pori-stage-eyebrow">A LETTER IN BLACK VELVET</p>
              <h1 className="pori-stage-title">Sealed with love for you, Pori.</h1>
            </div>

            <div className="pori-stage-window" aria-hidden="true" />

            <div className="pori-stage-actions">
              <button
                type="button"
                className="pori-primary-cta"
                onClick={handleOpenEnvelope}
              >
                <span>{LETTER_CONTENT.openButtonLabel}</span>
              </button>
              <p className="pori-hint-text">Tap the pink heart seal or press Open My Letter</p>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Substage 3: Selectable & Scrollable Personal Letter for Pori */}
      <AnimatePresence>
        {subStage === 'reading' ? (
          <PoriLetterReader
            sheetSize={sheetSize}
            activeEgg={activeEgg}
            reducedMotion={reducedMotion}
            onFinishToFinale={() => setLetterSubStage('finale')}
            onToggleEgg={(id) => toggleEasterEgg(id)}
          />
        ) : null}
      </AnimatePresence>

      {/* Substage 4: Letter-Local Finale featuring 3D Pink Heart & Preserved Surprise Exit */}
      <AnimatePresence>
        {subStage === 'finale' ? (
          <motion.div
            key="pori-finale-ui"
            className="pori-finale-overlay"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: reducedMotion ? 0.2 : 0.65, delay: reducedMotion ? 0 : 0.35, ease: EASE_CINEMATIC },
            }}
            exit={{ opacity: 0, transition: { duration: 0.22 } }}
          >
            <div className="pori-finale-spacer" aria-hidden="true" />
            <div className="pori-finale-card">
              <h1 className="pori-finale-title">{LETTER_CONTENT.finaleTitle}</h1>
              <p className="pori-finale-sub">{LETTER_CONTENT.finaleSubtitle}</p>
              <div className="pori-action-row">
                <button
                  type="button"
                  className="pori-nav-btn"
                  onClick={() => setLetterSubStage('reading')}
                >
                  Read Letter Again
                </button>
                <button
                  type="button"
                  className="pori-nav-btn"
                  onClick={handleReplayScene}
                >
                  Replay Sequence ↺
                </button>
                <button
                  type="button"
                  className="pori-primary-cta"
                  onClick={handleTriggerSurprise}
                >
                  <span>One Last Surprise ❤️</span>
                </button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {subStage === 'finale_incinerate' ? (
          <motion.div
            key="pori-incinerate-stage"
            className="pori-incinerate-stage"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_CINEMATIC } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.25 } }}
          >
            <p className="pori-incinerate-whisper">Every spark leads to you… ✨</p>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Optional Chocolate Planet / Ice-Cream Moon Easter Egg Callout */}
      <AnimatePresence>
        {activeEggData && (subStage === 'reading' || subStage === 'envelope') ? (
          <motion.aside
            key={activeEggData.id}
            className="pori-egg-toast"
            role="status"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.22 } }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.16 } }}
          >
            <div className="pori-egg-toast-head">
              <span className="pori-egg-toast-title">{activeEggData.title}</span>
              <button
                type="button"
                className="pori-egg-toast-close"
                aria-label={`Dismiss ${activeEggData.title}`}
                onClick={() => closeEasterEgg()}
              >
                ✕
              </button>
            </div>
            <p className="pori-egg-toast-msg">{activeEggData.message}</p>
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </section>
  )
}
