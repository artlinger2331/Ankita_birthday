import {
  brightCakeBounds,
  capturePng,
  changedPixelRatio,
  clickByText,
  clickMouse,
  colorVarianceStats,
  computeBandROI,
  computeStageROI,
  decodePng,
  dragMouse,
  dragTouch,
  getButtonRect,
  getLayoutAudit,
  getVisibleText,
  listButtons,
  meanAbsDiff,
  moveMouse,
  navigateTo,
  setReducedMotion,
  setViewport,
  sleep,
  tapByText,
  tapTouch,
  wheelZoom,
} from './cdpRunner.mjs'

export const EXACT_CUT_PROMPT =
  'Cut from the edge toward the centre twice to create your slice.'
export const EXACT_SLICE_MESSAGE = 'You made the sweetest slice. ❤️'
export const EXACT_RETURN_TO_EXPLORE = 'Return to Explore Mode'
export const EXACT_RESET_CAKE = 'Reset Cake'
export const EXACT_ALL_SLICES_SERVED = 'All Slices Served'

export const LEGACY_PRESET_REGEX =
  /^(Cut a Slice|Cut Another Slice|Cutting a Slice\.\.\.|Cut Slice)\b/i

export const CUT_MODE_ENTRY_REGEX =
  /^(enter\s+cut\s+mode|cut\s+mode|cut\s+the\s+cake|cut\s+cake|start\s+cutting|slice\s+the\s+cake)\b/i

export class E2EClassifiedError extends Error {
  constructor(category, message, details = {}) {
    super(message)
    this.name = 'E2EClassifiedError'
    this.category = category
    this.details = details
  }
}

export function infraError(message, details = {}) {
  return new E2EClassifiedError('INFRA_ERROR', message, details)
}

export function r1Error(message, details = {}) {
  return new E2EClassifiedError('R1_BASELINE_FAILED', message, details)
}

export function m2Missing(message, details = {}) {
  return new E2EClassifiedError('M2_CONTRACT_MISSING', message, details)
}

export function m2Behavior(message, details = {}) {
  return new E2EClassifiedError('M2_BEHAVIOR_FAILED', message, details)
}

export async function waitForText(session, matcher, timeoutMs = 4500) {
  const deadline = Date.now() + timeoutMs
  let lastText = ''
  while (Date.now() < deadline) {
    lastText = await getVisibleText(session)
    const ok =
      typeof matcher === 'string'
        ? lastText.includes(matcher)
        : matcher.test(lastText)
    if (ok) return lastText
    await sleep(160)
  }
  return null
}

export async function waitForButton(session, matcher, options = {}, timeoutMs = 4500) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const rect = await getButtonRect(session, matcher, options)
    if (rect) return rect
    await sleep(160)
  }
  return null
}

function findBtnInList(buttons, matcher, { exclude = null } = {}) {
  const matches = (value) => {
    if (!value) return false
    if (typeof matcher === 'string') return value === matcher || value.includes(matcher)
    return matcher.test(value)
  }
  const excluded = (value) => {
    if (!exclude || !value) return false
    if (typeof exclude === 'string') return value.includes(exclude)
    return exclude.test(value)
  }
  for (const btn of buttons) {
    const label = btn.text || btn.ariaLabel
    if ((matches(btn.text) || matches(btn.ariaLabel)) && !excluded(label)) {
      return btn
    }
  }
  return null
}

export async function triggerButton(session, matcher, { touch = false, exclude = null } = {}) {
  const btn = await getButtonRect(session, matcher, { exclude })
  if (!btn) return null
  if (touch) {
    await tapTouch(session, btn.cx, btn.cy)
  } else {
    await clickMouse(session, btn.cx, btn.cy)
  }
  return btn
}

let lastViewConfig = null

export function invalidateViewReuse() {
  lastViewConfig = null
}

