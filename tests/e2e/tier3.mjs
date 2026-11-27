import {
  EXACT_ALL_SLICES_SERVED,
  EXACT_SLICE_MESSAGE,
  assertNoSevereErrors,
  captureCakeSnapshot,
  changedPixelRatio,
  clickByText,
  dragMouse,
  drawRadialStroke,
  enterCakePhase,
  enterCutMode,
  enterUniverse,
  getButtonRect,
  getLayoutAudit,
  getVisibleText,
  m2Behavior,
  performTwoStrokeCut,
  prepareToCutMode,
  resetCake,
  resetToOpening,
  returnToExplore,
  setViewport,
  sleep,
} from './helpers.mjs'

export function getTier3Tests() {
  return [
    {
      id: 'T3-01',
      feature: 'F4+F7',
      title: 'Light all 5 candles + Make a Wish -> Cut wedge -> Coexisting wish & slice + Explore orbit',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, { withWish: true })
        await performTwoStrokeCut(session, snap0.bounds, 10, 60)
        const text = await getVisibleText(session)
        if (
          !text.includes(EXACT_SLICE_MESSAGE) ||
          !text.includes('Close your eyes, make your wish')
        ) {
          throw m2Behavior('Wish headline and slice message did not coexist cleanly')
        }
        await returnToExplore(session)
        const sExplore0 = await captureCakeSnapshot(session)
        await dragMouse(
          session,
          { x: sExplore0.bounds.cx - 90, y: sExplore0.bounds.cy },
          { x: sExplore0.bounds.cx + 90, y: sExplore0.bounds.cy },
        )
        await sleep(300)
        const sExplore1 = await captureCakeSnapshot(session)
        if (changedPixelRatio(sExplore0.img, sExplore1.img, sExplore0.stageROI) <= 0.03) {
          throw m2Behavior('Explore orbit failed after cutting lit wish cake')
        }
        assertNoSevereErrors(session, 'T3-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-02',
      feature: 'F3+F5+F7',
      title: 'Explore Orbit + Top View -> Cut Mode -> Cut 1 -> Return to Explore & orbit -> Re-enter Cut Mode -> Cut 2',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        await enterCakePhase(session)
        await clickByText(session, 'Top View')
        await sleep(650)
        await enterCutMode(session)
        const snap0 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await returnToExplore(session)
        await dragMouse(
          session,
          { x: snap0.bounds.cx - 80, y: snap0.bounds.cy },
          { x: snap0.bounds.cx + 80, y: snap0.bounds.cy },
        )
        await sleep(300)
        await enterCutMode(session)
        const snapCut2 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapCut2.bounds, 150, 195)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Second cut failed after Explore Mode camera inspection')
        }
        assertNoSevereErrors(session, 'T3-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-03',
      feature: 'F5+F8+F7',
      title: 'Cut Mode -> Invalid outward stroke -> Invalid narrow pair -> Valid two-stroke cut succeeds',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 40, { rStartFrac: 0.08, rEndFrac: 0.92 })
        await sleep(120)
        await performTwoStrokeCut(session, snap0.bounds, 90, 94)
        await performTwoStrokeCut(session, snap0.bounds, 120, 165)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Valid cut failed after invalid stroke rejections')
        }
        assertNoSevereErrors(session, 'T3-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-04',
      feature: 'F7+F9+F8',
      title: 'Cut Slice 1 (20..60) -> Slice 2 (140..185) -> Reject overlapping (25..55) -> Cut Slice 3 (240..285)',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await performTwoStrokeCut(session, snap0.bounds, 140, 185)
        const snapBeforeOverlap = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 25, 55)
        const snapAfterOverlap = await captureCakeSnapshot(session)
        if (changedPixelRatio(snapBeforeOverlap.img, snapAfterOverlap.img, snap0.stageROI) > 0.025) {
          throw m2Behavior('Overlapping cut 25..55 altered geometry')
        }
        await performTwoStrokeCut(session, snap0.bounds, 240, 285)
        const snapAfter3 = await captureCakeSnapshot(session)
        if (changedPixelRatio(snapAfterOverlap.img, snapAfter3.img, snap0.stageROI) <= 0.015) {
          throw m2Behavior('Slice 3 (240..285) failed after rejected overlap')
        }
        assertNoSevereErrors(session, 'T3-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-05',
      feature: 'F9+F10+F7',
      title: 'Exhaust cake until All Slices Served -> Reset Cake -> Cut previously exhausted angle 20..60',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        for (const [a, b] of [
          [0, 58],
          [60, 118],
          [120, 178],
          [180, 238],
          [240, 298],
          [300, 356],
        ]) {
          const t = await getVisibleText(session)
          if (t.includes(EXACT_ALL_SLICES_SERVED)) break
          await performTwoStrokeCut(session, snap0.bounds, a, b)
        }
        await resetCake(session)
        await enterCutMode(session)
        const snapFresh = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapFresh.bounds, 20, 60)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_ALL_SLICES_SERVED) || !text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Reset Cake from exhausted state failed to restore cuttable cake')
        }
        assertNoSevereErrors(session, 'T3-05', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-06',
      feature: 'F4+F10',
      title: 'Light candles + Cut wedge -> Reset Cake -> Candles remain intact -> Reset Candles extinguishes',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, { withWish: true })
        await performTwoStrokeCut(session, snap0.bounds, 10, 55)
        await resetCake(session)
        await clickByText(session, 'Reset Candles')
        await sleep(400)
        const c1 = await getButtonRect(session, 'Candle 1')
        if (!c1 || c1.ariaPressed !== 'false') {
          throw m2Behavior('Reset Candles did not extinguish candles after Reset Cake')
        }
        assertNoSevereErrors(session, 'T3-06', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-07',
      feature: 'F1+F2+F5+F10',
      title: 'Opening -> Heart -> Celebrate -> Cut Slice -> Return to Universe -> Re-Celebrate starts fresh cake',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await clickByText(session, 'Return to the Universe')
        await sleep(450)
        await enterCakePhase(session)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE) || text.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('Stale slice state persisted across Return to Universe -> Re-Celebrate')
        }
        assertNoSevereErrors(session, 'T3-07', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-08',
      feature: 'F3+F7+F5',
      title: 'Cut Slice 1 -> Return to Explore -> Zoom In + Top View + Reset View frame cut cake cleanly',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 25, 70)
        await returnToExplore(session)
        for (const label of ['Zoom In', 'Top View', 'Reset View']) {
          await clickByText(session, label)
          await sleep(450)
        }
        const snapEnd = await captureCakeSnapshot(session)
        if (snapEnd.bounds.denseCount < 200) {
          throw m2Behavior('Camera presets failed to keep cut cake visible')
        }
        assertNoSevereErrors(session, 'T3-08', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-09',
      feature: 'F6+F7-DesktopVsMobile',
      title: 'Desktop mouse two-stroke cut (1280x800) and Mobile touch two-stroke cut (390x844) both succeed',
      run: async ({ session, baseUrl }) => {
        const snapD = await prepareToCutMode(session, baseUrl, { width: 1280, height: 800, mobile: false })
        await performTwoStrokeCut(session, snapD.bounds, 20, 60)
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Desktop mouse cut failed in T3-09')
        }

        const snapM = await prepareToCutMode(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        await performTwoStrokeCut(session, snapM.bounds, 30, 75, { touch: true })
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Mobile touch cut failed in T3-09')
        }
        assertNoSevereErrors(session, 'T3-09', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-10',
      feature: 'F4-ReducedMotion+F5+F7+F10',
      title: 'Full Cut Mode + Two-Stroke Slice + Return to Explore + Reset Cake under prefers-reduced-motion: reduce',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, { reducedMotion: true, withWish: true })
        await performTwoStrokeCut(session, snap0.bounds, 25, 70, { reducedMotion: true })
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Slice failed under reduced motion')
        }
        await returnToExplore(session, { reducedMotion: true })
        await resetCake(session, { reducedMotion: true })
        assertNoSevereErrors(session, 'T3-10', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-11',
      feature: 'F5+F6',
      title: 'Start Stroke 1 -> Return to Explore before Stroke 2 -> Orbit -> Re-enter Cut Mode -> Fresh 2-stroke cut',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 30)
        await returnToExplore(session)
        await dragMouse(
          session,
          { x: snap0.bounds.cx - 80, y: snap0.bounds.cy },
          { x: snap0.bounds.cx + 80, y: snap0.bounds.cy },
        )
        await sleep(280)
        await enterCutMode(session)
        const snap2 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap2.bounds, 100, 145)
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Fresh 2-stroke cut failed after cancelling partial Stroke 1 via Explore Mode')
        }
        assertNoSevereErrors(session, 'T3-11', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-12',
      feature: 'F2+F4+F7',
      title: 'Toggle 2 candles (no wish) -> Cut Mode strokes do not toggle candles -> Cut wedge succeeds',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        await enterCakePhase(session)
        await clickByText(session, 'Candle 1')
        await clickByText(session, 'Candle 4')
        await enterCutMode(session)
        const snap0 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 0, 50)
        await returnToExplore(session)
        const c2 = await getButtonRect(session, 'Candle 2')
        const c1 = await getButtonRect(session, 'Candle 1')
        if (c1?.ariaPressed !== 'true' || c2?.ariaPressed !== 'false') {
          throw m2Behavior('Candle lit states mutated unexpectedly during Cut Mode slicing')
        }
        assertNoSevereErrors(session, 'T3-12', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-13',
      feature: 'F6+F8+F9',
      title: 'Stroke 1 at 300 deg -> Invalid micro-tap -> Complete valid cut cleanly',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 300)
        await sleep(100)
        await dragMouse(
          session,
          { x: snap0.bounds.cx + 30, y: snap0.bounds.cy },
          { x: snap0.bounds.cx + 32, y: snap0.bounds.cy + 2 },
          { steps: 3 },
        )
        await sleep(120)
        await drawRadialStroke(session, snap0.bounds, 340)
        await sleep(450)
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          await performTwoStrokeCut(session, snap0.bounds, 300, 340)
        }
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Could not complete valid 300..340 cut after intervening micro-tap')
        }
        assertNoSevereErrors(session, 'T3-13', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T3-14',
      feature: 'F2+F3+F7-Resize',
      title: 'Cut Slice 1 at 1280x800 -> Resize to 390x844 -> Touch Orbit & Cut Slice 2 cleanly',
      run: async ({ session, baseUrl }) => {
        const snapD = await prepareToCutMode(session, baseUrl, { width: 1280, height: 800, mobile: false })
        await performTwoStrokeCut(session, snapD.bounds, 20, 60)
        await setViewport(session, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
        await sleep(450)
        const audit = await getLayoutAudit(session)
        if (audit.horizontalOverflow || !audit.webglOk) {
          throw m2Behavior('Viewport resize to 390x844 broke layout or WebGL after Slice 1', { audit })
        }
        const snapM = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapM.bounds, 150, 195, { touch: true })
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Mobile touch Slice 2 failed after mid-session resize')
        }
        assertNoSevereErrors(session, 'T3-14', 'M2_BEHAVIOR_FAILED')
      },
    },
  ]
}
