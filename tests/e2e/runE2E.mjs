import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  capturePng,
  changedPixelRatio,
  clickByText,
  colorVarianceStats,
  computeStageROI,
  decodePng,
  dragMouse,
  getLayoutAudit,
  launchHeadlessBrowser,
  setReducedMotion,
  sleep,
  startPreviewServer,
  tapByText,
} from './cdpRunner.mjs'
import { getChecks16 } from './checks16.mjs'
import {
  E2EClassifiedError,
  assertNoSevereErrors,
  captureCakeSnapshot,
  enterCakePhase,
  enterUniverse,
  invalidateViewReuse,
  lightAllCandles,
  makeWish,
  probeCapabilities,
  resetToOpening,
} from './helpers.mjs'
import { getTier1Tests } from './tier1.mjs'
import { getTier2Tests } from './tier2.mjs'
import { getTier3Tests } from './tier3.mjs'
import { getTier4Tests } from './tier4.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..')

function parseArgs(argv) {
  const opts = {
    selfTest: false,
    tier: 'all',
    url: null,
    report: null,
    artifactsDir: null,
  }
  for (const arg of argv) {
    if (arg === '--self-test' || arg === '--dry-check') {
      opts.selfTest = true
    } else if (arg.startsWith('--tier=')) {
      opts.tier = arg.slice('--tier='.length).trim()
    } else if (arg.startsWith('--url=')) {
      opts.url = arg.slice('--url='.length).trim()
    } else if (arg.startsWith('--report=')) {
      opts.report = arg.slice('--report='.length).trim()
    } else if (arg.startsWith('--artifacts-dir=')) {
      opts.artifactsDir = arg.slice('--artifacts-dir='.length).trim()
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        [
          'Usage: node tests/e2e/runE2E.mjs [options]',
          '  --self-test | --dry-check     Validate preview server, SwiftShader WebGL2, PNG ROI diff, mobile touch, reduced-motion, and R1 baseline',
          '  --tier=1|2|3|4|checks16|all   Run selected test tier(s) (default: all)',
          '  --url=<url>                   Use an already running preview/dev server URL',
          '  --report=<path>               Write JSON summary report to <path>',
          '  --artifacts-dir=<dir>         Save captured PNG screenshots to <dir> (default uses os.tmpdir() and cleans up)',
        ].join('\n'),
      )
      process.exit(0)
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`)
    }
  }

  const validTiers = new Set(['1', '2', '3', '4', 'checks16', 'all'])
  if (!validTiers.has(opts.tier)) {
    throw new Error(`Invalid --tier="${opts.tier}". Expected one of: 1, 2, 3, 4, checks16, all`)
  }
  return opts
}

async function runSelfTest({ session, baseUrl, browserInfo, previewInfo, artifactsDir }) {
  const checks = []
  const record = (name, ok, detail) => {
    checks.push({ name, ok, detail })
    const badge = ok ? 'PASS' : 'FAIL'
    console.log(`[SELF-TEST] ${badge} ${name}: ${detail}`)
  }

  record(
    'preview-server',
    Boolean(baseUrl),
    previewInfo.pid ? `Vite preview listening at ${baseUrl} (PID ${previewInfo.pid})` : `Using override URL ${baseUrl}`,
  )
  record(
    'headless-browser',
    Boolean(browserInfo.pid),
    `${path.basename(browserInfo.executablePath)} (PID ${browserInfo.pid})`,
  )

  // 1. Desktop Opening + WebGL2 SwiftShader + PNG decode
  const openAudit = await resetToOpening(session, baseUrl, {
    width: 1280,
    height: 800,
    mobile: false,
    reducedMotion: false,
  })
  const webgl2Ok = openAudit.webglOk && !openAudit.webglContextLost
  record(
    'webgl2-swiftshader',
    webgl2Ok,
    `webglOk=${openAudit.webglOk}, renderer="${openAudit.renderer}", canvas=${openAudit.canvasRect?.width}x${openAudit.canvasRect?.height}`,
  )

  const pngOpenBuf = await capturePng(session, {
    savePath: path.join(artifactsDir, 'selftest-opening.png'),
  })
  const pngOpen = decodePng(pngOpenBuf)
  const openStats = colorVarianceStats(pngOpen, {
    x: 0,
    y: 0,
    width: pngOpen.width,
    height: pngOpen.height,
  })
  const pngOk = pngOpen.width === 1280 && pngOpen.height === 800 && openStats.stdDevLum > 4
  record(
    'png-decoder-opening',
    pngOk,
    `${pngOpen.width}x${pngOpen.height}, meanLum=${openStats.meanLum.toFixed(1)}, stdDev=${openStats.stdDevLum.toFixed(1)}`,
  )

  // 2. Reduced-motion media emulation check
  await setReducedMotion(session, true)
  const rmAudit = await getLayoutAudit(session)
  await setReducedMotion(session, false)
  record(
    'prefers-reduced-motion',
    rmAudit.reducedMotionMatches === true,
    `matchMedia(reduce)=${rmAudit.reducedMotionMatches}`,
  )

  // 3. Mobile 390x844 touch emulation check
  await resetToOpening(session, baseUrl, {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
    reducedMotion: false,
  })
  const tapped = await tapByText(session, 'Enter Your Universe')
  await sleep(450)
  const mobileAudit = await getLayoutAudit(session)
  const mobileOk = Boolean(tapped) && mobileAudit.vw === 390 && mobileAudit.vh === 844 && !mobileAudit.horizontalOverflow
  record(
    'mobile-touch-390x844',
    mobileOk,
    `vw=${mobileAudit.vw}, vh=${mobileAudit.vh}, dpr=${mobileAudit.dpr}, overflow=${mobileAudit.horizontalOverflow}`,
  )

  // 4. R1 Baseline Smoke + PNG ROI diff on Desktop
  await resetToOpening(session, baseUrl, { width: 1280, height: 800, mobile: false })
  await enterUniverse(session)
  await enterCakePhase(session)
  await lightAllCandles(session)
  await makeWish(session)

  const beforeOrbit = await captureCakeSnapshot(
    session,
    path.join(artifactsDir, 'selftest-cake-before-orbit.png'),
  )
  await dragMouse(
    session,
    { x: beforeOrbit.bounds.cx - 100, y: beforeOrbit.bounds.cy },
    { x: beforeOrbit.bounds.cx + 100, y: beforeOrbit.bounds.cy },
  )
  await sleep(350)
  const afterOrbit = await captureCakeSnapshot(
    session,
    path.join(artifactsDir, 'selftest-cake-after-orbit.png'),
  )
  const orbitDiff = changedPixelRatio(
    beforeOrbit.img,
    afterOrbit.img,
    computeStageROI(beforeOrbit.audit, beforeOrbit.img.width, beforeOrbit.img.height),
  )
  await clickByText(session, 'Top View')
  await sleep(700)
  await clickByText(session, 'Front View')
  await sleep(600)
  assertNoSevereErrors(session, 'self-test R1 baseline', 'R1_BASELINE_FAILED')

  const r1Ok = orbitDiff > 0.04
  record(
    'r1-baseline-and-roi-diff',
    r1Ok,
    `Explore orbit ROI changedPixelRatio=${orbitDiff.toFixed(4)}, severeErrors=0`,
  )

  // 5. Probe M2 readiness
  const caps = await probeCapabilities(session)
  const m2Ready = caps.hasCutModeEntry && !caps.hasLegacyPresetButton
  const readiness = m2Ready ? 'M2_READY' : 'PRE_M2_DETECTED'
  console.log(
    `[SELF-TEST] INFO m2-readiness: ${readiness} (hasCutModeEntry=${caps.hasCutModeEntry}, hasLegacyPresetButton=${caps.hasLegacyPresetButton}, buttons=${JSON.stringify(caps.buttons)})`,
  )

  const allInfraPassed = checks.every((c) => c.ok)
  return {
    passed: allInfraPassed,
    readiness,
    checks,
    capabilities: caps,
  }
}

async function runTestList(groupName, tests, ctx) {
  const results = []
  for (const test of tests) {
    const start = Date.now()
    try {
      await test.run(ctx)
      const durationMs = Date.now() - start
      results.push({
        group: groupName,
        id: test.id,
        feature: test.feature || test.viewport || groupName,
        title: test.title,
        status: 'pass',
        category: null,
        message: 'OK',
        durationMs,
      })
      console.log(`  PASS ${test.id} (${durationMs}ms) - ${test.title}`)
    } catch (err) {
      const durationMs = Date.now() - start
      const category =
        err instanceof E2EClassifiedError
          ? err.category
          : /WebGL|CDP|timeout|Eval failed/i.test(err?.message || '')
            ? 'INFRA_ERROR'
            : 'M2_BEHAVIOR_FAILED'
      const message = err?.message || String(err)
      if (category !== 'M2_CONTRACT_MISSING') {
        invalidateViewReuse()
      }
      results.push({
        group: groupName,
        id: test.id,
        feature: test.feature || test.viewport || groupName,
        title: test.title,
        status: 'fail',
        category,
        message,
        durationMs,
      })
      console.log(`  FAIL ${test.id} [${category}] (${durationMs}ms) - ${message}`)
    }
  }
  return results
}

function summarizeResults(results) {
  const byGroup = {}
  const byCategory = {
    INFRA_ERROR: 0,
    R1_BASELINE_FAILED: 0,
    M2_CONTRACT_MISSING: 0,
    M2_BEHAVIOR_FAILED: 0,
  }
  let passed = 0
  let failed = 0

  for (const r of results) {
    if (!byGroup[r.group]) {
      byGroup[r.group] = { total: 0, passed: 0, failed: 0 }
    }
    byGroup[r.group].total += 1
    if (r.status === 'pass') {
      passed += 1
      byGroup[r.group].passed += 1
    } else {
      failed += 1
      byGroup[r.group].failed += 1
      if (r.category && byCategory[r.category] !== undefined) {
        byCategory[r.category] += 1
      } else {
        byCategory.M2_BEHAVIOR_FAILED += 1
      }
    }
  }

  return {
    total: results.length,
    passed,
    failed,
    byGroup,
    byCategory,
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const usingTempArtifacts = !opts.artifactsDir
  const artifactsDir = opts.artifactsDir
    ? path.resolve(opts.artifactsDir)
    : path.join(os.tmpdir(), `ankita-e2e-artifacts-${process.pid}-${Date.now()}`)

  fs.mkdirSync(artifactsDir, { recursive: true })

  let preview = null
  let browser = null

  const cleanup = async () => {
    const b = browser
    const p = preview
    browser = null
    preview = null
    if (b) {
      try {
        await b.close()
      } catch {
        // Best-effort cleanup
      }
    }
    if (p) {
      try {
        await p.close()
      } catch {
        // Best-effort cleanup
      }
    }
    if (usingTempArtifacts && fs.existsSync(artifactsDir)) {
      fs.rmSync(artifactsDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 })
    }
  }

  const onSignal = () => {
    cleanup().finally(() => {
      process.exit(130)
    })
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  try {
    preview = await startPreviewServer({ cwd: WORKSPACE_ROOT, urlOverride: opts.url })
    browser = await launchHeadlessBrowser()

    const ctx = {
      session: browser.session,
      baseUrl: preview.url,
      artifactsDir,
    }

    if (opts.selfTest) {
      const selfReport = await runSelfTest({
        session: browser.session,
        baseUrl: preview.url,
        browserInfo: browser,
        previewInfo: preview,
        artifactsDir,
      })

      if (opts.report) {
        fs.mkdirSync(path.dirname(path.resolve(opts.report)), { recursive: true })
        fs.writeFileSync(path.resolve(opts.report), JSON.stringify(selfReport, null, 2))
      }

      console.log(
        `\n[SELF-TEST SUMMARY] passed=${selfReport.passed} readiness=${selfReport.readiness}`,
      )
      process.exitCode = selfReport.passed ? 0 : 1
      return
    }

    const groups = []
    if (opts.tier === '1' || opts.tier === 'all') {
      groups.push(['Tier 1 (Isolated Features)', getTier1Tests()])
    }
    if (opts.tier === '2' || opts.tier === 'all') {
      groups.push(['Tier 2 (Boundary & Corner Cases)', getTier2Tests()])
    }
    if (opts.tier === '3' || opts.tier === 'all') {
      groups.push(['Tier 3 (Cross-Feature Pairwise)', getTier3Tests()])
    }
    if (opts.tier === '4' || opts.tier === 'all') {
      groups.push(['Tier 4 (Real-World Scenarios)', getTier4Tests()])
    }
    if (opts.tier === 'checks16' || opts.tier === 'all') {
      groups.push(['Interactive 16 Checks (CHK-01..CHK-16)', getChecks16()])
    }

    const allResults = []
    for (const [groupName, tests] of groups) {
      console.log(`\n=== ${groupName} (${tests.length} tests) ===`)
      const res = await runTestList(groupName, tests, ctx)
      allResults.push(...res)
    }

    const summary = summarizeResults(allResults)
    console.log('\n================ E2E SUMMARY ================')
    console.log(`Total: ${summary.total} | Passed: ${summary.passed} | Failed: ${summary.failed}`)
    for (const [g, stats] of Object.entries(summary.byGroup)) {
      console.log(`  - ${g}: ${stats.passed}/${stats.total} passed (${stats.failed} failed)`)
    }
    console.log('Failure Categories:', JSON.stringify(summary.byCategory))

    const chkResults = allResults.filter((r) => r.id.startsWith('CHK-'))
    if (chkResults.length > 0) {
      console.log('\n--- 16 Interactive Checks Breakdown ---')
      for (const c of chkResults) {
        console.log(
          `  ${c.id}: ${c.status.toUpperCase()}${c.category ? ` [${c.category}]` : ''} - ${c.message}`,
        )
      }
    }

    if (opts.report) {
      fs.mkdirSync(path.dirname(path.resolve(opts.report)), { recursive: true })
      fs.writeFileSync(
        path.resolve(opts.report),
        JSON.stringify({ summary, results: allResults }, null, 2),
      )
    }

    process.exitCode = summary.failed === 0 ? 0 : 1
  } finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    await cleanup()
  }
}

main().catch((err) => {
  console.error('[E2E FATAL]', err)
  process.exit(1)
})
