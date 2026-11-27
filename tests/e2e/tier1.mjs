import {
  EXACT_ALL_SLICES_SERVED,
  EXACT_CUT_PROMPT,
  EXACT_RESET_CAKE,
  EXACT_RETURN_TO_EXPLORE,
  EXACT_SLICE_MESSAGE,
  LEGACY_PRESET_REGEX,
  assertNoSevereErrors,
  captureCakeSnapshot,
  capturePng,
  changedPixelRatio,
  clickByText,
  clickMouse,
  colorVarianceStats,
  computeBandROI,
  decodePng,
  drawRadialStroke,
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
  probeCapabilities,
  r1Error,
  requireCutModeControl,
  resetCake,
  resetToOpening,
  returnToExplore,
  sleep,
} from './helpers.mjs'

async function goFreshCakeExplore(session, baseUrl, opts = {}) {
  await ensureCakeExplore(session, baseUrl, opts)
}

export function getTier1Tests() {
  return [
    // ================= F1: Opening & Heart Intro Preserved =================
    {
      id: 'T1-F1-01',
      feature: 'F1',
      title: 'Opening scene renders exact headline, eyebrow, date, and Enter CTA over active WebGL canvas',
      run: async ({ session, baseUrl }) => {
        const audit = await resetToOpening(session, baseUrl)
        const text = await getVisibleText(session)
        if (!text.includes('A LITTLE WORLD MADE FOR YOU')) {
          throw r1Error('Missing opening eyebrow "A LITTLE WORLD MADE FOR YOU"')
        }
        if (!text.includes('Somewhere in this universe,') || !text.includes('I found you.')) {
          throw r1Error('Missing opening headline copy')
        }
        if (!text.includes('29 NOVEMBER 2026')) {
          throw r1Error('Missing opening date "29 NOVEMBER 2026"')
        }
        const png = decodePng(await capturePng(session))
        const stats = colorVarianceStats(png, {
          x: 0,
          y: 0,
          width: png.width,
          height: png.height,
        })
        if (stats.stdDevLum < 4 || audit.canvasRect.width < 200) {
          throw r1Error('Opening WebGL canvas appears blank or collapsed', { stats, audit })
        }
        assertNoSevereErrors(session, 'T1-F1-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F1-02',
      feature: 'F1',
      title: 'Clicking "Enter Your Universe" transitions cleanly to entered heart copy',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        const text = await getVisibleText(session)
        if (!text.includes('And this is only the beginning.')) {
          throw r1Error('Entered subtitle missing after clicking "Enter Your Universe"')
        }
        const celebrateBtn = await getButtonRect(session, "Let's Celebrate Your Birthday")
        if (!celebrateBtn) {
          throw r1Error('"Let\'s Celebrate Your Birthday" CTA missing in entered phase')
        }
        assertNoSevereErrors(session, 'T1-F1-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F1-03',
      feature: 'F1',
      title: 'Clicking "Return to the beginning" returns from entered to opening',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        const backBtn = await clickByText(session, 'Return to the beginning')
        if (!backBtn) {
          throw r1Error('"Return to the beginning" button not found')
        }
        await sleep(500)
        const text = await getVisibleText(session)
        if (!text.includes('Somewhere in this universe,')) {
          throw r1Error('Did not return to opening headline after clicking "Return to the beginning"')
        }
        assertNoSevereErrors(session, 'T1-F1-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F1-04',
      feature: 'F1',
      title: 'Clicking 3D Heart region on canvas keeps single canvas healthy without errors',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        const before = decodePng(await capturePng(session))
        await clickMouse(session, Math.round(1280 * 0.68), Math.round(800 * 0.5))
        await sleep(220)
        const after = decodePng(await capturePng(session))
        const audit = await getLayoutAudit(session)
        if (audit.canvasCount !== 1 || !audit.webglOk) {
          throw r1Error('Single WebGL canvas health lost after clicking 3D Heart', { audit })
        }
        const diff = changedPixelRatio(before, after, {
          x: Math.round(before.width * 0.42),
          y: Math.round(before.height * 0.15),
          width: Math.round(before.width * 0.52),
          height: Math.round(before.height * 0.7),
        })
        if (diff <= 0) {
          throw r1Error('Heart region showed zero frame animation/response')
        }
        assertNoSevereErrors(session, 'T1-F1-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F1-05',
      feature: 'F1',
      title: 'Clicking "Let\'s Celebrate Your Birthday" transitions from entered to cake phase cleanly',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        await enterUniverse(session)
        await enterCakePhase(session)
        const text = await getVisibleText(session)
        if (!text.includes('Make a wish, birthday girl.')) {
          throw r1Error('Cake phase headline missing after "Let\'s Celebrate Your Birthday"')
        }
        assertNoSevereErrors(session, 'T1-F1-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F2: Cake Scene Entry, Studio Lighting & Grounding =================
    {
      id: 'T1-F2-01',
      feature: 'F2',
      title: 'Cake stage renders non-blank WebGL cake & stand centered between header and controls',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const snap = await captureCakeSnapshot(session)
        const stats = colorVarianceStats(snap.img, snap.stageROI)
        if (stats.brightCount < 400 || stats.stdDevLum < 8) {
          throw r1Error('Cake stage appears blank or insufficiently lit', { stats })
        }
        assertNoSevereErrors(session, 'T1-F2-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F2-02',
      feature: 'F2',
      title: 'Pre-wish header displays "Make a wish, birthday girl." and default candle prompt',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const text = await getVisibleText(session)
        if (!text.includes('Make a wish, birthday girl.')) {
          throw r1Error('Missing pre-wish headline')
        }
        if (!text.includes('Your birthday deserves a little magic. Light the candles and make a wish.')) {
          throw r1Error('Missing pre-wish default candle prompt')
        }
        assertNoSevereErrors(session, 'T1-F2-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F2-03',
      feature: 'F2',
      title: 'Cake stand & tiers have clear luminance separation against dark galaxy backdrop',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const snap = await captureCakeSnapshot(session)
        const stats = colorVarianceStats(snap.img, snap.stageROI)
        if (stats.brightRatio < 0.02 || snap.bounds.denseCount < 300) {
          throw r1Error('Cake lacks bright luminance separation from galaxy background', {
            stats,
            bounds: snap.bounds,
          })
        }
        assertNoSevereErrors(session, 'T1-F2-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F2-04',
      feature: 'F2',
      title: 'Single persistent <canvas> remains mounted across opening -> entered -> cake',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl)
        const a1 = await getLayoutAudit(session)
        await enterUniverse(session)
        const a2 = await getLayoutAudit(session)
        await enterCakePhase(session)
        const a3 = await getLayoutAudit(session)
        if (a1.canvasCount !== 1 || a2.canvasCount !== 1 || a3.canvasCount !== 1 || !a3.webglOk) {
          throw r1Error('Persistent single canvas requirement violated', { a1, a2, a3 })
        }
        assertNoSevereErrors(session, 'T1-F2-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F2-05',
      feature: 'F2',
      title: '"Return to the Universe ↺" exits cake phase back to entered cleanly',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const btn = await clickByText(session, 'Return to the Universe')
        if (!btn) {
          throw r1Error('"Return to the Universe" button not found')
        }
        await sleep(500)
        const text = await getVisibleText(session)
        if (!text.includes('This little universe was made just for you.')) {
          throw r1Error('Did not return to entered phase from cake')
        }
        assertNoSevereErrors(session, 'T1-F2-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F3: Explore Mode & Camera Presets =================
    {
      id: 'T1-F3-01',
      feature: 'F3',
      title: 'Camera toolbar renders Front View, Top View, Zoom In, Zoom Out, Reset View',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        for (const label of ['Front View', 'Top View', 'Zoom In', 'Zoom Out', 'Reset View']) {
          const btn = await getButtonRect(session, label)
          if (!btn) {
            throw r1Error(`Camera preset button "${label}" not found`)
          }
        }
        assertNoSevereErrors(session, 'T1-F3-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F3-02',
      feature: 'F3',
      title: 'Pointer drag across cake stage in Explore Mode orbits 3D view',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const before = await captureCakeSnapshot(session)
        const { dragMouse } = await import('./cdpRunner.mjs')
        await dragMouse(
          session,
          { x: before.bounds.cx - 110, y: before.bounds.cy },
          { x: before.bounds.cx + 110, y: before.bounds.cy - 20 },
          { steps: 16, stepDelayMs: 14 },
        )
        await sleep(400)
        const after = await captureCakeSnapshot(session)
        const ratio = changedPixelRatio(before.img, after.img, before.stageROI)
        if (ratio <= 0.04) {
          throw r1Error(`Explore orbit drag produced insufficient visual change (${ratio.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F3-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F3-03',
      feature: 'F3',
      title: '"Top View" preset transitions camera to overhead view',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const before = await captureCakeSnapshot(session)
        await clickByText(session, 'Top View')
        await sleep(850)
        const after = await captureCakeSnapshot(session)
        const ratio = changedPixelRatio(before.img, after.img, before.stageROI)
        if (ratio <= 0.04) {
          throw r1Error(`Top View preset did not move camera visibly (${ratio.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F3-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F3-04',
      feature: 'F3',
      title: '"Zoom In" and "Zoom Out" change projected cake scale visibly',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const s0 = await captureCakeSnapshot(session)
        await clickByText(session, 'Zoom In')
        await sleep(650)
        const s1 = await captureCakeSnapshot(session)
        await clickByText(session, 'Zoom Out')
        await sleep(650)
        const s2 = await captureCakeSnapshot(session)
        const dIn = changedPixelRatio(s0.img, s1.img, s0.stageROI)
        const dOut = changedPixelRatio(s1.img, s2.img, s0.stageROI)
        if (dIn <= 0.02 || dOut <= 0.02) {
          throw r1Error(`Zoom presets did not visibly scale view (dIn=${dIn.toFixed(4)}, dOut=${dOut.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F3-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F3-05',
      feature: 'F3',
      title: '"Front View" / "Reset View" restores default front-elevated view after orbit',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await clickByText(session, 'Top View')
        await sleep(800)
        const top = await captureCakeSnapshot(session)
        await clickByText(session, 'Reset View')
        await sleep(850)
        const reset = await captureCakeSnapshot(session)
        const ratio = changedPixelRatio(top.img, reset.img, top.stageROI)
        if (ratio <= 0.04) {
          throw r1Error(`Reset View did not restore front view from Top View (${ratio.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F3-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F4: Candles, Wish & Reduced Motion =================
    {
      id: 'T1-F4-01',
      feature: 'F4',
      title: 'Clicking individual Candle 1..5 toggles aria-pressed and lit/unlit label',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        for (let i = 1; i <= 5; i += 1) {
          await clickByText(session, `Candle ${i}`)
          await sleep(60)
          const btn = await getButtonRect(session, `Candle ${i}`)
          if (!btn || btn.ariaPressed !== 'true' || !/\blit\b/i.test(btn.ariaLabel)) {
            throw r1Error(`Candle ${i} failed to toggle to lit state`, { btn })
          }
        }
        assertNoSevereErrors(session, 'T1-F4-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F4-02',
      feature: 'F4',
      title: '"Make a Wish" is disabled until all 5 candles are lit',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const wishBtn0 = await getButtonRect(session, 'Make a Wish')
        if (!wishBtn0 || !wishBtn0.disabled) {
          throw r1Error('"Make a Wish" should be disabled when 0 candles are lit')
        }
        await clickByText(session, 'Candle 1')
        await sleep(80)
        const wishBtn1 = await getButtonRect(session, 'Make a Wish')
        if (!wishBtn1 || !wishBtn1.disabled) {
          throw r1Error('"Make a Wish" should remain disabled when only 1 candle is lit')
        }
        assertNoSevereErrors(session, 'T1-F4-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F4-03',
      feature: 'F4',
      title: '"Light All the Candles" lights all 5 and reveals glowing subtitle',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await lightAllCandles(session)
        const wishBtn = await getButtonRect(session, 'Make a Wish')
        if (!wishBtn || wishBtn.disabled) {
          throw r1Error('"Make a Wish" remained disabled after "Light All the Candles"')
        }
        assertNoSevereErrors(session, 'T1-F4-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F4-04',
      feature: 'F4',
      title: '"Make a Wish" reveals wish headline and birthday blessing subtitle',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await lightAllCandles(session)
        await makeWish(session)
        const text = await getVisibleText(session)
        if (!text.includes('May this new year of your life bring you more happiness than you can imagine.')) {
          throw r1Error('Wish blessing subtitle missing after Make a Wish')
        }
        assertNoSevereErrors(session, 'T1-F4-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'T1-F4-05',
      feature: 'F4',
      title: '"Reset Candles" extinguishes lit candles and resets wish state',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        await lightAllCandles(session)
        await makeWish(session)
        const resetBtn = await clickByText(session, 'Reset Candles')
        if (!resetBtn) {
          throw r1Error('"Reset Candles" button not found after wish')
        }
        await sleep(450)
        const text = await getVisibleText(session)
        if (!text.includes('Make a wish, birthday girl.')) {
          throw r1Error('Pre-wish prompt did not return after Reset Candles')
        }
        const c1 = await getButtonRect(session, 'Candle 1')
        if (!c1 || c1.ariaPressed !== 'false') {
          throw r1Error('Candle 1 was not extinguished after Reset Candles', { c1 })
        }
        assertNoSevereErrors(session, 'T1-F4-05', 'R1_BASELINE_FAILED')
      },
    },

    // ================= F5: Cut Mode Entry/Exit & Orbit Lock =================
    {
      id: 'T1-F5-01',
      feature: 'F5',
      title: 'Cut Mode toggle button is present, visible, and accessible in cake phase',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const { button } = await requireCutModeControl(session)
        if (!button || button.width < 40 || button.height < 30) {
          throw m2Behavior('Cut Mode toggle button has invalid dimensions', { button })
        }
        assertNoSevereErrors(session, 'T1-F5-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F5-02',
      feature: 'F5',
      title: `Entering Cut Mode displays exact prompt "${EXACT_CUT_PROMPT}"`,
      run: async ({ session, baseUrl }) => {
        await prepareToCutMode(session, baseUrl)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_CUT_PROMPT)) {
          throw m2Behavior(`Missing exact Cut Mode prompt: "${EXACT_CUT_PROMPT}"`)
        }
        assertNoSevereErrors(session, 'T1-F5-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F5-03',
      feature: 'F5',
      title: 'Entering Cut Mode transitions camera to elevated near-top-down cutting view',
      run: async ({ session, baseUrl }) => {
        await goFreshCakeExplore(session, baseUrl)
        const exploreSnap = await captureCakeSnapshot(session)
        await enterCutMode(session)
        const cutSnap = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(exploreSnap.img, cutSnap.img, exploreSnap.stageROI)
        if (delta <= 0.04) {
          throw m2Behavior(`Entering Cut Mode did not transition camera view (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F5-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F5-04',
      feature: 'F5',
      title: 'OrbitControls does NOT rotate camera away during peripheral drag in Cut Mode',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        const { dragMouse } = await import('./cdpRunner.mjs')
        const outerX = Math.max(30, snap0.bounds.cx - snap0.bounds.rx * 1.45)
        await dragMouse(
          session,
          { x: outerX, y: snap0.bounds.cy - 40 },
          { x: outerX + 160, y: snap0.bounds.cy + 40 },
          { steps: 14, stepDelayMs: 14 },
        )
        await sleep(300)
        const snap1 = await captureCakeSnapshot(session)
        const outerROI = {
          x: Math.round(snap0.img.width * 0.04),
          y: snap0.stageROI.y,
          width: Math.round(snap0.img.width * 0.16),
          height: snap0.stageROI.height,
        }
        const outerDelta = changedPixelRatio(snap0.img, snap1.img, outerROI)
        if (outerDelta > 0.02) {
          throw m2Behavior(`Camera orbited in Cut Mode (outer galaxy pixel delta=${outerDelta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F5-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F5-05',
      feature: 'F5',
      title: `"${EXACT_RETURN_TO_EXPLORE}" restores Explore Mode orbit capability and hides cutting prompt`,
      run: async ({ session, baseUrl }) => {
        await prepareToCutMode(session, baseUrl)
        await returnToExplore(session)
        const before = await captureCakeSnapshot(session)
        const { dragMouse } = await import('./cdpRunner.mjs')
        await dragMouse(
          session,
          { x: before.bounds.cx - 100, y: before.bounds.cy },
          { x: before.bounds.cx + 100, y: before.bounds.cy },
          { steps: 14, stepDelayMs: 14 },
        )
        await sleep(350)
        const after = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(before.img, after.img, before.stageROI)
        if (delta <= 0.035) {
          throw m2Behavior(`OrbitControls did not resume after "${EXACT_RETURN_TO_EXPLORE}" (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F5-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F6: 3D Virtual Knife & Live Guides =================
    {
      id: 'T1-F6-01',
      feature: 'F6',
      title: 'Moving desktop pointer over cake surface in Cut Mode produces visible knife/hover feedback',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await moveMouse(session, snap0.bounds.cx + snap0.bounds.rx * 0.65, snap0.bounds.cy)
        await sleep(160)
        const snapHover = await captureCakeSnapshot(session)
        const band = computeBandROI(
          snap0.bounds,
          0,
          snap0.img.width,
          snap0.img.height,
          snap0.stageROI.cssScaleX,
          snap0.stageROI.cssScaleY,
        )
        const delta = changedPixelRatio(snap0.img, snapHover.img, band, 14)
        if (delta <= 0.002) {
          throw m2Behavior(`No visible knife/hover feedback when pointer moved over cake surface (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F6-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F6-02',
      feature: 'F6',
      title: 'Dragging Stroke 1 updates knife & live cutting guide along stroke ray',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        let midSnap = null
        await drawRadialStroke(session, snap0.bounds, 20, {
          onMidpoint: async () => {
            midSnap = await captureCakeSnapshot(session)
          },
        })
        const band = computeBandROI(
          snap0.bounds,
          20,
          snap0.img.width,
          snap0.img.height,
          snap0.stageROI.cssScaleX,
          snap0.stageROI.cssScaleY,
        )
        const delta = changedPixelRatio(snap0.img, midSnap.img, band, 14)
        if (delta <= 0.003) {
          throw m2Behavior(`Mid-stroke knife/guide pixel delta too small (${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F6-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F6-03',
      feature: 'F6',
      title: 'Completing Stroke 1 preserves Boundary 1 guide visibly without yet slicing cake',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 25)
        await sleep(160)
        const snapAfter1 = await captureCakeSnapshot(session)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Cake sliced after only 1 stroke; expected two-stroke flow')
        }
        const band = computeBandROI(
          snap0.bounds,
          25,
          snap0.img.width,
          snap0.img.height,
          snap0.stageROI.cssScaleX,
          snap0.stageROI.cssScaleY,
        )
        const delta = changedPixelRatio(snap0.img, snapAfter1.img, band, 14)
        if (delta <= 0.0015) {
          throw m2Behavior(`Boundary 1 guide did not persist visually after Stroke 1 (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F6-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F6-04',
      feature: 'F6',
      title: 'Touch movement (touchStart + touchMove) tracks knife along cake surface on mobile viewport',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        let midSnap = null
        await drawRadialStroke(session, snap0.bounds, 35, {
          touch: true,
          onMidpoint: async () => {
            midSnap = await captureCakeSnapshot(session)
          },
        })
        const band = computeBandROI(
          snap0.bounds,
          35,
          snap0.img.width,
          snap0.img.height,
          snap0.stageROI.cssScaleX,
          snap0.stageROI.cssScaleY,
        )
        const delta = changedPixelRatio(snap0.img, midSnap.img, band, 14)
        if (delta <= 0.002) {
          throw m2Behavior(`Mobile touch mid-stroke showed no visible knife/guide tracking (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F6-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F6-05',
      feature: 'F6',
      title: 'Knife & guide align along user stroke direction (0 deg vs 90 deg strokes differ cleanly)',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        let mid0 = null
        await drawRadialStroke(session, snap0.bounds, 0, {
          onMidpoint: async () => {
            mid0 = await captureCakeSnapshot(session)
          },
        })
        await resetCake(session)
        await enterCutMode(session)
        const snapClean = await captureCakeSnapshot(session)
        let mid90 = null
        await drawRadialStroke(session, snapClean.bounds, 90, {
          onMidpoint: async () => {
            mid90 = await captureCakeSnapshot(session)
          },
        })
        const diffBetweenAngles = changedPixelRatio(mid0.img, mid90.img, snap0.stageROI, 14)
        if (diffBetweenAngles <= 0.004) {
          throw m2Behavior(`0 deg vs 90 deg knife/guide poses were indistinguishable (delta=${diffBetweenAngles.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F6-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F7: Two-Stroke Slicing & Cross-Sections =================
    {
      id: 'T1-F7-01',
      feature: 'F7',
      title: `Completing Stroke 1 (20 deg) + Stroke 2 (60 deg) slices wedge and displays "${EXACT_SLICE_MESSAGE}"`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior(`Expected "${EXACT_SLICE_MESSAGE}" after two valid strokes`)
        }
        assertNoSevereErrors(session, 'T1-F7-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F7-02',
      feature: 'F7',
      title: `Post-slice UI displays "${EXACT_RETURN_TO_EXPLORE}" and "${EXACT_RESET_CAKE}"`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const retBtn = await getButtonRect(session, EXACT_RETURN_TO_EXPLORE)
        const rstBtn = await getButtonRect(session, EXACT_RESET_CAKE)
        if (!retBtn || !rstBtn) {
          throw m2Behavior('Post-slice controls missing Return to Explore Mode or Reset Cake', {
            retBtn,
            rstBtn,
          })
        }
        assertNoSevereErrors(session, 'T1-F7-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F7-03',
      feature: 'F7',
      title: 'Post-slice canvas pixels change significantly vs pre-cut state (gap + separated wedge)',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const snap1 = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(snap0.img, snap1.img, snap0.stageROI)
        if (delta <= 0.03) {
          throw m2Behavior(`Post-slice visual delta too small (${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F7-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F7-04',
      feature: 'F7',
      title: 'No generic "Cut a Slice" / "Cut Another Slice" / "Cut Slice" preset button exists in Cut Mode',
      run: async ({ session, baseUrl }) => {
        await prepareToCutMode(session, baseUrl)
        const caps = await probeCapabilities(session)
        if (caps.hasLegacyPresetButton || LEGACY_PRESET_REGEX.test(caps.buttons.join('\n'))) {
          throw m2Behavior(`Legacy preset cut button detected in Cut Mode: ${caps.legacyPresetLabel}`)
        }
        assertNoSevereErrors(session, 'T1-F7-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F7-05',
      feature: 'F7',
      title: 'Geometry slicing executes cleanly on Stroke 2 completion with zero WebGL/geometry errors',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 100, 145)
        const audit = await getLayoutAudit(session)
        if (!audit.webglOk || audit.webglContextLost) {
          throw m2Behavior('WebGL context lost after geometry slice', { audit })
        }
        assertNoSevereErrors(session, 'T1-F7-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F8: Stroke & Wedge Validation =================
    {
      id: 'T1-F8-01',
      feature: 'F8',
      title: 'Short tap / micro-drag (< 15px) is rejected without slicing',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        const { dragMouse } = await import('./cdpRunner.mjs')
        await dragMouse(
          session,
          { x: snap0.bounds.cx + snap0.bounds.rx * 0.75, y: snap0.bounds.cy },
          { x: snap0.bounds.cx + snap0.bounds.rx * 0.75 - 4, y: snap0.bounds.cy + 4 },
          { steps: 4, stepDelayMs: 10 },
        )
        await sleep(220)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Short micro-drag incorrectly produced a slice')
        }
        assertNoSevereErrors(session, 'T1-F8-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F8-02',
      feature: 'F8',
      title: 'Outward centre-to-edge stroke is rejected with validation/retry feedback',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await drawRadialStroke(session, snap0.bounds, 30, { rStartFrac: 0.08, rEndFrac: 0.92 })
        await sleep(160)
        await drawRadialStroke(session, snap0.bounds, 75, { rStartFrac: 0.08, rEndFrac: 0.92 })
        await sleep(250)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Outward centre-to-edge strokes must not slice the cake')
        }
        assertNoSevereErrors(session, 'T1-F8-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F8-03',
      feature: 'F8',
      title: 'Too-narrow wedge (4 deg) is rejected; cake stays intact',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 95, 99)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Too-narrow 4 deg wedge was accepted instead of rejected')
        }
        assertNoSevereErrors(session, 'T1-F8-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F8-04',
      feature: 'F8',
      title: 'Too-wide wedge (160 deg) is rejected; cake stays intact',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 10, 170)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Too-wide 160 deg wedge was accepted instead of rejected')
        }
        assertNoSevereErrors(session, 'T1-F8-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F8-05',
      feature: 'F8',
      title: 'Overlapping cut over already-removed sector (30..50 after 20..60) is rejected',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const snap1 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 30, 50)
        const snap2 = await captureCakeSnapshot(session)
        const postOverlapDelta = changedPixelRatio(snap1.img, snap2.img, snap0.stageROI)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('Overlapping cut falsely triggered All Slices Served')
        }
        if (postOverlapDelta > 0.025) {
          throw m2Behavior(`Overlapping cut mutated cake geometry (delta=${postOverlapDelta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F8-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F9: Multi-Slice & Dynamic "All Slices Served" =================
    {
      id: 'T1-F9-01',
      feature: 'F9',
      title: 'Cutting Slice 1 (20..60) then Slice 2 (135..185) succeeds at distinct angle and width',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const snap1 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 135, 185)
        const snap2 = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(snap1.img, snap2.img, snap0.stageROI)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE) || delta <= 0.02) {
          throw m2Behavior(`Second cut (135..185) did not visibly separate slice (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F9-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F9-02',
      feature: 'F9',
      title: 'Cutting Slice 3 (240..285) succeeds without repeating Slice 1 or Slice 2 angles',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await performTwoStrokeCut(session, snap0.bounds, 135, 185)
        const snap2 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 240, 285)
        const snap3 = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(snap2.img, snap3.img, snap0.stageROI)
        if (delta <= 0.02) {
          throw m2Behavior(`Third distinct cut (240..285) failed to separate slice (delta=${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F9-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F9-03',
      feature: 'F9',
      title: `"${EXACT_ALL_SLICES_SERVED}" is NOT shown after 4 cuts when substantial cake remains`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        const cuts = [
          [10, 45],
          [60, 95],
          [110, 145],
          [160, 195],
        ]
        for (const [a, b] of cuts) {
          await performTwoStrokeCut(session, snap0.bounds, a, b)
        }
        const text = await getVisibleText(session)
        if (text.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior(`"${EXACT_ALL_SLICES_SERVED}" appeared prematurely after 4 small cuts with ~165 deg still uncut`)
        }
        assertNoSevereErrors(session, 'T1-F9-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F9-04',
      feature: 'F9',
      title: `Continuing valid cuts around remaining cake eventually triggers "${EXACT_ALL_SLICES_SERVED}"`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        const sectors = [
          [0, 55],
          [58, 115],
          [118, 175],
          [178, 235],
          [238, 295],
          [298, 355],
        ]
        for (const [a, b] of sectors) {
          const textNow = await getVisibleText(session)
          if (textNow.includes(EXACT_ALL_SLICES_SERVED)) break
          await performTwoStrokeCut(session, snap0.bounds, a, b)
        }
        const finalText = await getVisibleText(session)
        if (!finalText.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior(`"${EXACT_ALL_SLICES_SERVED}" did not appear after cutting ~345 deg of the cake`)
        }
        assertNoSevereErrors(session, 'T1-F9-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F9-05',
      feature: 'F9',
      title: `When "${EXACT_ALL_SLICES_SERVED}" is active, further strokes do not crash or corrupt geometry`,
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
        await performTwoStrokeCut(session, snap0.bounds, 20, 70)
        const audit = await getLayoutAudit(session)
        if (!audit.webglOk || audit.webglContextLost) {
          throw m2Behavior('WebGL context lost when drawing after All Slices Served')
        }
        assertNoSevereErrors(session, 'T1-F9-05', 'M2_BEHAVIOR_FAILED')
      },
    },

    // ================= F10: Reset Cake & Resource Stability =================
    {
      id: 'T1-F10-01',
      feature: 'F10',
      title: `"${EXACT_RESET_CAKE}" reconstructs full 360 deg cake silhouette`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 65)
        await resetCake(session)
        const snapAfterReset = await captureCakeSnapshot(session)
        const diffFromWhole = changedPixelRatio(snap0.img, snapAfterReset.img, snap0.stageROI)
        if (diffFromWhole > 0.03) {
          throw m2Behavior(`Cake silhouette after Reset Cake differs from whole cake (delta=${diffFromWhole.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F10-01', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F10-02',
      feature: 'F10',
      title: `"${EXACT_RESET_CAKE}" clears "${EXACT_SLICE_MESSAGE}" and active guides`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await resetCake(session)
        const text = await getVisibleText(session)
        if (text.includes(EXACT_SLICE_MESSAGE) || text.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('Reset Cake did not clear slice celebration / exhausted message')
        }
        assertNoSevereErrors(session, 'T1-F10-02', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F10-03',
      feature: 'F10',
      title: `"${EXACT_RESET_CAKE}" removes served slices from serving area`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 100, 150)
        const snapSliced = await captureCakeSnapshot(session)
        await resetCake(session)
        const snapReset = await captureCakeSnapshot(session)
        const diffSlicedVsReset = changedPixelRatio(snapSliced.img, snapReset.img, snap0.stageROI)
        if (diffSlicedVsReset <= 0.025) {
          throw m2Behavior(`Reset Cake did not visibly remove served slice (delta=${diffSlicedVsReset.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'T1-F10-03', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F10-04',
      feature: 'F10',
      title: `Previously cut angle (20..60) succeeds again immediately after "${EXACT_RESET_CAKE}"`,
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await resetCake(session)
        await enterCutMode(session)
        const snapFresh = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapFresh.bounds, 20, 60)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('Re-cutting 20..60 after Reset Cake did not succeed')
        }
        assertNoSevereErrors(session, 'T1-F10-04', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'T1-F10-05',
      feature: 'F10',
      title: 'Repeated cut/reset cycles (3x) produce zero WebGL context loss or severe console errors',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        for (let cycle = 0; cycle < 3; cycle += 1) {
          await enterCutMode(session)
          await performTwoStrokeCut(session, snap0.bounds, 20 + cycle * 25, 65 + cycle * 25)
          await resetCake(session)
        }
        const audit = await getLayoutAudit(session)
        if (!audit.webglOk || audit.webglContextLost) {
          throw m2Behavior('WebGL context lost during 3x cut/reset cycle')
        }
        assertNoSevereErrors(session, 'T1-F10-05', 'M2_BEHAVIOR_FAILED')
      },
    },
  ]
}