export async function resetToOpening(
  session,
  baseUrl,
  {
    width = 1280,
    height = 800,
    deviceScaleFactor = 1,
    mobile = false,
    reducedMotion = false,
    forceReload = false,
  } = {},
) {
  const sameConfig =
    lastViewConfig &&
    lastViewConfig.session === session &&
    lastViewConfig.width === width &&
    lastViewConfig.height === height &&
    lastViewConfig.deviceScaleFactor === deviceScaleFactor &&
    lastViewConfig.mobile === mobile &&
    lastViewConfig.reducedMotion === reducedMotion

  const hadErrors = session.getErrors().length > 0

  if (!sameConfig) {
    await setViewport(session, { width, height, deviceScaleFactor, mobile })
    await setReducedMotion(session, reducedMotion)
  }

  lastViewConfig = {
    session,
    width,
    height,
    deviceScaleFactor,
    mobile,
    reducedMotion,
  }

  let reused = false
  if (sameConfig && !forceReload && !hadErrors) {
    try {
      const touch = Boolean(mobile)
      const btns = await listButtons(session)
      if (findBtnInList(btns, 'Enter Your Universe')) {
        reused = true
      } else {
        const retExplore = findBtnInList(btns, EXACT_RETURN_TO_EXPLORE)
        if (retExplore) {
          if (touch) await tapTouch(session, retExplore.cx, retExplore.cy)
          else await clickMouse(session, retExplore.cx, retExplore.cy)
          await sleep(140)
        }
        const resetCakeBtn = findBtnInList(btns, EXACT_RESET_CAKE)
        if (resetCakeBtn) {
          if (touch) await tapTouch(session, resetCakeBtn.cx, resetCakeBtn.cy)
          else await clickMouse(session, resetCakeBtn.cx, resetCakeBtn.cy)
          await sleep(140)
        }
        const resetCandlesBtn = findBtnInList(btns, 'Reset Candles')
        if (resetCandlesBtn) {
          if (touch) await tapTouch(session, resetCandlesBtn.cx, resetCandlesBtn.cy)
          else await clickMouse(session, resetCandlesBtn.cx, resetCandlesBtn.cy)
          await sleep(100)
        }
        const retUniverse = findBtnInList(btns, 'Return to the Universe')
        if (retUniverse) {
          if (touch) await tapTouch(session, retUniverse.cx, retUniverse.cy)
          else await clickMouse(session, retUniverse.cx, retUniverse.cy)
          await waitForButton(session, 'Return to the beginning', {}, 2200)
        }
        const retBeginning = await getButtonRect(session, 'Return to the beginning')
        if (retBeginning) {
          if (touch) await tapTouch(session, retBeginning.cx, retBeginning.cy)
          else await clickMouse(session, retBeginning.cx, retBeginning.cy)
          const enterBtn = await waitForButton(session, 'Enter Your Universe', {}, 2500)
          if (enterBtn) {
            await sleep(reducedMotion ? 100 : 220)
            reused = true
          }
        }
      }
    } catch {
      reused = false
    }
  }

  session.clearDiagnostics()

  if (!reused) {
    await navigateTo(session, baseUrl, reducedMotion ? 220 : 420)
    const enterBtn = await waitForButton(session, 'Enter Your Universe', {}, 6000)
    if (!enterBtn) {
      throw infraError('Opening CTA "Enter Your Universe" did not appear after page load')
    }
  }

  const audit = await getLayoutAudit(session)
  if (!audit.canvasCount || !audit.webglOk || audit.webglContextLost) {
    throw infraError('WebGL canvas is missing or context lost on opening scene', { audit })
  }
  return audit
}

export async function enterUniverse(session, { touch = false, reducedMotion = false } = {}) {
  const btn = await triggerButton(session, 'Enter Your Universe', { touch })
  if (!btn) {
    throw r1Error('"Enter Your Universe" button not found')
  }
  const text = await waitForText(
    session,
    'This little universe was made just for you.',
    reducedMotion ? 2000 : 4000,
  )
  if (!text) {
    throw r1Error('Transition to entered heart scene did not reveal expected headline')
  }
  await sleep(reducedMotion ? 160 : 450)
}

export async function enterCakePhase(session, { touch = false, reducedMotion = false } = {}) {
  const btn = await triggerButton(session, "Let's Celebrate Your Birthday", { touch })
  if (!btn) {
    throw r1Error('"Let\'s Celebrate Your Birthday" button not found')
  }
  const text = await waitForText(
    session,
    'Make a wish, birthday girl.',
    reducedMotion ? 2500 : 4500,
  )
  if (!text) {
    throw r1Error('Cake scene headline "Make a wish, birthday girl." did not appear')
  }
  await sleep(reducedMotion ? 220 : 650)
}

