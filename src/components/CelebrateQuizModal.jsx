import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'

const QUIZ_QUESTIONS = [
  'Do you love Pritam?',
  'Will you go on a dinner date with me?',
  'Do you like my hair?',
  'Will you go on a Movie date again?',
  'Do you wanna play football with me?',
]

const EASE_CINEMATIC = [0.22, 1, 0.36, 1]

function CelebrateQuizDialog({
  reducedMotion,
  onClose,
  onAnswerYes,
  onComplete,
}) {
  const [questionIndex, setQuestionIndex] = useState(0)
  const [showingWrongAnswer, setShowingWrongAnswer] = useState(false)
  const retryTimerRef = useRef(null)

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      clearRetryTimer()
    }
  }, [onClose, clearRetryTimer])

  const handleChooseNo = useCallback(() => {
    if (showingWrongAnswer) return
    clearRetryTimer()
    setShowingWrongAnswer(true)
    retryTimerRef.current = setTimeout(() => {
      setShowingWrongAnswer(false)
      retryTimerRef.current = null
    }, reducedMotion ? 650 : 1150)
  }, [showingWrongAnswer, clearRetryTimer, reducedMotion])

  const handleRetryNow = useCallback(() => {
    clearRetryTimer()
    setShowingWrongAnswer(false)
  }, [clearRetryTimer])

  const handleChooseYes = useCallback(() => {
    if (showingWrongAnswer) return
    clearRetryTimer()
    onAnswerYes?.()

    if (questionIndex + 1 >= QUIZ_QUESTIONS.length) {
      onComplete?.()
      return
    }
    setQuestionIndex((prev) => prev + 1)
  }, [showingWrongAnswer, clearRetryTimer, onAnswerYes, questionIndex, onComplete])

  const currentQuestion = QUIZ_QUESTIONS[questionIndex]

  return (
    <motion.div
      key="celebrate-quiz-backdrop"
      className="celebrate-quiz-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reducedMotion ? 0.15 : 0.28 } }}
      exit={{ opacity: 0, transition: { duration: reducedMotion ? 0.12 : 0.22 } }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="celebrate-quiz-heading"
        className="celebrate-quiz-panel"
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 18 }}
        animate={
          reducedMotion
            ? { opacity: 1, transition: { duration: 0.18 } }
            : { opacity: 1, scale: 1, y: 0, transition: { duration: 0.36, ease: EASE_CINEMATIC } }
        }
        exit={
          reducedMotion
            ? { opacity: 0, transition: { duration: 0.14 } }
            : { opacity: 0, scale: 0.96, y: 10, transition: { duration: 0.2, ease: EASE_CINEMATIC } }
        }
      >
        <div className="celebrate-quiz-topbar">
          <span className="celebrate-quiz-step">
            Question {questionIndex + 1} of {QUIZ_QUESTIONS.length}
          </span>
          <button
            type="button"
            className="celebrate-quiz-close"
            onClick={onClose}
            aria-label="Close questions panel"
          >
            ×
          </button>
        </div>

        <div className="celebrate-quiz-dots" aria-hidden="true">
          {QUIZ_QUESTIONS.map((q, idx) => (
            <span
              key={q}
              className={[
                'celebrate-quiz-dot',
                idx < questionIndex ? 'celebrate-quiz-dot--done' : '',
                idx === questionIndex ? 'celebrate-quiz-dot--active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {showingWrongAnswer ? (
            <motion.div
              key={`wrong-${questionIndex}`}
              className="celebrate-quiz-body celebrate-quiz-body--wrong"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -8 }}
              animate={
                reducedMotion
                  ? { opacity: 1, transition: { duration: 0.15 } }
                  : { opacity: 1, x: [0, -7, 7, -4, 4, 0], transition: { duration: 0.34 } }
              }
              exit={{ opacity: 0, transition: { duration: 0.16 } }}
            >
              <p className="celebrate-quiz-wrong-icon" aria-hidden="true">
                💔
              </p>
              <h2 id="celebrate-quiz-heading" className="celebrate-quiz-question celebrate-quiz-question--wrong">
                Wrong answer, try again!
              </h2>
              <p className="celebrate-quiz-hint">Bringing the question back…</p>
              <button
                type="button"
                className="cake-link-btn celebrate-quiz-retry-btn"
                onClick={handleRetryNow}
              >
                Try Again
              </button>
            </motion.div>
          ) : (
            <motion.div
              key={`question-${questionIndex}`}
              className="celebrate-quiz-body"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { duration: reducedMotion ? 0.15 : 0.28, ease: EASE_CINEMATIC } }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, transition: { duration: 0.16 } }}
            >
              <h2 id="celebrate-quiz-heading" className="celebrate-quiz-question">
                {currentQuestion}
              </h2>

              <div className="celebrate-quiz-actions">
                <motion.button
                  type="button"
                  className="universe-btn celebrate-quiz-btn"
                  onClick={handleChooseYes}
                  whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                >
                  <span>Yes</span>
                  <span className="btn-glyph" aria-hidden="true">
                    ❤️
                  </span>
                </motion.button>
                <motion.button
                  type="button"
                  className="universe-btn universe-btn--secondary celebrate-quiz-btn"
                  onClick={handleChooseNo}
                  whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                >
                  <span>No</span>
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>
    </motion.div>
  )
}

/**
 * Sequential Yes/No quiz gate shown when clicking "Let's Celebrate Your Birthday".
 * Answering "No" displays a retry message before re-showing the current question;
 * answering "Yes" to all five unlocks the 3D birthday cake scene.
 */
export default function CelebrateQuizModal({
  open,
  reducedMotion,
  onClose,
  onAnswerYes,
  onComplete,
}) {
  return (
    <AnimatePresence>
      {open ? (
        <CelebrateQuizDialog
          key="celebrate-quiz-dialog"
          reducedMotion={reducedMotion}
          onClose={onClose}
          onAnswerYes={onAnswerYes}
          onComplete={onComplete}
        />
      ) : null}
    </AnimatePresence>
  )
}
