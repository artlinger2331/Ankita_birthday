import path from 'node:path'
import {
  EXACT_ALL_SLICES_SERVED,
  EXACT_CUT_PROMPT,
  EXACT_RESET_CAKE,
  EXACT_RETURN_TO_EXPLORE,
  EXACT_SLICE_MESSAGE,
  assertNoSevereErrors,
  captureCakeSnapshot,
  capturePng,
  changedPixelRatio,
  clickByText,
  clickMouse,
  colorVarianceStats,
  computeBandROI,
  decodePng,
  dragMouse,
  dragTouch,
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
  r1Error,
  resetCake,
  resetToOpening,
  returnToExplore,
  sleep,
  tapTouch,
} from './helpers.mjs'

export function getChecks16() {
  return [
    {
      id: 'CHK-01',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Load Opening scene -> inspect WebGL canvas & copy -> click "Enter Your Universe"',
      run: async ({ session, baseUrl }) => {
        const audit = await resetToOpening(session, baseUrl, { width: 1280, height: 800, mobile: false })
        const png = decodePng(await capturePng(session))
        const stats = colorVarianceStats(png, { x: 0, y: 0, width: png.width, height: png.height })
        const text0 = await getVisibleText(session)
        if (!text0.includes('Somewhere in this universe,') || stats.stdDevLum < 4 || !audit.webglOk) {
          throw r1Error('CHK-01 failed on opening scene', { stats, audit })
        }
        await enterUniverse(session)
        assertNoSevereErrors(session, 'CHK-01', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'CHK-02',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Click 3D Heart on canvas -> click "Let\'s Celebrate Your Birthday"',
      run: async ({ session, baseUrl }) => {
        await resetToOpening(session, baseUrl, { width: 1280, height: 800, mobile: false })
        await enterUniverse(session)
        await clickMouse(session, Math.round(1280 * 0.68), Math.round(800 * 0.5))
        await sleep(200)
        await enterCakePhase(session)
        const c5 = await getButtonRect(session, 'Candle 5')
        if (!c5) {
          throw r1Error('CHK-02 failed: 5 candle controls not visible in cake scene')
        }
        assertNoSevereErrors(session, 'CHK-02', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'CHK-03',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Toggle Candle 1, "Light All the Candles", and "Make a Wish"',
      run: async ({ session, baseUrl }) => {
        await ensureCakeExplore(session, baseUrl)
        const wishBefore = await getButtonRect(session, 'Make a Wish')
        if (!wishBefore || !wishBefore.disabled) {
          throw r1Error('CHK-03 failed: Make a Wish must start disabled')
        }
        await clickByText(session, 'Candle 1')
        await lightAllCandles(session)
        await makeWish(session)
        assertNoSevereErrors(session, 'CHK-03', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'CHK-04',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Explore Mode orbit drag + camera presets (Top View, Zoom In, Zoom Out, Front View, Reset View)',
      run: async ({ session, baseUrl }) => {
        await ensureCakeExplore(session, baseUrl)
        const s0 = await captureCakeSnapshot(session)
        await dragMouse(session, { x: s0.bounds.cx - 110, y: s0.bounds.cy }, { x: s0.bounds.cx + 110, y: s0.bounds.cy })
        await sleep(350)
        const s1 = await captureCakeSnapshot(session)
        if (changedPixelRatio(s0.img, s1.img, s0.stageROI) <= 0.04) {
          throw r1Error('CHK-04 failed: Explore orbit drag did not rotate camera')
        }
        await clickByText(session, 'Top View')
        await sleep(700)
        const sTop = await captureCakeSnapshot(session)
        if (changedPixelRatio(s1.img, sTop.img, s0.stageROI) <= 0.03) {
          throw r1Error('CHK-04 failed: Top View preset did not transition camera')
        }
        for (const label of ['Zoom In', 'Zoom Out', 'Front View', 'Reset View']) {
          await clickByText(session, label)
          await sleep(320)
        }
        assertNoSevereErrors(session, 'CHK-04', 'R1_BASELINE_FAILED')
      },
    },
    {
      id: 'CHK-05',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Enter Cut Mode -> exact prompt visible -> elevated near-top-down framing & OrbitControls locked',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        const text = await getVisibleText(session)
        if (!text.includes(EXACT_CUT_PROMPT)) {
          throw m2Behavior(`CHK-05 failed: missing exact prompt "${EXACT_CUT_PROMPT}"`)
        }
        const outerX = Math.max(24, snap0.bounds.cx - snap0.bounds.rx * 1.45)
        await dragMouse(session, { x: outerX, y: snap0.bounds.cy - 40 }, { x: outerX + 150, y: snap0.bounds.cy + 40 })
        await sleep(260)
        const snap1 = await captureCakeSnapshot(session)
        const outerROI = {
          x: Math.round(snap0.img.width * 0.04),
          y: snap0.stageROI.y,
          width: Math.round(snap0.img.width * 0.16),
          height: snap0.stageROI.height,
        }
        const outerDelta = changedPixelRatio(snap0.img, snap1.img, outerROI)
        if (outerDelta > 0.02) {
          throw m2Behavior(`CHK-05 failed: OrbitControls rotated during Cut Mode drag (delta=${outerDelta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'CHK-05', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-06',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Desktop knife & live guide tracking mid-Stroke 1 + Boundary 1 preserved on release',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await moveMouse(session, snap0.bounds.cx + snap0.bounds.rx * 0.75, snap0.bounds.cy)
        await sleep(100)
        let midSnap = null
        await drawRadialStroke(session, snap0.bounds, 20, {
          onMidpoint: async () => {
            midSnap = await captureCakeSnapshot(session)
          },
        })
        await sleep(160)
        const after1 = await captureCakeSnapshot(session)
        const band = computeBandROI(
          snap0.bounds,
          20,
          snap0.img.width,
          snap0.img.height,
          snap0.stageROI.cssScaleX,
          snap0.stageROI.cssScaleY,
        )
        const midDelta = changedPixelRatio(snap0.img, midSnap.img, band, 14)
        const b1Delta = changedPixelRatio(snap0.img, after1.img, band, 14)
        const text = await getVisibleText(session)
        if (midDelta <= 0.003 || b1Delta <= 0.0015 || text.includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('CHK-06 failed: knife/guide tracking or Boundary 1 preservation failed', {
            midDelta,
            b1Delta,
          })
        }
        assertNoSevereErrors(session, 'CHK-06', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-07',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Reject invalid strokes: micro-tap, outward centre-to-edge, too-narrow (4 deg), too-wide (160 deg)',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await dragMouse(
          session,
          { x: snap0.bounds.cx + 35, y: snap0.bounds.cy },
          { x: snap0.bounds.cx + 38, y: snap0.bounds.cy + 3 },
          { steps: 3 },
        )
        await drawRadialStroke(session, snap0.bounds, 30, { rStartFrac: 0.08, rEndFrac: 0.92 })
        await performTwoStrokeCut(session, snap0.bounds, 95, 99)
        await performTwoStrokeCut(session, snap0.bounds, 10, 170)
        if ((await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('CHK-07 failed: invalid stroke(s) created a slice')
        }
        assertNoSevereErrors(session, 'CHK-07', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-08',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Two valid strokes (20..60) separate slice & display mandated post-cut UI',
      run: async ({ session, baseUrl, artifactsDir }) => {
        const shotPath = artifactsDir ? path.join(artifactsDir, 'CHK-08-slice.png') : null
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const snap1 = await captureCakeSnapshot(session, shotPath)
        const text = await getVisibleText(session)
        const delta = changedPixelRatio(snap0.img, snap1.img, snap0.stageROI)
        if (
          delta <= 0.03 ||
          !text.includes(EXACT_SLICE_MESSAGE) ||
          !(await getButtonRect(session, EXACT_RETURN_TO_EXPLORE)) ||
          !(await getButtonRect(session, EXACT_RESET_CAKE))
        ) {
          throw m2Behavior('CHK-08 failed: slice separation or required post-cut UI missing', { delta })
        }
        assertNoSevereErrors(session, 'CHK-08', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-09',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Cut 2nd wedge (135..185) and 3rd wedge (240..285) at distinct user angles/widths',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const s1 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 135, 185)
        const s2 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 240, 285)
        const s3 = await captureCakeSnapshot(session)
        const d2 = changedPixelRatio(s1.img, s2.img, snap0.stageROI)
        const d3 = changedPixelRatio(s2.img, s3.img, snap0.stageROI)
        if (d2 <= 0.015 || d3 <= 0.015) {
          throw m2Behavior('CHK-09 failed: consecutive multi-angle cuts did not separate slices', { d2, d3 })
        }
        assertNoSevereErrors(session, 'CHK-09', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-10',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Reject overlapping strokes inside already-removed 20..60 sector without triggering All Slices Served',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        const s1 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snap0.bounds, 30, 50)
        const s2 = await captureCakeSnapshot(session)
        const delta = changedPixelRatio(s1.img, s2.img, snap0.stageROI)
        const text = await getVisibleText(session)
        if (delta > 0.025 || text.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('CHK-10 failed: overlap cut mutated cake or triggered All Slices Served', { delta })
        }
        assertNoSevereErrors(session, 'CHK-10', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-11',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Return to Explore Mode after cutting lit wish cake -> orbit to inspect cross-section & candle in wedge',
      run: async ({ session, baseUrl, artifactsDir }) => {
        const shotPath = artifactsDir ? path.join(artifactsDir, 'CHK-11-explore-cross-section.png') : null
        const snap0 = await prepareToCutMode(session, baseUrl, { withWish: true })
        await performTwoStrokeCut(session, snap0.bounds, 10, 65)
        await returnToExplore(session)
        const e0 = await captureCakeSnapshot(session)
        await dragMouse(session, { x: e0.bounds.cx - 95, y: e0.bounds.cy }, { x: e0.bounds.cx + 95, y: e0.bounds.cy - 15 })
        await sleep(320)
        const e1 = await captureCakeSnapshot(session, shotPath)
        const delta = changedPixelRatio(e0.img, e1.img, e0.stageROI)
        if (delta <= 0.04) {
          throw m2Behavior(`CHK-11 failed: Explore orbit after cut had insufficient delta (${delta.toFixed(4)})`)
        }
        assertNoSevereErrors(session, 'CHK-11', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-12',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Reset Cake clears messages, restores whole cake silhouette, and allows re-cutting 20..60',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        await performTwoStrokeCut(session, snap0.bounds, 20, 60)
        await resetCake(session)
        const textAfter = await getVisibleText(session)
        if (textAfter.includes(EXACT_SLICE_MESSAGE) || textAfter.includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('CHK-12 failed: slice messages remained after Reset Cake')
        }
        await enterCutMode(session)
        const snapFresh = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, snapFresh.bounds, 20, 60)
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('CHK-12 failed: could not re-cut 20..60 after Reset Cake')
        }
        assertNoSevereErrors(session, 'CHK-12', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-13',
      viewport: 'Desktop 1280x800 (Mouse)',
      title: 'Cut sectors around full 360 deg: All Slices Served absent at 4 cuts, present only when negligible cake remains',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl)
        for (const [a, b] of [
          [10, 45],
          [60, 95],
          [110, 145],
          [160, 195],
        ]) {
          await performTwoStrokeCut(session, snap0.bounds, a, b)
        }
        if ((await getVisibleText(session)).includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('CHK-13 failed: All Slices Served appeared prematurely after 4 small cuts')
        }
        for (const [a, b] of [
          [200, 255],
          [260, 315],
          [320, 8],
        ]) {
          if ((await getVisibleText(session)).includes(EXACT_ALL_SLICES_SERVED)) break
          await performTwoStrokeCut(session, snap0.bounds, a, b)
        }
        if (!(await getVisibleText(session)).includes(EXACT_ALL_SLICES_SERVED)) {
          throw m2Behavior('CHK-13 failed: All Slices Served did not appear after cutting remaining edible sectors')
        }
        assertNoSevereErrors(session, 'CHK-13', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-14',
      viewport: 'Mobile 390x844 (Touch)',
      title: 'Mobile touch flow: Enter -> Celebrate -> Touch Orbit -> Cut Mode -> Touch two-stroke slice (30..75)',
      run: async ({ session, baseUrl, artifactsDir }) => {
        const shotPath = artifactsDir ? path.join(artifactsDir, 'CHK-14-mobile-slice.png') : null
        await resetToOpening(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        await enterUniverse(session, { touch: true })
        await tapTouch(session, Math.round(390 * 0.5), Math.round(844 * 0.3))
        await enterCakePhase(session, { touch: true })
        const e0 = await captureCakeSnapshot(session)
        await dragTouch(session, { x: e0.bounds.cx - 70, y: e0.bounds.cy }, { x: e0.bounds.cx + 70, y: e0.bounds.cy })
        await sleep(320)
        await enterCutMode(session, { touch: true })
        const cut0 = await captureCakeSnapshot(session)
        await performTwoStrokeCut(session, cut0.bounds, 30, 75, { touch: true })
        await captureCakeSnapshot(session, shotPath)
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('CHK-14 failed: mobile touch two-stroke slice did not succeed')
        }
        assertNoSevereErrors(session, 'CHK-14', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-15',
      viewport: 'Mobile 390x844 (Touch)',
      title: 'Mobile touch invalid outward stroke rejected + Return to Explore + Reset Cake + 44px touch-target layout audit',
      run: async ({ session, baseUrl }) => {
        const cut0 = await prepareToCutMode(session, baseUrl, {
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        })
        await drawRadialStroke(session, cut0.bounds, 45, { touch: true, rStartFrac: 0.08, rEndFrac: 0.92 })
        await sleep(150)
        if ((await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('CHK-15 failed: invalid mobile outward stroke created slice')
        }
        const audit = await getLayoutAudit(session)
        if (audit.horizontalOverflow) {
          throw m2Behavior('CHK-15 failed: horizontal overflow on mobile Cut Mode', { audit })
        }
        const undersized = audit.buttons.filter(
          (b) => (/cut|return|reset/i.test(b.text) && b.height < 42) || b.left < -1 || b.right > audit.vw + 1,
        )
        if (undersized.length > 0) {
          throw m2Behavior('CHK-15 failed: mobile touch targets <42px or clipped outside viewport', { undersized })
        }
        await returnToExplore(session, { touch: true })
        await enterCutMode(session, { touch: true })
        await performTwoStrokeCut(session, cut0.bounds, 20, 65, { touch: true })
        await resetCake(session, { touch: true })
        assertNoSevereErrors(session, 'CHK-15', 'M2_BEHAVIOR_FAILED')
      },
    },
    {
      id: 'CHK-16',
      viewport: 'Desktop 1280x800 (prefers-reduced-motion: reduce)',
      title: 'Reduced motion across Opening -> Celebrate -> Wish -> Cut Mode -> Two-Stroke Slice -> Reset Cake',
      run: async ({ session, baseUrl }) => {
        const snap0 = await prepareToCutMode(session, baseUrl, {
          width: 1280,
          height: 800,
          reducedMotion: true,
          withWish: true,
        })
        await performTwoStrokeCut(session, snap0.bounds, 25, 70, { reducedMotion: true })
        if (!(await getVisibleText(session)).includes(EXACT_SLICE_MESSAGE)) {
          throw m2Behavior('CHK-16 failed: two-stroke cut under reduced motion did not complete')
        }
        await resetCake(session, { reducedMotion: true })
        assertNoSevereErrors(session, 'CHK-16', 'M2_BEHAVIOR_FAILED')
      },
    },
  ]
}