export async function lightAllCandles(session, { touch = false, reducedMotion = false } = {}) {
  const btn = await triggerButton(session, 'Light All the Candles', { touch })
  if (!btn) {
    throw r1Error('"Light All the Candles" button not found')
  }
  const text = await waitForText(
    session,
    'Every little light is glowing just for you.',
    reducedMotion ? 2000 : 3500,
  )
  if (!text) {
    throw r1Error('All-candles-lit subtitle did not appear after clicking Light All the Candles')
  }
  await sleep(reducedMotion ? 120 : 300)
}

export async function makeWish(session, { touch = false, reducedMotion = false } = {}) {
  const btn = await getButtonRect(session, 'Make a Wish')
  if (!btn) {
    throw r1Error('"Make a Wish" button not found')
  }
  if (btn.disabled) {
    throw r1Error('"Make a Wish" button is still disabled after all candles are lit')
  }
  if (touch) {
    await tapTouch(session, btn.cx, btn.cy)
  } else {
    await clickMouse(session, btn.cx, btn.cy)
  }
  const text = await waitForText(
    session,
    'Close your eyes, make your wish',
    reducedMotion ? 2000 : 4000,
  )
  if (!text) {
    throw r1Error('Wish reveal headline did not appear after clicking "Make a Wish"')
  }
  await sleep(reducedMotion ? 300 : 950)
}

export async function findCutModeButton(session) {
  const buttons = await listButtons(session)
  for (const btn of buttons) {
    const label = (btn.text || btn.ariaLabel || '').trim()
    if (!label) continue
    if (LEGACY_PRESET_REGEX.test(label)) continue
    if (label === EXACT_RESET_CAKE || label === EXACT_RETURN_TO_EXPLORE) continue
    if (CUT_MODE_ENTRY_REGEX.test(label)) {
      return btn
    }
  }
  return null
}

export async function probeCapabilities(session) {
  const buttons = await listButtons(session)
  const text = await getVisibleText(session)
  const legacyBtn = buttons.find((b) => LEGACY_PRESET_REGEX.test(b.text || b.ariaLabel))
  const cutModeBtn = await findCutModeButton(session)
  const returnBtn = buttons.find(
    (b) => (b.text || '').includes(EXACT_RETURN_TO_EXPLORE),
  )
  const resetBtn = buttons.find((b) => (b.text || '').includes(EXACT_RESET_CAKE))

  return {
    buttons: buttons.map((b) => b.text),
    hasLegacyPresetButton: Boolean(legacyBtn),
    legacyPresetLabel: legacyBtn?.text || null,
    hasCutModeEntry: Boolean(cutModeBtn),
    cutModeLabel: cutModeBtn?.text || null,
    cutModeBtn,
    hasReturnToExplore: Boolean(returnBtn),
    hasResetCake: Boolean(resetBtn),
    hasExactCutPrompt: text.includes(EXACT_CUT_PROMPT),
    hasSliceMessage: text.includes(EXACT_SLICE_MESSAGE),
    hasAllSlicesServed: text.includes(EXACT_ALL_SLICES_SERVED),
  }
}

export async function requireCutModeControl(session) {
  const caps = await probeCapabilities(session)
  if (caps.hasExactCutPrompt) {
    return { alreadyInCutMode: true, button: null, caps }
  }
  if (!caps.hasCutModeEntry) {
    if (caps.hasLegacyPresetButton) {
      throw m2Missing(
        `Expected M2 Cut Mode control, but legacy preset button "${caps.legacyPresetLabel}" is still active and Cut Mode toggle is missing`,
        { caps },
      )
    }
    throw m2Missing('M2 Cut Mode entry control is missing in cake phase', { caps })
  }
  return { alreadyInCutMode: false, button: caps.cutModeBtn, caps }
}

export async function enterCutMode(session, { touch = false, reducedMotion = false } = {}) {
  const { alreadyInCutMode, button } = await requireCutModeControl(session)
  if (!alreadyInCutMode && button) {
    if (touch) {
      await tapTouch(session, button.cx, button.cy)
    } else {
      await clickMouse(session, button.cx, button.cy)
    }
    await sleep(reducedMotion ? 320 : 850)
  }

  const caps = await probeCapabilities(session)
  if (caps.hasLegacyPresetButton) {
    throw m2Behavior(
      `Legacy preset button "${caps.legacyPresetLabel}" must not exist in M2 Cut Mode`,
      { caps },
    )
  }
  if (!caps.hasExactCutPrompt && !caps.hasAllSlicesServed) {
    throw m2Missing(
      `Cut Mode entered but exact prompt "${EXACT_CUT_PROMPT}" is missing`,
      { caps },
    )
  }
  if (!caps.hasReturnToExplore) {
    throw m2Missing(
      `Cut Mode entered but "${EXACT_RETURN_TO_EXPLORE}" button is missing`,
      { caps },
    )
  }
  return caps
}

