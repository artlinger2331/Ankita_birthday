import {
  EXACT_ALL_SLICES_SERVED,
  EXACT_CUT_PROMPT,
  EXACT_RESET_CAKE,
  EXACT_RETURN_TO_EXPLORE,
  EXACT_SLICE_MESSAGE,
  assertNoSevereErrors,
  captureCakeSnapshot,
  changedPixelRatio,
  clickByText,
  clickMouse,
  colorVarianceStats,
  dragMouse,
  dragTouch,
  ensureCakeExplore,
  enterCakePhase,
  enterCutMode,
  enterUniverse,
  getButtonRect,
  getLayoutAudit,
  getVisibleText,
  lightAllCandles,
  m2Behavior,
  makeWish,
  moveMouse,
  performTwoStrokeCut,
  prepareToCutMode,
  r1Error,
  resetCake,
  resetToOpening,
  returnToExplore,
  setViewport,
  sleep,
  tapTouch,
  wheelZoom,
  drawRadialStroke,
} from './helpers.mjs'

async function goFreshCakeExplore(session, baseUrl, opts = {}) {
  await ensureCakeExplore(session, baseUrl, opts)
}

export function getTier2Tests() {
  return [
    // ================= F1 Boundary Cases =================
    {
      id: 'T2-F1-01',
      feature: 'F1',
      title: 'Rapid double-click on "Enter Your Universe" transitions cleanly without errors',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        const btn = await getButtonRect(session, 'Enter Your Universe')
        await clickMouse(session, btn.cx, btn.cy)
        await clickMouse(session, btn.cx, btn.cy)
        await sleep(500)
        const text = await getVisibleText(session)
        if (!text.includes('This little universe was made just for you.')) {
          throw r1Error('Rapid double-click broke transition to entered scene')
        }
        assertNoSevereErrors(session, 'T2-F1-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F1-02',
      feature: 'F1',
      title: 'Enter -> Return to beginning -> Re-Enter cycle preserves layout and WebGL canvas',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        await clickByText(session, 'Return to the beginning')
        await sleep(450)
        await enterUniverse(session)
        const audit = await getLayoutAudit(session)
        if (audit.canvasCount !== 1 || !audit.webglOk) {
          throw r1Error('Canvas state degraded across Enter->Return->Re-Enter cycle', { audit })
        }
        assertNoSevereErrors(session, 'T2-F1-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F1-03',
      feature: 'F1',
      title: 'Heart click during entry transition settles without exceptions',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await clickByText(session, 'Enter Your Universe')
        await sleep(60)
        await clickMouse(session, Math.round(1280 * 0.68), Math.round(800 * 0.5))
        await sleep(450)
        const text = await getVisibleText(session)
        if (!text.includes('This little universe was made just for you.')) {
          throw r1Error('Entered phase broken after mid-transition heart click')
        }
        assertNoSevereErrors(session, 'T2-F1-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F1-04',
      feature: 'F1',
      title: 'Narrow mobile viewport (360x640) renders Opening & Entered with zero horizontal overflow',
      run: async ({ session, baseUrl }) => {
        const a0 = await resetToOpening(session, baseUrl, {
          width: 360,
          height: 640,
          deviceScaleFactor: 2,
          mobile: true,
        })
        if (a0.horizontalOverflow) {
          throw r1Error('Horizontal overflow on 360x640 opening scene', { a0 })
        }
        await enterUniverse(session, { touch: true })
        const a1 = await getLayoutAudit(session)
        if (a1.horizontalOverflow) {
          throw r1Error('Horizontal overflow on 360x640 entered scene', { a1 })
        }
        assertNoSevereErrors(session, 'T2-F1-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F1-05',
      feature: 'F1',
      title: 'prefers-reduced-motion: reduce completes Opening -> Entered -> Celebrate rapidly',
      run: async ({ session, baseUrl }) => {
        const audit = await resetToOpening(session, baseUrl, { reducedMotion: true })
        if (!audit.reducedMotionMatches) {
          throw r1Error('prefers-reduced-motion: reduce media emulation did not take effect')
        }
        await enterUniverse(session, { reducedMotion: true })
        await enterCakePhase(session, { reducedMotion: true })
        assertNoSevereErrors(session, 'T2-F1-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F2 Boundary Cases =================
    {
      id: 'T2-F2-01',
      feature: 'F2',
      title: 'Celebrate -> Return to Universe -> Re-Celebrate resets candles and wish cleanly',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await lightAllCandles(session)
        await makeWish(session)
        await clickByText(session, 'Return to the Universe')
        await sleep(450)
        await enterCakePhase(session)
        const text = await getVisibleText(session)
        if (!text.includes('Make a wish, birthday girl.')) {
          throw r1Error('Re-entering cake phase did not reset wish state')
        }
        assertNoSevereErrors(session, 'T2-F2-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F2-02',
      feature: 'F2',
      title: 'Viewport resize mid-cake phase (1280x800 -> 390x844) adapts without overflow',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await setViewport(session, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
        await sleep(450)
        const audit = await getLayoutAudit(session)
        if (audit.horizontalOverflow || !audit.webglOk) {
          throw r1Error('Cake layout broke after resize to 390x844', { audit })
        }
        assertNoSevereErrors(session, 'T2-F2-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F2-03',
      feature: 'F2',
      title: 'Mouse wheel zoom bounds clamp cleanly without losing WebGL frame',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const snap0 = await captureCakeSnapshot(session)
        for (let i = 0; i < 6; i += 1) {
          await wheelZoom(session, snap0.bounds.cx, snap0.bounds.cy, -260)
          await sleep(40)
        }
        await sleep(250)
        const snap1 = await captureCakeSnapshot(session)
        const stats = colorVarianceStats(snap1.img, snap1.stageROI)
        if (stats.brightCount < 150) {
          throw r1Error('Cake disappeared or clipped completely after wheel zoom', { stats })
        }
        assertNoSevereErrors(session, 'T2-F2-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F2-04',
      feature: 'F2',
      title: 'Rapid camera preset spam (Front -> Top -> Zoom In -> Reset) stays error-free',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        for (const label of ['Front View', 'Top View', 'Zoom In', 'Zoom Out', 'Reset View']) {
          await clickByText(session, label)
          await sleep(50)
        }
        await sleep(700)
        const snap = await captureCakeSnapshot(session)
        if (snap.bounds.denseCount < 200) {
          throw r1Error('Cake vanished after rapid camera preset clicks')
        }
        assertNoSevereErrors(session, 'T2-F2-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F2-05',
      feature: 'F2',
      title: 'WebGL canvas preserves non-blank frame after resize back to desktop',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl, { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 })
        await setViewport(session, { width: 1280, height: 800, mobile: false, deviceScaleFactor: 1 })
        await sleep(450)
        const snap = await captureCakeSnapshot(session)
        const stats = colorVarianceStats(snap.img, snap.stageROI)
        if (stats.stdDevLum < 8 || stats.brightCount < 300) {
          throw r1Error('Cake canvas became blank after resizing back to desktop', { stats })
        }
        assertNoSevereErrors(session, 'T2-F2-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F3 Boundary Cases =================
    {
      id: 'T2-F3-01',
      feature: 'F3',
      title: 'Drag starting on a UI button does not destabilize scene or crash',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const btn = await getButtonRect(session, 'Front View')
        await dragMouse(session, { x: btn.cx, y: btn.cy }, { x: btn.cx + 120, y: btn.cy + 40 }, { steps: 10 })
        await sleep(250)
        const audit = await getLayoutAudit(session)
        if (!audit.webglOk) {
          throw r1Error('WebGL failed after drag starting on UI toolbar button')
        }
        assertNoSevereErrors(session, 'T2-F3-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F3-02',
      feature: 'F3',
      title: 'Repeated "Zoom In" (5x) clamps cleanly without clipping inside cake',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        for (let i = 0; i < 5; i += 1) {
          await clickByText(session, 'Zoom In')
          await sleep(160)
        }
        await sleep(450)
        const snap = await captureCakeSnapshot(session)
        const stats = colorVarianceStats(snap.img, snap.stageROI)
        if (stats.brightCount < 250) {
          throw r1Error('Repeated Zoom In clipped inside cake', { stats })
        }
        assertNoSevereErrors(session, 'T2-F3-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F3-03',
      feature: 'F3',
      title: 'Repeated "Zoom Out" (5x) clamps cleanly without losing cake from stage',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        for (let i = 0; i < 5; i += 1) {
          await clickByText(session, 'Zoom Out')
          await sleep(160)
        }
        await sleep(450)
        const snap = await captureCakeSnapshot(session)
        const stats = colorVarianceStats(snap.img, snap.stageROI)
        if (stats.brightCount < 150) {
          throw r1Error('Repeated Zoom Out pushed cake out of visibility', { stats })
        }
        assertNoSevereErrors(session, 'T2-F3-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F3-04',
      feature: 'F3',
      title: 'Orbit drag immediately interrupts preset camera transition smoothly',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const snap0 = await captureCakeSnapshot(session)
        await clickByText(session, 'Top View')
        await sleep(90)
        await dragMouse(
          session,
          { x: snap0.bounds.cx - 80, y: snap0.bounds.cy },
          { x: snap0.bounds.cx + 100, y: snap0.bounds.cy + 20 },
          { steps: 10, stepDelayMs: 12 },
        )
        await sleep(300)
        const snap1 = await captureCakeSnapshot(session)
        if (snap1.bounds.denseCount < 200) {
          throw r1Error('Cake lost after interrupting preset camera animation')
        }
        assertNoSevereErrors(session, 'T2-F3-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F3-05',
      feature: 'F3',
      title: 'Mobile 1-finger touch drag in Explore Mode orbits smoothly',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        const before = await captureCakeSnapshot(session)
        await dragTouch(
          session,
          { x: before.bounds.cx - 80, y: before.bounds.cy },
          { x: before.bounds.cx + 80, y: before.bounds.cy },
          { steps: 14, stepDelayMs: 14 },
        )
        await sleep(350)
        const after = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(before.img, after.img, before.stageROI)
        if (delta <= 0.03) {
          throw r1Error(`Mobile touch Explore orbit had insufficient delta (${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T2-F3-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F4 Boundary Cases =================
    {
      id: 'T2-F4-01',
      feature: 'F4',
      title: 'Toggling single candle off after Light All disables "Make a Wish" again',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await lightAllCandles(session)
        await clickByText(session, 'Candle 2')
        await sleep(100)
        const wishBtn = await getButtonRect(session, 'Make a Wish')
        if (!wishBtn || !wishBtn.disabled) {
          throw r1Error('"Make a Wish" stayed enabled when Candle 2 was extinguished')
        }
        assertNoSevereErrors(session, 'T2-F4-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F4-02',
      feature: 'F4',
      title: 'Clicking "Make a Wish" twice rapidly is idempotent with no errors',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await lightAllCandles(session)
        const btn = await getButtonRect(session, 'Make a Wish')
        await clickMouse(session, btn.cx, btn.cy)
        await clickMouse(session, btn.cx, btn.cy)
        await sleep(950)
        const text = await getVisibleText(session)
        if (!text.includes('Close your eyes, make your wish')) {
          throw r1Error('Wish state failed on rapid double-click')
        }
        assertNoSevereErrors(session, 'T2-F4-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F4-03',
      feature: 'F4',
      title: '"Reset Candles" during wish animation settles cleanly back to unlit state',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await lightAllCandles(session)
        await clickByText(session, 'Make a Wish')
        await sleep(120)
        await clickByText(session, 'Reset Candles')
        await sleep(450)
        const text = await getVisibleText(session)
        if (!text.includes('Make a wish, birthday girl.')) {
          throw r1Error('Reset Candles mid-wish did not restore pre-wish state')
        }
        assertNoSevereErrors(session, 'T2-F4-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F4-04',
      feature: 'F4',
      title: 'prefers-reduced-motion: reduce during Make a Wish completes fast without errors',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl, { reducedMotion: true })
        await lightAllCandles(session, { reducedMotion: true })
        await makeWish(session, { reducedMotion: true })
        assertNoSevereErrors(session, 'T2-F4-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T2-F4-05',
      feature: 'F4',
      title: 'Toggling Candle 5 pill synchronizes state cleanly before wish',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await clickByText(session, 'Candle 5')
        await sleep(80)
        const c5On = await getButtonRect(session, 'Candle 5')
        await clickByText(session, 'Candle 5')
        await sleep(80)
        const c5Off = await getButtonRect(session, 'Candle 5')
        if (c5On?.ariaPressed !== 'true' || c5Off?.ariaPressed !== 'false') {
          throw r1Error('Candle 5 toggle did not round-trip aria-pressed state', { c5On, c5Off })
        }
        assertNoSevereErrors(session, 'T2-F4-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F5 Boundary Cases =================
    {
      id: 'T2-F5-01',
      feature: 'F5',
      title: 'Rapid toggle Explore -> Cut -> Explore -> Cut remains stable',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await enterCutMode(session)
        await returnToExplore(session)
        await enterCutMode(session)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_CUT_PROMPT)) {
          throw m2Behavior('Cut Mode prompt missing after rapid Explore/Cut toggles')
        }
        assertNoSevereErrors(session, 'T2-F5-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F5-02',
      feature: 'F5',
      title: 'Entering Cut Mode after orbiting to extreme side angle frames cake near-top-down',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const s0 = await captureCakeSnapshot(session)
        await dragMouse(session, { x: s0.bounds.cx - 140, y: s0.bounds.cy }, { x: s0.bounds.cx + 140, y: s0.bounds.cy + 90 })
        await sleep(300)
        await enterCutMode(session)
        const sCut = await captureCakeSnapshot(session)
        if (sCut.bounds.denseCount < 250) {
          throw m2Behavior('Cake not framed cleanly in Cut Mode after extreme orbit')
        }
        assertNoSevereErrors(session, 'T2-F5-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F5-03',
      feature: 'F5',
      title: `Clicking "${EXACT_RETURN_TO_EXPLORE}" mid-Stroke-1 cancels partial guide cleanly`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 40)
        await sleep(120)
        await returnToExplore(session)
        await enterCutMode(session)
        const snapClean = await captureCakeSnapshot(session)
        await drawRadialStroke(session, snapClean.bounds, 200)
        await sleep(180)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Stale Stroke 1 survived Return to Explore Mode and prematurely sliced on single stroke')
        }
        assertNoSevereErrors(session, 'T2-F5-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F5-04',
      feature: 'F5',
      title: 'Switching to Cut Mode & stroking does not accidentally toggle a candle under pointer',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 270)
        await returnToExplore(session)
        for (let i = 1; i <= 5; i += 1) {
          const btn = await getButtonRect(session, `Candle ${i}`)
          if (btn && btn.ariaPressed === 'true') {
            throw m2Behavior(`Candle ${i} was accidentally lit by a Cut Mode stroke`)
          }
        }
        assertNoSevereErrors(session, 'T2-F5-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F5-05',
      feature: 'F5',
      title: 'Returning to Universe from Cut Mode resets mode cleanly on re-entry',
      run: async ({ session, baseUrl }) => {
        await prepareToCutMode(session, baseUrl)
        await clickByText(session, 'Return to the Universe')
        await sleep(450)
        await enterCakePhase(session)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_CUT_PROMPT)) {
          throw m2Behavior('Cut Mode remained active after returning to Universe and re-entering cake phase')
        }
        assertNoSevereErrors(session, 'T2-F5-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F6 Boundary Cases =================
    {
      id: 'T2-F6-01',
      feature: 'F6',
      title: 'Pointer released outside canvas bounds mid-drag handles release safely without sticking',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await dragMouse(
          session,
          { x: snap0.bounds.cx + snap0.bounds.rx * 0.85, y: snap0.bounds.cy },
          { x: 1275, y: 795 },
          { steps: 10 },
        )
        await sleep(200)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Off-canvas drag release falsely triggered slice')
        }
        assertNoSevereErrors(session, 'T2-F6-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F6-02',
      feature: 'F6',
      title: 'Pointer hovering off-cake in empty galaxy space produces no phantom cut or errors',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await moveMouse(session, 40, snap0.bounds.cy)
        await sleep(160)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Off-cake hover caused phantom slice')
        }
        assertNoSevereErrors(session, 'T2-F6-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F6-03',
      feature: 'F6',
      title: 'Fast high-velocity 4-step drag still tracks stroke cleanly',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 25, { steps: 4, stepDelayMs: 6 })
        await sleep(100)
        await drawRadialStroke(session, snap0.bounds, 65, { steps: 4, stepDelayMs: 6 })
        await sleep(600)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('High-velocity 4-step radial strokes failed to complete slice')
        }
        assertNoSevereErrors(session, 'T2-F6-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F6-04',
      feature: 'F6',
      title: 'Touch cancel / short touch tap on mobile does not stick knife in active drag state',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        await drawRadialStroke(session, snap0.bounds, 45, { touch: true, cancel: true, steps: 6 })
        await sleep(180)
        await tapTouch(session, snap0.bounds.cx, snap0.bounds.cy)
        await sleep(150)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Cancelled touch / tap falsely sliced the cake')
        }
        assertNoSevereErrors(session, 'T2-F6-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F6-05',
      feature: 'F6',
      title: 'Edge-to-centre stroke ending slightly past origin (-0.12*R) resolves stroke direction cleanly',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 20, { rStartFrac: 0.96, rEndFrac: -0.12 })
        await sleep(120)
        await drawRadialStroke(session, snap0.bounds, 65, { rStartFrac: 0.96, rEndFrac: -0.12 })
        await sleep(600)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Edge-to-centre strokes ending slightly past center failed to slice')
        }
        assertNoSevereErrors(session, 'T2-F6-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F7 Boundary Cases =================
    {
      id: 'T2-F7-01',
      feature: 'F7',
      title: 'Cut across 0 deg / 360 deg angular wraparound seam (340 deg -> 25 deg)',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 340, 25)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Wraparound cut (340 deg -> 25 deg) across 0/2pi seam failed')
        }
        assertNoSevereErrors(session, 'T2-F7-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F7-02',
      feature: 'F7',
      title: 'Clockwise (60 -> 20) stroke order produces valid wedge same as counter-clockwise',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 60, 20)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Reverse-ordered strokes (60 deg then 20 deg) failed to slice')
        }
        assertNoSevereErrors(session, 'T2-F7-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F7-03',
      feature: 'F7',
      title: 'Cut near comfortable lower valid width (~28 deg)',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 40, 68)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Reasonable ~28 deg slice was rejected')
        }
        assertNoSevereErrors(session, 'T2-F7-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F7-04',
      feature: 'F7',
      title: 'Cut near comfortable upper valid width (~75 deg)',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 100, 175)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Reasonable ~75 deg celebration slice was rejected')
        }
        assertNoSevereErrors(session, 'T2-F7-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F7-05',
      feature: 'F7',
      title: 'Cut performed under prefers-reduced-motion: reduce completes slice separation cleanly',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, { reducedMotion: true })
        await performTwoStrokeCut(session, snap0.bounds, 20, 65, { reducedMotion: true })
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Two-stroke slice failed under prefers-reduced-motion: reduce')
        }
        assertNoSevereErrors(session, 'T2-F7-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F8 Boundary Cases =================
    {
      id: 'T2-F8-01',
      feature: 'F8',
      title: 'Stroke starting in middle of cake (0.42*R -> 0.05*R, not from outer edge) is rejected',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 30, { rStartFrac: 0.42, rEndFrac: 0.05 })
        await sleep(120)
        await drawRadialStroke(session, snap0.bounds, 70, { rStartFrac: 0.42, rEndFrac: 0.05 })
        await sleep(250)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Mid-radius strokes that did not start at outer edge must be rejected')
        }
        assertNoSevereErrors(session, 'T2-F8-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F8-02',
      feature: 'F8',
      title: 'Stroke stopping halfway (0.92*R -> 0.56*R, never reaching centre) is rejected',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 30, { rStartFrac: 0.92, rEndFrac: 0.56 })
        await sleep(120)
        await drawRadialStroke(session, snap0.bounds, 70, { rStartFrac: 0.92, rEndFrac: 0.56 })
        await sleep(250)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Incomplete strokes stopping halfway to center must be rejected')
        }
        assertNoSevereErrors(session, 'T2-F8-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F8-03',
      feature: 'F8',
      title: 'Two nearly identical strokes (45 deg then 46 deg) are rejected cleanly',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 45, 46)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Near-zero 1 deg slice must be rejected')
        }
        assertNoSevereErrors(session, 'T2-F8-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F8-04',
      feature: 'F8',
      title: 'Partial overlap straddling removed sector boundary (45..85 after 20..60) is rejected',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const snap1 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 45, 85)
        const snap2 = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(snap1.img, snap2.img, snap0.stageROI)
        if (delta > 0.025) {
          throw m2Behavior(`Straddling overlap (45..85 over 20..60) mutated cake (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T2-F8-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F8-05',
      feature: 'F8',
      title: 'Recovery after 3 consecutive invalid strokes: valid two-stroke pair immediately succeeds',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 20, { rStartFrac: 0.1, rEndFrac: 0.9 })
        await performTwoStrokeCut(session, snap0.bounds, 30, 33)
        await performTwoStrokeCut(session, snap0.bounds, 10, 170)
        await performTwoStrokeCut(session, snap0.bounds, 120, 165)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Valid cut (120..165) failed to recover after 3 invalid attempts')
        }
        assertNoSevereErrors(session, 'T2-F8-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F9 Boundary Cases =================
    {
      id: 'T2-F9-01',
      feature: 'F9',
      title: 'Narrow uncut sliver (10 deg) between 20..60 and 70..110 cannot be cut into a slice',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await performTwoStrokeCut(session, snap0.bounds, 70, 110)
        const snap2 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 61, 69)
        const snap3 = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(snap2.img, snap3.img, snap0.stageROI)
        if (delta > 0.025) {
          throw m2Behavior(`8 deg sliver cut unexpectedly succeeded (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T2-F9-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F9-02',
      feature: 'F9',
      title: `Attempting to cut after "${EXACT_ALL_SLICES_SERVED}" does not error or break UI`,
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
        await performTwoStrokeCut(session, snap0.bounds, 10, 55)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior(`"${EXACT_ALL_SLICES_SERVED}" disappeared after post-exhaustion stroke`)
        }
        assertNoSevereErrors(session, 'T2-F9-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F9-03',
      feature: 'F9',
      title: '5+ consecutive valid cuts of varied widths (32, 45, 55, 38, 42 deg) succeed',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        const wedges = [
          [5, 37],
          [42, 87],
          [92, 147],
          [152, 190],
          [195, 237],
        ]
        for (const [a, b] of wedges) {
          const before = await captureCakeSnapshot(session)
          await performTwoStrokeCut(session, snap0.bounds, a, b)
          const after = await captureCakeSnapshot(session)
          const delta = changedPixelRatio(before.img, after.img, snap0.stageROI)
          if (delta <= 0.015) {
            throw m2Behavior(`Consecutive cut [${a}, ${b}] failed to separate visibly (delta=${delta.toFixed(4)})`)
          }
        }
        assertNoSevereErrors(session, 'T2-F9-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F9-04',
      feature: 'F9',
      title: 'Returning to Explore Mode between Slice 1 and Slice 2, orbiting, then cutting Slice 2',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await returnToExplore(session)
        await dragMouse(session, { x: snap0.bounds.cx - 80, y: snap0.bounds.cy }, { x: snap0.bounds.cx + 80, y: snap0.bounds.cy })
        await sleep(300)
        await enterCutMode(session)
        const snapCut2 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapCut2.bounds, 160, 205)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Slice 2 failed after Explore Mode round-trip')
        }
        assertNoSevereErrors(session, 'T2-F9-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F9-05',
      feature: 'F9',
      title: 'Mobile touch multi-slice: 2 cuts at different angles on 390x844',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        await performTwoStrokeCut(session, snap0.bounds, 25, 70, { touch: true })
        const snap1 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 180, 225, { touch: true })
        const snap2 = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(snap1.img, snap2.img, snap0.stageROI)
        if (delta <= 0.018) {
          throw m2Behavior(`Mobile second touch cut did not visibly separate slice (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T2-F9-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F10 Boundary Cases =================
    {
      id: 'T2-F10-01',
      feature: 'F10',
      title: `"${EXACT_RESET_CAKE}" after "${EXACT_ALL_SLICES_SERVED}" clears exhausted state and allows new cuts`,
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
        const textAfter = await getVisibleText(session)
        if (textAfter.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('All Slices Served remained visible after Reset Cake')
        }
        await enterCutMode(session)
        const snapFresh = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapFresh.bounds, 20, 65)
        const cutText = await getVisibleText(session)
        if (!cutText.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Cutting after Reset Cake from exhausted state failed')
        }
        assertNoSevereErrors(session, 'T2-F10-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F10-02',
      feature: 'F10',
      title: `"${EXACT_RESET_CAKE}" while candles lit & wish made restores full cake without errors`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, { withWish: true })
        await performTwoStrokeCut(session, snap0.bounds, 20, 65)
        await resetCake(session)
        const snapReset = await captureCakeSnapshot(session)
        const diff = changedPixelRatio(snap0.img, snapReset.img, snap0.stageROI)
        if (diff > 0.035) {
          throw m2Behavior(`Lit cake silhouette after Reset Cake differs from pre-cut (delta=${diff.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T2-F10-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F10-03',
      feature: 'F10',
      title: `"${EXACT_RESET_CAKE}" works cleanly from Explore Mode as well as Cut Mode`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 65)
        await returnToExplore(session)
        const resetBtn = await getButtonRect(session, EXACT_RESET_CAKE)
        if (resetBtn) {
          await clickMouse(session, resetBtn.cx, resetBtn.cy)
          await sleep(600)
        } else {
          await enterCutMode(session)
          await resetCake(session)
        }
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Slice message persisted after Reset Cake')
        }
        assertNoSevereErrors(session, 'T2-F10-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F10-04',
      feature: 'F10',
      title: 'Rapid Reset -> Cut -> Reset sequence produces zero geometry disposal errors',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await resetCake(session)
        await enterCutMode(session)
        await performTwoStrokeCut(session, snap0.bounds, 100, 145)
        await resetCake(session)
        const audit = await getLayoutAudit(session)
        if (!audit.webglOk) {
          throw m2Behavior('WebGL failure after rapid Reset -> Cut -> Reset')
        }
        assertNoSevereErrors(session, 'T2-F10-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T2-F10-05',
      feature: 'F10',
      title: 'WebGL & console error guard stays 0 across full Cut -> Explore -> Candle -> Reset cycle',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, { withWish: true })
        await performTwoStrokeCut(session, snap0.bounds, 20, 65)
        await returnToExplore(session)
        await resetCake(session)
        await clickByText(session, 'Reset Candles')
        await sleep(300)
        assertNoSevereErrors(session, 'T2-F10-05', 'M2_BEHAVIOR_FAILED')
      },
    },
  ]
}
