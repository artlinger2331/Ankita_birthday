import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import {
  DISCOVERY_STARS,
  MEMORY_CATEGORIES,
  MEMORIES,
} from '../data/memories.js'
import {
  CHAPTER_LABEL_STOPS,
  LITTLE_MOMENTS_SEQUENCE,
  SOLO_SEQUENCE,
  TIMELINE_STOPS,
  WORLD_SEQUENCE,
  getChapterTimelineState,
} from '../utils/memoriesTimeline.js'

gsap.registerPlugin(ScrollTrigger)
// Lenis handles all scroll smoothing — disable GSAP lag-smoothing to prevent double-damp
gsap.ticker.lagSmoothing(0)

const EASE_OUT_CINEMATIC = [0.22, 1, 0.36, 1]

/**
 * Scroll-driven storytelling overlay for Day 3 ("Our Memories").
 * Uses ONE authoritative GSAP ScrollTrigger timeline pinning a stable 100svh
 * cinematic stage over native vertical document scroll, coordinating the 3D scene,
 * parallax depth, single controlled story panel slot, and Final Heart Reveal.
 */
export default function MemoriesExperience({
  selectedMemory,
  selectedMemoryIndex,
  selectedFlipped,
  activeDiscovery,
  discoveredStarIds,
  orbitZoomEnabled,
  reducedMotion,
  onMemoriesScroll,
  onScrollFocusBurst,
  onHeartTransformBurst,
  onSelectMemory,
  onCloseMemory,
  onPrevMemory,
  onNextMemory,
  onToggleFlip,
  onFocusSelectedMemory,
  onSelectDiscovery,
  onCloseDiscovery,
  onToggleOrbitZoom,
  onResetView,
  onReturnToCake,
  onContinueToLetter,
}) {
  const [hasScrolled, setHasScrolled] = useState(false)
  const [activeChapterId, setActiveChapterId] = useState('chapter-our-story')
  const [scrollPhase, setScrollPhase] = useState('arrival')
  const [spotlightId, setSpotlightId] = useState('')
  const [panelInfo, setPanelInfo] = useState({
    visible: false,
    memoryId: null,
    kicker: '',
    heading: '',
    lead: '',
    align: 'right',
    group: null,
    stepIdx: 0,
    stepTotal: 0,
    ctaLabel: 'View in Constellation ✦',
  })

  const rootRef = useRef(null)
  const navRef = useRef(null)
  const pinStageRef = useRef(null)
  const progressFillRef = useRef(null)
  const heroHeaderRef = useRef(null)
  const scrollCueRef = useRef(null)
  const heroBottomRef = useRef(null)
  const panelDockRef = useRef(null)
  const finaleFooterRef = useRef(null)
  const devDebugRef = useRef(null)

  const scrollTriggerRef = useRef(null)
  const masterTlRef = useRef(null)
  const cancelScrollAnimRef = useRef(null)
  const lastSpotlightBurstRef = useRef(null)
  const heartBurstFiredRef = useRef(false)
  const lastNavHeightRef = useRef(0)
  const selectedMemoryRef = useRef(selectedMemory)

  useEffect(() => {
    selectedMemoryRef.current = selectedMemory
  }, [selectedMemory])

  const momentMemories = useMemo(
    () => LITTLE_MOMENTS_SEQUENCE.map((id) => MEMORIES.find((m) => m.id === id)).filter(Boolean),
    [],
  )
  const soloMemories = useMemo(
    () => SOLO_SEQUENCE.map((id) => MEMORIES.find((m) => m.id === id)).filter(Boolean),
    [],
  )
  const worldMemories = useMemo(
    () => WORLD_SEQUENCE.map((id) => MEMORIES.find((m) => m.id === id)).filter(Boolean),
    [],
  )

  const chapters = useMemo(() => {
    const list = [
      { id: 'chapter-our-story', label: 'OUR STORY' },
      { id: 'chapter-little-moments', label: 'LITTLE MOMENTS' },
    ]
    if (soloMemories.length > 0) {
      list.push({ id: 'chapter-her-universe', label: 'HER UNIVERSE' })
    }
    if (worldMemories.length > 0) {
      list.push({ id: 'chapter-our-world', label: 'OUR WORLD' })
    }
    return list
  }, [soloMemories.length, worldMemories.length])

  const activePanelMemory = useMemo(
    () => (panelInfo.memoryId ? MEMORIES.find((m) => m.id === panelInfo.memoryId) ?? null : null),
    [panelInfo.memoryId],
  )

  const activeStepMemories = useMemo(() => {
    if (panelInfo.group === 'moments') return momentMemories
    if (panelInfo.group === 'solo') return soloMemories
    if (panelInfo.group === 'world') return worldMemories
    return []
  }, [momentMemories, panelInfo.group, soloMemories, worldMemories])

  // Direct GSAP onUpdate DOM/ref application (zero React setState on per-frame ticks)
  const applyTimelineProgress = useCallback(
    (rawProgress, scrollTop) => {
      const state = getChapterTimelineState(rawProgress)
      onMemoriesScroll(state.progress, scrollTop, null, state.spotlightId)

      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${state.progress.toFixed(4)})`
      }
      if (heroHeaderRef.current) {
        heroHeaderRef.current.style.opacity = state.heroOpacity.toFixed(4)
        heroHeaderRef.current.style.transform = `translate3d(0, ${state.heroOffsetY.toFixed(2)}px, 0)`
        heroHeaderRef.current.style.pointerEvents = state.heroOpacity > 0.08 ? 'auto' : 'none'
      }
      if (heroBottomRef.current) {
        heroBottomRef.current.style.opacity = state.heroOpacity.toFixed(4)
        heroBottomRef.current.style.transform = `translate3d(0, ${(state.heroOffsetY * -0.45).toFixed(2)}px, 0)`
        heroBottomRef.current.style.pointerEvents = state.heroOpacity > 0.08 ? 'auto' : 'none'
      }
      if (scrollCueRef.current) {
        scrollCueRef.current.style.opacity = state.cueOpacity.toFixed(4)
        scrollCueRef.current.style.pointerEvents = state.cueOpacity > 0.08 ? 'auto' : 'none'
      }
      if (panelDockRef.current) {
        panelDockRef.current.style.opacity = state.panelSlot.opacity.toFixed(4)
        panelDockRef.current.style.transform = `translate3d(0, ${state.panelSlot.yOffset.toFixed(2)}px, 0)`
        panelDockRef.current.style.pointerEvents = state.panelSlot.opacity > 0.12 ? 'auto' : 'none'
      }
      if (finaleFooterRef.current) {
        finaleFooterRef.current.style.opacity = state.finaleFooterOpacity.toFixed(4)
        finaleFooterRef.current.style.transform = `translate3d(0, ${state.finaleFooterY.toFixed(2)}px, 0)`
        finaleFooterRef.current.style.pointerEvents = state.finaleFooterOpacity > 0.2 ? 'auto' : 'none'
      }
      if (TEMP_DEV_SCROLL_DEBUG && devDebugRef.current) {
        const cam = window.__galaxyCamPos || []
        const camStr = cam.length === 3 ? cam.map((n) => Number(n).toFixed(2)).join(',') : '-'
        devDebugRef.current.textContent = `p:${(state.progress * 100).toFixed(1)}% | ${state.phaseKey} | ch:${state.activeChapterId} | id:${state.spotlightId || 'none'} | cam:[${camStr}]`
      }

      setHasScrolled((prev) => {
        const next = scrollTop > 40 || state.progress > 0.015
        return prev === next ? prev : next
      })
      setScrollPhase((prev) => (prev === state.phaseKey ? prev : state.phaseKey))
      setActiveChapterId((prev) => (prev === state.activeChapterId ? prev : state.activeChapterId))
      setSpotlightId((prev) => {
        const next = state.spotlightId || ''
        return prev === next ? prev : next
      })

      setPanelInfo((prev) => {
        const next = state.panelSlot
        if (
          prev.visible === next.visible &&
          prev.memoryId === next.memoryId &&
          prev.align === next.align &&
          prev.group === next.group &&
          prev.stepIdx === next.stepIdx
        ) {
          return prev
        }
        return {
          visible: next.visible,
          memoryId: next.memoryId,
          kicker: next.kicker,
          heading: next.heading,
          lead: next.lead,
          align: next.align,
          group: next.group,
          stepIdx: next.stepIdx,
          stepTotal: next.stepTotal,
          ctaLabel: next.ctaLabel,
        }
      })

      if (state.spotlightId && state.spotlightId !== lastSpotlightBurstRef.current) {
        lastSpotlightBurstRef.current = state.spotlightId
        if (!reducedMotion && !selectedMemoryRef.current && onScrollFocusBurst) {
          onScrollFocusBurst(state.spotlightId)
        }
      } else if (!state.spotlightId) {
        lastSpotlightBurstRef.current = null
      }

      if (
        (state.phaseKey === 'heart-formation' || state.phaseKey === 'finale') &&
        !heartBurstFiredRef.current
      ) {
        heartBurstFiredRef.current = true
        if (!reducedMotion && onHeartTransformBurst) {
          onHeartTransformBurst()
        }
      } else if (state.progress < 0.74) {
        heartBurstFiredRef.current = false
      }
    },
    [onHeartTransformBurst, onMemoriesScroll, onScrollFocusBurst, reducedMotion],
  )

  // Measure fixed nav bar dynamically so content can never clip behind it (only refresh on actual height delta)
  useEffect(() => {
    const syncNavHeight = () => {
      if (!navRef.current || !rootRef.current) return
      const h = Math.ceil(navRef.current.getBoundingClientRect().height)
      if (Math.abs(h - lastNavHeightRef.current) < 2) return
      lastNavHeightRef.current = h
      rootRef.current.style.setProperty('--memories-nav-height', `${h}px`)
      const prevY = window.scrollY || 0
      ScrollTrigger.refresh()
      if (prevY > 0 && Math.abs((window.scrollY || 0) - prevY) > 12) {
        window.scrollTo(0, prevY)
      }
    }

    syncNavHeight()
    let ro = null
    if (typeof ResizeObserver !== 'undefined' && navRef.current) {
      ro = new ResizeObserver(syncNavHeight)
      ro.observe(navRef.current)
    }
    window.addEventListener('resize', syncNavHeight, { passive: true })
    return () => {
      if (ro) ro.disconnect()
      window.removeEventListener('resize', syncNavHeight)
    }
  }, [])

  // Initialize ONE authoritative GSAP ScrollTrigger master timeline for the pinned stage
  useEffect(() => {
    if (!rootRef.current || !pinStageRef.current) return undefined

    const ctx = gsap.context(() => {
      const scrubProxy = { progress: 0 }

      const masterTl = gsap.timeline({ paused: true })
      masterTl
        .addLabel('chapter-our-story', TIMELINE_STOPS.arrival)
        .addLabel('approach', TIMELINE_STOPS.approach)
        .addLabel('chapter-little-moments', TIMELINE_STOPS.firstMemory)
        .addLabel('little-moments-b', TIMELINE_STOPS.littleMomentsB)
        .addLabel('little-moments-c', TIMELINE_STOPS.littleMomentsC)
        .addLabel('chapter-her-universe', TIMELINE_STOPS.herUniverse)
        .addLabel('chapter-our-world', TIMELINE_STOPS.ourWorld)
        .addLabel('heart-formation', TIMELINE_STOPS.heartFormation)
        .addLabel('chapter-finale', TIMELINE_STOPS.finale)
        .to(scrubProxy, { progress: 1, duration: 1, ease: 'none' }, 0)

      masterTlRef.current = masterTl

      const getScrollDistance = () => {
        const vh = Math.max(560, window.innerHeight || 900)
        return Math.round(Math.max(4600, Math.min(7200, vh * 7.0)))
      }

      const st = ScrollTrigger.create({
        trigger: pinStageRef.current,
        start: 'top top',
        end: () => `+=${getScrollDistance()}`,
        pin: true,
        pinSpacing: true,
        anticipatePin: 0,
        scrub: reducedMotion ? true : 0.16,
        markers: TEMP_DEV_SCROLL_DEBUG,
        invalidateOnRefresh: true,
        animation: masterTl,
        onUpdate: (self) => {
          applyTimelineProgress(self.progress, window.scrollY || 0)
        },
        onRefresh: (self) => {
          applyTimelineProgress(self.progress, window.scrollY || 0)
        },
      })

      scrollTriggerRef.current = st
      applyTimelineProgress(st.progress, window.scrollY || 0)
    }, rootRef)

    const onLoadRefresh = () => ScrollTrigger.refresh()
    window.addEventListener('load', onLoadRefresh)

    return () => {
      window.removeEventListener('load', onLoadRefresh)
      if (cancelScrollAnimRef.current) cancelScrollAnimRef.current()
      scrollTriggerRef.current = null
      masterTlRef.current = null
      ctx.revert()
      onMemoriesScroll(0, 0, null, null)
    }
  }, [applyTimelineProgress, onMemoriesScroll, reducedMotion])

  const smoothScrollToY = useCallback(
    (targetY, duration = 680) => {
      if (cancelScrollAnimRef.current) {
        cancelScrollAnimRef.current()
        cancelScrollAnimRef.current = null
      }
      const startY = window.scrollY || document.documentElement.scrollTop || 0
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      const clampedTarget = Math.max(0, Math.min(targetY, maxScroll))
      if (reducedMotion || Math.abs(clampedTarget - startY) <= 4) {
        window.scrollTo({ top: clampedTarget, behavior: 'auto' })
        return
      }

      const startTime = performance.now()
      let rafId = 0
      let cancelled = false
      const cancel = () => {
        cancelled = true
        if (rafId) window.cancelAnimationFrame(rafId)
        window.removeEventListener('wheel', cancel)
        window.removeEventListener('touchstart', cancel)
        if (cancelScrollAnimRef.current === cancel) {
          cancelScrollAnimRef.current = null
        }
      }
      cancelScrollAnimRef.current = cancel
      window.addEventListener('wheel', cancel, { passive: true, once: true })
      window.addEventListener('touchstart', cancel, { passive: true, once: true })

      const step = (now) => {
        if (cancelled) return
        const t = Math.min(1, (now - startTime) / duration)
        const eased = 1 - Math.pow(1 - t, 3)
        window.scrollTo(0, Math.round(startY + (clampedTarget - startY) * eased))
        if (t < 1) {
          rafId = window.requestAnimationFrame(step)
        } else {
          cancel()
        }
      }
      rafId = window.requestAnimationFrame(step)
    },
    [reducedMotion],
  )

  const scrollToTimelineProgress = useCallback(
    (targetProgress, duration = 700) => {
      const clamped = Math.min(1, Math.max(0, targetProgress))
      const st = scrollTriggerRef.current
      if (st) {
        const targetY = st.start + (st.end - st.start) * clamped
        smoothScrollToY(targetY, duration)
        return
      }
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      smoothScrollToY(maxScroll * clamped, duration)
    },
    [smoothScrollToY],
  )

  const scrollToChapter = useCallback(
    (chapterId) => {
      const stop = CHAPTER_LABEL_STOPS[chapterId] ?? 0
      scrollToTimelineProgress(stop, 420)
    },
    [scrollToTimelineProgress],
  )

  const jumpToSubBeat = useCallback(
    (group, idx, total) => {
      if (group === 'moments') {
        const stops = [0.21, 0.38, 0.495]
        scrollToTimelineProgress(stops[idx] ?? 0.21, 480)
        return
      }
      if (group === 'solo') {
        const frac = idx / Math.max(1, total - 1)
        scrollToTimelineProgress(0.565 + frac * (0.67 - 0.565), 460)
        return
      }
      if (group === 'world') {
        const frac = idx / Math.max(1, total - 1)
        scrollToTimelineProgress(0.718 + frac * (0.83 - 0.718), 460)
      }
    },
    [scrollToTimelineProgress],
  )

  const handleBackToTop = useCallback(() => {
    scrollToTimelineProgress(0, 880)
  }, [scrollToTimelineProgress])

  useEffect(() => {
    const onKeyDown = (event) => {
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (event.key === 'Escape') {
        if (activeDiscovery) onCloseDiscovery()
        else if (selectedMemory) onCloseMemory()
      } else if ((event.key === 'f' || event.key === 'F') && selectedMemory) {
        event.preventDefault()
        onToggleFlip()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeDiscovery, selectedMemory, onCloseDiscovery, onCloseMemory, onToggleFlip])

  return (
    <div
      ref={rootRef}
      className="memories-experience"
      data-scroll-phase={scrollPhase}
      data-spotlight-id={spotlightId}
    >
      {/* Fixed navigation bar + single scrubbed progress bar */}
      <nav ref={navRef} className="memories-top-bar" aria-label="Memory chapters">
        <div className="memories-progress-track" aria-hidden="true">
          <div ref={progressFillRef} className="memories-progress-fill" />
        </div>

        <div className="memories-top-inner">
          <button
            type="button"
            className="memories-mini-btn"
            onClick={onReturnToCake}
          >
            ← Back to Cake
          </button>

          <div className="memories-chapter-pills" role="navigation" aria-label="Story chapters">
            {chapters.map((ch) => (
              <button
                key={ch.id}
                type="button"
                className={`memories-chapter-pill ${activeChapterId === ch.id ? 'memories-chapter-pill--active' : ''}`}
                aria-current={activeChapterId === ch.id ? 'location' : undefined}
                onClick={() => scrollToChapter(ch.id)}
              >
                {ch.label}
              </button>
            ))}
          </div>

          <div className="memories-top-tools">
            <button
              type="button"
              className={`memories-mini-btn ${orbitZoomEnabled ? 'memories-mini-btn--active' : ''}`}
              aria-pressed={orbitZoomEnabled}
              onClick={onToggleOrbitZoom}
            >
              3D Orbit
            </button>
            <button
              type="button"
              className="memories-mini-btn"
              onClick={onResetView}
            >
              Reset View
            </button>
          </div>
        </div>
      </nav>

      {/* Restrained margin corner star accents */}
      <span className="memories-corner-star memories-corner-star--tl" aria-hidden="true">✦</span>
      <span className="memories-corner-star memories-corner-star--tr" aria-hidden="true">✦</span>

      {/* SINGLE PINNED CINEMATIC MEMORY STAGE (GSAP ScrollTrigger pin) */}
      <section
        ref={pinStageRef}
        id="memories-cinematic-stage"
        className="memories-pinned-stage"
        aria-label="Our Little Universe memories timeline"
      >
        <div className="memories-stage-safe">
          {/* LAYER A: Arrival Header & Secret Stars (0-12%) */}
          <header ref={heroHeaderRef} className="memories-header memories-hero-layer">
            <div className="memories-chapter-row" aria-label="Chapter 3 of 4">
              <span className="memories-chapter-label">CHAPTER 03 · OUR STORY</span>
              <span className="memories-chapter-dots" aria-hidden="true">
                <span className="memories-chapter-dot" />
                <span className="memories-chapter-dot" />
                <span className="memories-chapter-dot memories-chapter-dot--active" />
                <span className="memories-chapter-dot" />
              </span>
            </div>
            <p className="hero-eyebrow memories-eyebrow">
              OUR STORY, WRITTEN IN THE STARS
            </p>
            <h1 id="memories-hero-title" className="memories-headline">
              Little pieces of us.
            </h1>
            <p className="memories-subtitle">
              Every photograph holds a moment. Every moment has a story I want to keep.
            </p>
          </header>

          {/* LAYER B: Single Controlled Story Panel Slot beside open 3D focal window (27-80%) */}
          <div
            className={`story-slot-layout ${panelInfo.align === 'left' ? 'story-slot-layout--left' : 'story-slot-layout--right'}`}
          >
            <div className="chapter-stage-window" aria-hidden="true" />

            <div ref={panelDockRef} className="story-stage-dock">
              {panelInfo.visible && activePanelMemory ? (
                <article
                  key={`slot-${activePanelMemory.id}`}
                  className="chapter-story-panel"
                  aria-live="polite"
                >
                  <div className="chapter-panel-head">
                    <p
                      className={`memories-section-kicker ${panelInfo.group === 'solo' ? 'memories-section-kicker--rose' : ''}`}
                    >
                      {panelInfo.kicker}
                    </p>
                    <h2 className="chapter-panel-heading">{panelInfo.heading}</h2>
                    {panelInfo.lead ? (
                      <p className="chapter-panel-lead">{panelInfo.lead}</p>
                    ) : null}
                  </div>

                  <div className="chapter-panel-divider" aria-hidden="true" />

                  <div className="chapter-panel-copy">
                    {activePanelMemory.date ? (
                      <p className="moment-story-date">{activePanelMemory.date}</p>
                    ) : null}
                    <h3 className="chapter-panel-title">{activePanelMemory.title}</h3>
                    {activePanelMemory.caption ? (
                      <p className="chapter-panel-caption">{activePanelMemory.caption}</p>
                    ) : null}
                    <p className="chapter-panel-text">{activePanelMemory.text}</p>
                  </div>

                  <div className="chapter-panel-footer">
                    <div className="chapter-switcher" role="tablist" aria-label="Chapter memories">
                      {activeStepMemories.map((m, idx) => (
                        <button
                          key={m.id}
                          type="button"
                          role="tab"
                          aria-selected={idx === panelInfo.stepIdx}
                          className={`chapter-step-pill ${idx === panelInfo.stepIdx ? 'chapter-step-pill--active' : ''}`}
                          onClick={() =>
                            jumpToSubBeat(panelInfo.group, idx, activeStepMemories.length)
                          }
                        >
                          {idx + 1}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="memories-inline-btn"
                      onClick={() => onSelectMemory(activePanelMemory.id)}
                    >
                      {panelInfo.ctaLabel}
                    </button>
                  </div>
                </article>
              ) : null}
            </div>
          </div>

          {/* Arrival Footer Controls (fades upward gracefully on first scroll) */}
          <div ref={heroBottomRef} className="memories-hero-bottom memories-hero-bottom--pinned">
            {!selectedMemory ? (
              <p className="memories-hint">
                Choose a star and discover one of our memories.
              </p>
            ) : null}

            <div
              className="memories-secret-row memories-secret-row--compact"
              aria-label="Optional secret star notes"
            >
              <span className="memories-secret-label">
                Secret Stars ({discoveredStarIds.length}/{DISCOVERY_STARS.length}):
              </span>
              {DISCOVERY_STARS.map((star, idx) => {
                const isOpen = activeDiscovery?.id === star.id
                const isFound = discoveredStarIds.includes(star.id)
                return (
                  <button
                    key={star.id}
                    type="button"
                    className={`memories-secret-pill ${isOpen ? 'memories-secret-pill--active' : ''} ${isFound ? 'memories-secret-pill--found' : ''}`}
                    aria-pressed={isOpen}
                    aria-label={`Open ${star.label}`}
                    onClick={() => onSelectDiscovery(star.id)}
                  >
                    ✦ Star {idx + 1}
                  </button>
                )
              })}
            </div>

            <button
              ref={scrollCueRef}
              type="button"
              className="memories-scroll-cue"
              aria-hidden={hasScrolled}
              tabIndex={hasScrolled ? -1 : 0}
              onClick={() => scrollToChapter('chapter-little-moments')}
            >
              <span>SCROLL TO EXPLORE OUR STORY</span>
              <span className="memories-scroll-arrow" aria-hidden="true">↓</span>
            </button>
          </div>

          {/* LAYER C: Final Heart Composition Reveal (92-100%) */}
          <footer ref={finaleFooterRef} className="memories-final-footer memories-final-footer--pinned">
            <p className="memories-finale-quote">
              Every little piece of my universe leads back to you.
            </p>

            <div className="memories-actions">
              <button
                type="button"
                className="memories-control-btn"
                onClick={handleBackToTop}
              >
                Back to Top ↑
              </button>
              <button
                type="button"
                className="memories-control-btn"
                onClick={onResetView}
              >
                Reset View
              </button>
              <button
                type="button"
                className="memories-control-btn"
                onClick={onReturnToCake}
              >
                Back to Cake
              </button>
              <button
                type="button"
                className="universe-btn memories-btn"
                onClick={onContinueToLetter}
              >
                <span>Continue to My Letter →</span>
              </button>
            </div>
          </footer>
        </div>
      </section>

      {/* Floating Memory Detail Panel (only opened on explicit selection) */}
      {TEMP_DEV_SCROLL_DEBUG ? (
        <div ref={devDebugRef} className="dev-scroll-debug-badge" aria-hidden="true">
          p:0.0%
        </div>
      ) : null}
      <AnimatePresence>
        {selectedMemory ? (
          <motion.aside
            key="memory-detail-panel"
            className="memory-detail-panel memory-detail-panel--floating"
            aria-label={`Memory: ${selectedMemory.title}`}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: reducedMotion ? 0.14 : 0.24, ease: EASE_OUT_CINEMATIC },
            }}
            exit={{
              opacity: 0,
              y: 8,
              transition: { duration: 0.14, ease: EASE_OUT_CINEMATIC },
            }}
          >
            <div className="memory-panel-topbar">
              <div className="memory-panel-actions-left">
                <button
                  type="button"
                  className="memories-mini-btn"
                  onClick={onFocusSelectedMemory}
                >
                  Focus in 3D ✦
                </button>
                <button
                  type="button"
                  className={`memories-mini-btn ${selectedFlipped ? 'memories-mini-btn--active' : ''}`}
                  aria-pressed={selectedFlipped}
                  onClick={onToggleFlip}
                >
                  {selectedFlipped ? 'Return to photograph' : 'Turn over to read the memory'}
                </button>
              </div>
              <button
                type="button"
                className="memory-panel-close"
                aria-label="Close memory details"
                onClick={onCloseMemory}
              >
                ✕
              </button>
            </div>

            <div className="memory-panel-photo-wrap">
              <img
                src={encodeURI(selectedMemory.image)}
                alt={selectedMemory.title}
                className="memory-panel-photo"
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            </div>

            <div className="memory-panel-body">
              <p className="memory-panel-date">
                {selectedMemory.date || MEMORY_CATEGORIES[selectedMemory.category]}
              </p>
              <h2 className="memory-panel-title">{selectedMemory.title}</h2>
              {selectedMemory.caption ? (
                <p className="memory-panel-caption">{selectedMemory.caption}</p>
              ) : null}
              <p className="memory-panel-text">{selectedMemory.text}</p>

              <div className="memory-panel-nav">
                <button
                  type="button"
                  className="camera-tool-btn memory-nav-btn"
                  onClick={onPrevMemory}
                >
                  ← Previous Memory
                </button>
                <span className="memory-panel-counter">
                  {selectedMemoryIndex + 1} / {MEMORIES.length}
                </span>
                <button
                  type="button"
                  className="camera-tool-btn memory-nav-btn"
                  onClick={onNextMemory}
                >
                  Next Memory →
                </button>
              </div>
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>

      {/* Optional Discovery Star Toast */}
      <AnimatePresence>
        {activeDiscovery ? (
          <motion.div
            key={activeDiscovery.id}
            className="discovery-toast"
            role="status"
            aria-live="polite"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.28 } }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.18 } }}
          >
            <div className="discovery-toast-header">
              <span className="discovery-toast-label">✦ {activeDiscovery.label}</span>
              <button
                type="button"
                className="discovery-toast-close"
                aria-label="Dismiss star note"
                onClick={onCloseDiscovery}
              >
                ✕
              </button>
            </div>
            <p className="discovery-toast-msg">{activeDiscovery.message}</p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