export async function returnToExplore(session, { touch = false, reducedMotion = false } = {}) {
  const btn = await getButtonRect(session, EXACT_RETURN_TO_EXPLORE)
  if (!btn) {
    const caps = await probeCapabilities(session)
    throw m2Missing(`"${EXACT_RETURN_TO_EXPLORE}" button not found`, { caps })
  }
  if (touch) {
    await tapTouch(session, btn.cx, btn.cy)
  } else {
    await clickMouse(session, btn.cx, btn.cy)
  }
  await sleep(reducedMotion ? 280 : 750)
  const text = await getVisibleText(session)
  if (text.includes(EXACT_CUT_PROMPT)) {
    throw m2Behavior(`Prompt "${EXACT_CUT_PROMPT}" remained visible after "${EXACT_RETURN_TO_EXPLORE}"`)
  }
}

export async function resetCake(session, { touch = false, reducedMotion = false } = {}) {
  const btn = await getButtonRect(session, EXACT_RESET_CAKE)
  if (!btn) {
    const caps = await probeCapabilities(session)
    if (caps.hasLegacyPresetButton || !caps.hasCutModeEntry) {
      throw m2Missing(`"${EXACT_RESET_CAKE}" control missing (pre-M2 state)`, { caps })
    }
    throw m2Missing(`"${EXACT_RESET_CAKE}" button not found`, { caps })
  }
  if (touch) {
    await tapTouch(session, btn.cx, btn.cy)
  } else {
    await clickMouse(session, btn.cx, btn.cy)
  }
  await sleep(reducedMotion ? 260 : 600)
}

export async function captureCakeSnapshot(session, savePath = null) {
  const audit = await getLayoutAudit(session)
  const pngBuffer = await capturePng(session, savePath ? { savePath } : {})
  const img = decodePng(pngBuffer)
  const stageROI = computeStageROI(audit, img.width, img.height)
  const bounds = brightCakeBounds(img, stageROI)
  return { img, pngBuffer, audit, stageROI, bounds }
}

