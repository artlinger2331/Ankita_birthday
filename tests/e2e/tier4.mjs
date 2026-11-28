import path from 'node:path'
import {
  EXACT_ALL_SLICES_SERVED,
  EXACT_SLICE_MESSAGE,
  assertNoSevereErrors,
  captureCakeSnapshot,
  changedPixelRatio,
  clickByText,
  clickMouse,
  dragMouse,
  dragTouch,
  drawRadialStroke,
  enterCakePhase,
  enterCutMode,
  enterUniverse,
  getLayoutAudit,
  getVisibleText,
  lightAllCandles,
  m2Behavior,
  makeWish,
  performTwoStrokeCut,
  resetCake,
  resetToOpening,
  returnToExplore,
  sleep,
  tapTouch,
} from './helpers.mjs'

export function getTier4Tests() {
  return [
    {
      id: 'T4-01',
      feature: 'DesktopCelebration',
      title: 'Desktop Romantic Birthday Journey (1280x800): Opening -> Heart -> Candles & Wish -> Explore -> Cut -> Orbit Cross-Section',
      run: async ({ session, baseUrl, artifactsDir }) => {
        const shotPath = (name) => (artifactsDir ? path.join(artifactsDir, name) : null)
        await resetToOpening(session, baseUrl, { width: 1280, height: 800, mobile: false })
        await enterUniverse(session)
        await clickMouse(session, Math.round(1280 * 0.68), Math.round(800 * 0.5))
        await sleep(220)
        await enterCakePhase(session)
        await clickByText(session, 'Candle 1')
        await clickByText(session, 'Candle 3')
        await lightAllCandles(session)
        await makeWish(session)

        await clickByText(session, 'Top View')
        await sleep(600)
        await clickByText(session, 'Front View')
        await sleep(600)

        await enterCutMode(session)
        const snapCut0 = await captureCakeSnapshot(session, shotPath('T4-01-before-cut.png'))
        await performTwoStrokeCut(session, snapCut0.bounds, 20, 60)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior(`Desktop journey expected "${EXACT_SLICE_MESSAGE}"`)
        }
        await captureCakeSnapshot(session, shotPath('T4-01-after-cut.png'))

        await returnToExplore(session)
        const explore0 = await captureCakeSnapshot(session)
        await dragMouse(
          session,
          { x: explore0.bounds.cx - 100, y: explore0.bounds.cy },
          { x: explore0.bounds.cx + 100, y: explore0.bounds.cy - 20 },
        )
        await sleep(350)
        const explore1 = await captureCakeSnapshot(session, shotPath('T4-01-cross-section-orbit.png'))
        if (changedPixelRatio(explore0.img, explore1.img, explore0.stageROI) <= 0.03) {
          throw m2Behavior('Post-cut Explore orbit did not move camera')
        }
        assertNoSevereErrors(session, 'T4-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T4-02',
      feature: 'MobileCelebration',
      title: 'Mobile Portrait Touch Journey (390x844): Touch flow, touch-target audit, zero overflow, Cut & Reset',
      run: async ({ session, baseUrl, artifactsDir }) => {
        const shotPath = (name) => (artifactsDir ? path.join(artifactsDir, name) : null)
        await resetToOpening(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        await enterUniverse(session, { touch: true })
        await tapTouch(session, Math.round(390 * 0.5), Math.round(844 * 0.3))
        await sleep(200)
        await enterCakePhase(session, { touch: true })
        await lightAllCandles(session, { touch: true })
        await makeWish(session, { touch: true })

        const exp0 = await captureCakeSnapshot(session)
        await dragTouch(
          session,
          { x: exp0.bounds.cx - 75, y: exp0.bounds.cy },
          { x: exp0.bounds.cx + 75, y: exp0.bounds.cy },
        )
        await sleep(350)

        await enterCutMode(session, { touch: true })
        const audit = await getLayoutAudit(session)
        if (audit.horizontalOverflow) {
          throw m2Behavior('Mobile Cut Mode has horizontal overflow', { audit })
        }
        const badButtons = audit.buttons.filter(
          (b) =>
            b.left < -1 ||
            b.right > audit.vw + 1 ||
            (/cut|return|reset/i.test(b.text) && b.height < 40),
        )
        if (badButtons.length > 0) {
          throw m2Behavior('Mobile interactive buttons clipped or undersized', { badButtons })
        }

        const cut0 = await captureCakeSnapshot(session, shotPath('T4-02-mobile-before-cut.png'))
        await performTwoStrokeCut(session, cut0.bounds, 30, 75, { touch: true })
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Mobile touch two-stroke slice failed')
        }
        await captureCakeSnapshot(session, shotPath('T4-02-mobile-after-cut.png'))
        await returnToExplore(session, { touch: true })
        await resetCake(session, { touch: true })
        assertNoSevereErrors(session, 'T4-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T4-03',
      feature: 'MultiGuestParty',
      title: 'Multi-Guest Party Serving, Overlap Guard & Dynamic Exhaustion -> Reset -> Re-cut',
      run: async ({ session, baseUrl, artifactsDir }) => {
        const shotPath = (name) => (artifactsDir ? path.join(artifactsDir, name) : null)
        await resetToOpening(session, baseUrl, { width: 1280, height: 800, mobile: false })
        await enterUniverse(session)
        await enterCakePhase(session)
        await enterCutMode(session)
        const snap0 = await captureCakeSnapshot(session)

        const firstFour = [
          [15, 60],
          [80, 130],
          [155, 205],
          [225, 275],
        ]
        for (const [a, b] of firstFour) {
          await performTwoStrokeCut(session, snap0.bounds, a, b)
        }
        if ((await getVisibleText(session)).includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('All Slices Served triggered prematurely after 4 cuts while sectors remained')
        }

        const beforeOverlap = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 25, 50)
        const afterOverlap = await captureCakeSnapshot(session)
        if (changedPixelRatio(beforeOverlap.img, afterOverlap.img, snap0.stageROI) > 0.025) {
          throw m2Behavior('Overlap cut 25..50 altered remaining cake')
        }

        for (const [a, b] of [
          [285, 340],
          [342, 12],
          [62, 78],
        ]) {
          if ((await getVisibleText(session)).includes(EXACT_ALL_SLICES_SERVED)) break
          await performTwoStrokeCut(session, snap0.bounds, a, b)
        }
        await captureCakeSnapshot(session, shotPath('T4-03-multi-slice-served.png'))
        if (!(await getVisibleText(session)).includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior(`Expected "${EXACT_ALL_SLICES_SERVED}" after exhausting all cuttable sectors`)
        }

        await resetCake(session)
        await enterCutMode(session)
        const snapFresh = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapFresh.bounds, 20, 65)
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Fresh slice failed after resetting exhausted party cake')
        }
        assertNoSevereErrors(session, 'T4-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T4-04',
      feature: 'ClumsyCutterRecovery',
      title: 'Clumsy Cutter Recovery: invalid taps/outward/off-cake/narrow/wide rejected, then valid slice succeeds',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        await enterCakePhase(session)
        await enterCutMode(session)
        const snap0 = await captureCakeSnapshot(session)

        // 1. Micro-tap
        await dragMouse(
          session,
          { x: snap0.bounds.cx + 40, y: snap0.bounds.cy },
          { x: snap0.bounds.cx + 43, y: snap0.bounds.cy + 3 },
          { steps: 3 },
        )
        // 2. Outward centre-to-edge
        await drawRadialStroke(session, snap0.bounds, 30, { rStartFrac: 0.08, rEndFrac: 0.92 })
        // 3. Off-cake drag
        await dragMouse(
          session,
          { x: Math.max(20, snap0.bounds.cx - snap0.bounds.rx * 1.5), y: snap0.bounds.cy - 60 },
          { x: Math.max(20, snap0.bounds.cx - snap0.bounds.rx * 1.3), y: snap0.bounds.cy - 40 },
          { steps: 8 },
        )
        // 4. Too narrow
        await performTwoStrokeCut(session, snap0.bounds, 95, 99)
        // 5. Too wide
        await performTwoStrokeCut(session, snap0.bounds, 10, 175)

        if ((await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Invalid cutter inputs prematurely produced a slice')
        }

        // Valid recovery cut
        await performTwoStrokeCut(session, snap0.bounds, 120, 165)
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Valid recovery cut failed after invalid attempts')
        }
        assertNoSevereErrors(session, 'T4-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T4-05',
      feature: 'ReducedMotionJourney',
      title: 'Accessibility / Reduced Motion Full Journey (prefers-reduced-motion: reduce)',
      run: async ({ session, baseUrl, artifactsDir }) => {
        const shotPath = (name) => (artifactsDir ? path.join(artifactsDir, name) : null)
        await resetToOpening(session, baseUrl, { reducedMotion: true })
        await enterUniverse(session, { reducedMotion: true })
        await enterCakePhase(session, { reducedMotion: true })
        await lightAllCandles(session, { reducedMotion: true })
        await makeWish(session, { reducedMotion: true })
        await enterCutMode(session, { reducedMotion: true })
        const snap0 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 20, 65, { reducedMotion: true })
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Reduced motion journey slice failed')
        }
        await captureCakeSnapshot(session, shotPath('T4-05-reduced-motion-slice.png'))
        await returnToExplore(session, { reducedMotion: true })
        await resetCake(session, { reducedMotion: true })
        await clickByText(session, 'Return to the Universe')
        await sleep(280)
        assertNoSevereErrors(session, 'T4-05', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T4-06',
      feature: 'CameraAndResetStress',
      title: 'Camera Inspection & Reset Stress Journey: presets, 2 slices, Reset Cake x2, Return & Re-Celebrate',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        await enterCakePhase(session)
        for (const label of ['Front View', 'Top View', 'Zoom In', 'Zoom Out', 'Reset View']) {
          await clickByText(session, label)
          await sleep(280)
        }
        await enterCutMode(session)
        const snap0 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await performTwoStrokeCut(session, snap0.bounds, 130, 175)
        await resetCake(session)
        await enterCutMode(session)
        await performTwoStrokeCut(session, snap0.bounds, 240, 285)
        await resetCake(session)
        await clickByText(session, 'Return to the Universe')
        await sleep(400)
        await enterCakePhase(session)
        const audit = await getLayoutAudit(session)
        if (!audit.webglOk || audit.webglContextLost) {
          throw m2Behavior('WebGL context degraded during camera & reset stress journey', { audit })
        }
        assertNoSevereErrors(session, 'T4-06', 'M2_BEHAVIOR_FAILED')
      },
    },
  ]
}