export function strokePointsForAngle(bounds, angleDeg, rStartFrac = 0.92, rEndFrac = 0.08) {
  const rad = (angleDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return {
    from: {
      x: bounds.cx + bounds.rx * rStartFrac * cos,
      y: bounds.cy + bounds.ry * rStartFrac * sin,
    },
    to: {
      x: bounds.cx + bounds.rx * rEndFrac * cos,
      y: bounds.cy + bounds.ry * rEndFrac * sin,
    },
  }
}

export async function drawRadialStroke(
  session,
  bounds,
  angleDeg,
  {
    touch = false,
    rStartFrac = 0.92,
    rEndFrac = 0.08,
    steps = 18,
    stepDelayMs = 12,
    pauseBeforeReleaseMs = 0,
    release = true,
    cancel = false,
    onMidpoint = null,
  } = {},
) {
  const { from, to } = strokePointsForAngle(bounds, angleDeg, rStartFrac, rEndFrac)
  if (touch) {
    await dragTouch(session, from, to, {
      steps,
      stepDelayMs,
      pauseBeforeEndMs: pauseBeforeReleaseMs,
      cancel,
      onMidpoint,
    })
  } else {
    await dragMouse(session, from, to, {
      steps,
      stepDelayMs,
      pauseBeforeReleaseMs,
      release,
      onMidpoint,
    })
  }
  return { from, to }
}

export async function performTwoStrokeCut(
  session,
  bounds,
  angle1Deg,
  angle2Deg,
  { touch = false, reducedMotion = false, betweenDelayMs = 120, settleMs = null } = {},
) {
  await drawRadialStroke(session, bounds, angle1Deg, { touch })
  await sleep(betweenDelayMs)
  await drawRadialStroke(session, bounds, angle2Deg, { touch })
  await sleep(settleMs ?? (reducedMotion ? 300 : 650))
}

export function assertNoSevereErrors(session, contextLabel, category = 'INFRA_ERROR') {
  const errs = session.getErrors()
  if (errs.length > 0) {
    const summary = errs.map((e) => `[${e.source}] ${e.text}`).join(' | ')
    throw new E2EClassifiedError(
      category,
      `Severe browser/WebGL errors during ${contextLabel}: ${summary}`,
      { errors: errs },
    )
  }
}

export async function ensureCakeExplore(
  session,
  baseUrl,
  {
    width = 1280,
    height = 800,
    deviceScaleFactor = 1,
    mobile = false,
    reducedMotion = false,
    forceReload = false,
    resetCamera = true,
  } = {},
) {
  const sameConfig =
    lastViewConfig &&
    lastViewConfig.session === session &&
    lastViewConfig.width === width &&
    lastViewConfig.height === height &&
    lastViewConfig.deviceScaleFactor === deviceScaleFactor &&
    lastViewConfig.mobile === mobile &&
    lastViewConfig.reducedMotion === reducedMotion

  const hadErrors = session.getErrors().length > 0
  const touch = Boolean(mobile)

  if (sameConfig && !forceReload && !hadErrors) {
    try {
      const btns = await listButtons(session)
      const inCake = Boolean(findBtnInList(btns, 'Return to the Universe'))
      if (inCake) {
        const retExplore = findBtnInList(btns, EXACT_RETURN_TO_EXPLORE)
        if (retExplore) {
          if (touch) await tapTouch(session, retExplore.cx, retExplore.cy)
          else await clickMouse(session, retExplore.cx, retExplore.cy)
          await sleep(reducedMotion ? 180 : 420)
        }
        const afterExploreBtns = retExplore ? await listButtons(session) : btns
        const resetCakeBtn = findBtnInList(afterExploreBtns, EXACT_RESET_CAKE)
        if (resetCakeBtn) {
          if (touch) await tapTouch(session, resetCakeBtn.cx, resetCakeBtn.cy)
          else await clickMouse(session, resetCakeBtn.cx, resetCakeBtn.cy)
          await sleep(reducedMotion ? 140 : 300)
        }
        const resetCandlesBtn = findBtnInList(afterExploreBtns, 'Reset Candles')
        if (resetCandlesBtn) {
          if (touch) await tapTouch(session, resetCandlesBtn.cx, resetCandlesBtn.cy)
          else await clickMouse(session, resetCandlesBtn.cx, resetCandlesBtn.cy)
          await sleep(reducedMotion ? 120 : 250)
        }
        if (resetCamera) {
          const resetViewBtn = await getButtonRect(session, 'Reset View')
          if (resetViewBtn) {
            if (touch) await tapTouch(session, resetViewBtn.cx, resetViewBtn.cy)
            else await clickMouse(session, resetViewBtn.cx, resetViewBtn.cy)
            await sleep(reducedMotion ? 160 : 420)
          }
        }
        const text = await getVisibleText(session)
        if (
          text.includes('Make a wish, birthday girl.') &&
          !text.includes(EXACT_SLICE_MESSAGE) &&
          !text.includes(EXACT_ALL_SLICES_SERVED)
        ) {
          session.clearDiagnostics()
          return
        }
      }
    } catch {
      // Fallback to full reset below
    }
  }

  await resetToOpening(session, baseUrl, {
    width,
    height,
    deviceScaleFactor,
    mobile,
    reducedMotion,
    forceReload,
  })
  await enterUniverse(session, { touch, reducedMotion })
  await enterCakePhase(session, { touch, reducedMotion })
}

export async function prepareToCutMode(
  session,
  baseUrl,
  {
    width = 1280,
    height = 800,
    deviceScaleFactor = 1,
    mobile = false,
    reducedMotion = false,
    withWish = false,
  } = {},
) {
  await ensureCakeExplore(session, baseUrl, {
    width,
    height,
    deviceScaleFactor,
    mobile,
    reducedMotion,
    resetCamera: false,
  })
  if (withWish) {
    await lightAllCandles(session, { touch: mobile, reducedMotion })
    await makeWish(session, { touch: mobile, reducedMotion })
  }
  await enterCutMode(session, { touch: mobile, reducedMotion })
  return captureCakeSnapshot(session)
}

export {
  brightCakeBounds,
  capturePng,
  changedPixelRatio,
  clickByText,
  clickMouse,
  colorVarianceStats,
  computeBandROI,
  computeStageROI,
  decodePng,
  dragMouse,
  dragTouch,
  getButtonRect,
  getLayoutAudit,
  getVisibleText,
  listButtons,
  meanAbsDiff,
  moveMouse,
  setReducedMotion,
  setViewport,
  sleep,
  tapByText,
  tapTouch,
  wheelZoom,
}
