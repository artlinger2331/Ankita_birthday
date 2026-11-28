import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const ESC_CHAR = String.fromCharCode(27)
const ANSI_PATTERN = new RegExp(`${ESC_CHAR}\\[[0-9;?]*[A-Za-z]`, 'g')

export function stripAnsi(text) {
  return String(text).replace(ANSI_PATTERN, '')
}

export function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      server.close((err) => {
        if (err) reject(err)
        else resolve(port)
      })
    })
  })
}

function killProcessTree(proc) {
  if (!proc) return
  if (proc.pid != null) {
    if (process.platform === 'win32') {
      try {
        execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        })
      } catch {
        // Process may already have exited
      }
    } else {
      try {
        proc.kill('SIGKILL')
      } catch {
        // Process may already have exited
      }
    }
  }
  try {
    proc.stdout?.destroy()
  } catch {
    // Ignore stream destroy errors
  }
  try {
    proc.stderr?.destroy()
  } catch {
    // Ignore stream destroy errors
  }
}

async function waitForExit(proc, timeoutMs = 1500) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return
  let timer = null
  await Promise.race([
    new Promise((resolve) => {
      proc.once('exit', () => {
        if (timer) clearTimeout(timer)
        resolve()
      })
    }),
    new Promise((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    }),
  ])
  try {
    proc.unref()
  } catch {
    // Ignore unref errors
  }
}

export async function startPreviewServer({ cwd, urlOverride } = {}) {
  if (urlOverride) {
    return {
      url: urlOverride.replace(/\/$/, ''),
      pid: null,
      close: async () => {},
    }
  }

  const rootDir = cwd || process.cwd()
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!fs.existsSync(viteBin)) {
    throw new Error(`Vite CLI not found at ${viteBin}`)
  }

  const port = await getFreePort()
  const expectedUrl = `http://127.0.0.1:${port}`
  const proc = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: rootDir,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  let output = ''
  const readyUrl = await new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        reject(new Error(`Timed out waiting for vite preview on ${expectedUrl}. Output:\n${output}`))
      }
    }, 15000)

    const onData = (chunk) => {
      output += stripAnsi(chunk.toString('utf8'))
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/)
      if (match && !settled) {
        settled = true
        clearTimeout(timer)
        resolve(`http://127.0.0.1:${match[1]}`)
      }
    }

    proc.stdout.on('data', onData)
    proc.stderr.on('data', onData)
    proc.once('error', (err) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(err)
      }
    })
    proc.once('exit', (code) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(new Error(`vite preview exited early with code ${code}. Output:\n${output}`))
      }
    })
  })

  return {
    url: readyUrl,
    pid: proc.pid ?? null,
    close: async () => {
      killProcessTree(proc)
      await waitForExit(proc, 2000)
    },
  }
}

export function findBrowserExecutable() {
  const candidates = [
    process.env.E2E_BROWSER_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  throw new Error(
    `No headless Chromium executable found. Checked: ${candidates.join(', ')}. Set E2E_BROWSER_PATH to override.`,
  )
}

const BENIGN_THREE_DEPRECATION_PATTERNS = [
  /THREE\.Clock/i,
  /iridescenceThicknessRange/i,
]

export function isBenignConsoleWarning(text) {
  return BENIGN_THREE_DEPRECATION_PATTERNS.some((pattern) => pattern.test(text))
}

export class CdpSession {
  constructor(wsUrl) {
    this.wsUrl = wsUrl
    this.ws = null
    this.nextId = 1
    this.pending = new Map()
    this.listeners = new Map()
    this.errors = []
    this.warnings = []
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl)
      this.ws = ws

      const onOpen = () => {
        ws.removeEventListener('error', onError)
        resolve()
      }
      const onError = (event) => {
        ws.removeEventListener('open', onOpen)
        reject(new Error(`CDP WebSocket error: ${event?.message || 'connection failed'}`))
      }

      ws.addEventListener('open', onOpen)
      ws.addEventListener('error', onError)

      ws.addEventListener('message', (event) => {
        let msg
        try {
          msg = JSON.parse(String(event.data))
        } catch {
          return
        }

        if (msg.id != null) {
          const entry = this.pending.get(msg.id)
          if (entry) {
            this.pending.delete(msg.id)
            clearTimeout(entry.timer)
            if (msg.error) {
              entry.reject(new Error(`CDP ${entry.method} failed: ${msg.error.message} (${msg.error.code})`))
            } else {
              entry.resolve(msg.result)
            }
          }
          return
        }

        if (msg.method) {
          const set = this.listeners.get(msg.method)
          if (set) {
            for (const fn of set) {
              try {
                fn(msg.params || {})
              } catch {
                // Keep event loop resilient
              }
            }
          }
        }
      })

      ws.addEventListener('close', () => {
        for (const [id, entry] of this.pending.entries()) {
          clearTimeout(entry.timer)
          entry.reject(new Error(`CDP WebSocket closed before response for ${entry.method} (#${id})`))
        }
        this.pending.clear()
      })
    })

    this._installDiagnostics()
    await this.send('Page.enable')
    await this.send('Runtime.enable')
    await this.send('DOM.enable')
    await this.send('Log.enable')
  }

  _installDiagnostics() {
    this.on('Runtime.exceptionThrown', (params) => {
      const details = params.exceptionDetails || {}
      const text =
        details.exception?.description ||
        details.text ||
        'Uncaught Runtime exception'
      this.errors.push({
        source: 'pageerror',
        text,
        url: details.url || '',
        line: details.lineNumber ?? null,
      })
    })

    this.on('Runtime.consoleAPICalled', (params) => {
      const type = params.type || 'log'
      const args = Array.isArray(params.args) ? params.args : []
      const text = args
        .map((arg) => {
          if (arg.value !== undefined) return String(arg.value)
          if (arg.description) return String(arg.description)
          return `[${arg.type || 'object'}]`
        })
        .join(' ')

      if (!text) return

      if (type === 'warning') {
        if (isBenignConsoleWarning(text)) {
          this.warnings.push({ source: 'console.warn(allowlisted)', text })
        } else {
          this.warnings.push({ source: 'console.warn', text })
        }
        return
      }

      const looksSevere =
        type === 'error' ||
        /WEBGL|GL_INVALID|Shader Error|THREE\.WebGL|Uncaught/i.test(text)

      if (looksSevere) {
        this.errors.push({ source: `console.${type}`, text })
      }
    })

    this.on('Log.entryAdded', (params) => {
      const entry = params.entry || {}
      const text = entry.text || ''
      if (!text) return
      if (entry.level === 'error') {
        if (entry.source === 'network' && /favicon\.ico/i.test(entry.url || text)) {
          return
        }
        this.errors.push({
          source: `log.${entry.source || 'browser'}`,
          text,
          url: entry.url || '',
        })
      } else if (entry.level === 'warning') {
        this.warnings.push({
          source: `log.${entry.source || 'browser'}`,
          text,
        })
      }
    })
  }

  on(method, fn) {
    let set = this.listeners.get(method)
    if (!set) {
      set = new Set()
      this.listeners.set(method, set)
    }
    set.add(fn)
    return () => {
      set.delete(fn)
    }
  }

  send(method, params = {}, timeoutMs = 15000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`Cannot send CDP ${method}: WebSocket is not open`))
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP timeout after ${timeoutMs}ms for ${method}`))
      }, timeoutMs)

      this.pending.set(id, { method, resolve, reject, timer })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  clearDiagnostics() {
    this.errors.length = 0
    this.warnings.length = 0
  }

  getErrors() {
    return [...this.errors]
  }

  getWarnings() {
    return [...this.warnings]
  }

  async close() {
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close()
        }
      } catch {
        // Ignore close errors
      }
      this.ws = null
    }
  }
}

export async function launchHeadlessBrowser() {
  const executablePath = findBrowserExecutable()
  const uniqueSuffix = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const userDataDir = path.join(os.tmpdir(), `ankita-e2e-${uniqueSuffix}`)
  fs.mkdirSync(userDataDir, { recursive: true })

  const args = [
    '--headless=new',
    '--no-sandbox',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ]

  const proc = spawn(executablePath, args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let stderrBuf = ''
  let devToolsUrl = ''
  try {
    devToolsUrl = await new Promise((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          reject(new Error(`Timed out waiting for DevTools listening URL. stderr:\n${stderrBuf}`))
        }
      }, 15000)

      const onData = (chunk) => {
        stderrBuf += chunk.toString('utf8')
        const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (match && !settled) {
          settled = true
          clearTimeout(timer)
          resolve(match[1])
        }
      }

      proc.stderr.on('data', onData)
      proc.stdout.on('data', onData)
      proc.once('error', (err) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(err)
        }
      })
      proc.once('exit', (code) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(new Error(`Browser exited early with code ${code}. stderr:\n${stderrBuf}`))
        }
      })
    })

    const parsedWs = new URL(devToolsUrl)
    const httpBase = `http://127.0.0.1:${parsedWs.port}`

    let pageTargetWs = null
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const res = await fetch(`${httpBase}/json/list`, {
        headers: { Connection: 'close' },
      })
      const targets = await res.json()
      const pageTarget = Array.isArray(targets)
        ? targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl)
        : null
      if (pageTarget) {
        pageTargetWs = pageTarget.webSocketDebuggerUrl
        break
      }
      await sleep(100)
    }

    if (!pageTargetWs) {
      const created = await fetch(`${httpBase}/json/new?about:blank`, {
        method: 'PUT',
        headers: { Connection: 'close' },
      })
      const target = await created.json()
      pageTargetWs = target.webSocketDebuggerUrl
    }

    if (!pageTargetWs) {
      throw new Error('Failed to acquire CDP page WebSocket target')
    }

    const session = new CdpSession(pageTargetWs)
    await session.connect()

    const close = async () => {
      try {
        await session.send('Browser.close', {}, 1200)
      } catch {
        // Ignore if browser already closing
      }
      await session.close()
      killProcessTree(proc)
      await waitForExit(proc, 1500)
      try {
        fs.rmSync(userDataDir, {
          recursive: true,
          force: true,
          maxRetries: 8,
          retryDelay: 120,
        })
      } catch {
        // Best-effort temp dir removal
      }
    }

    return {
      executablePath,
      pid: proc.pid ?? null,
      userDataDir,
      session,
      close,
    }
  } catch (err) {
    killProcessTree(proc)
    await waitForExit(proc, 1500)
    fs.rmSync(userDataDir, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 120,
    })
    throw err
  }
}

export async function evalExpr(session, expression) {
  const result = await session.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })
  if (result.exceptionDetails) {
    const desc =
      result.exceptionDetails.exception?.description ||
      result.exceptionDetails.text ||
      'Runtime evaluation exception'
    throw new Error(`Eval failed: ${desc}`)
  }
  return result.result?.value
}

export async function navigateTo(session, url, settleMs = 450) {
  let loadFired = false
  const unsub = session.on('Page.loadEventFired', () => {
    loadFired = true
  })
  try {
    const currentHref = await evalExpr(session, 'window.location.href').catch(() => '')
    const normCurrent = String(currentHref || '').replace(/\/$/, '')
    const normTarget = String(url).replace(/\/$/, '')
    if (normCurrent && normCurrent === normTarget) {
      await session.send('Page.reload', { ignoreCache: true })
    } else {
      const nav = await session.send('Page.navigate', { url })
      if (nav && nav.frameId && !nav.loaderId) {
        await session.send('Page.reload', { ignoreCache: true })
      }
    }
    const deadline = Date.now() + 12000
    while (!loadFired && Date.now() < deadline) {
      await sleep(30)
    }
    await sleep(settleMs)
  } finally {
    unsub()
  }
}

export async function setViewport(session, { width, height, deviceScaleFactor = 1, mobile = false }) {
  await session.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor,
    mobile,
    screenWidth: width,
    screenHeight: height,
  })
  await session.send('Emulation.setTouchEmulationEnabled', {
    enabled: mobile,
    maxTouchPoints: mobile ? 5 : 1,
  })
  await session.send('Emulation.setEmitTouchEventsForMouse', {
    enabled: mobile,
    configuration: mobile ? 'mobile' : 'desktop',
  })
}

export async function setReducedMotion(session, enabled) {
  await session.send('Emulation.setEmulatedMedia', {
    features: enabled
      ? [{ name: 'prefers-reduced-motion', value: 'reduce' }]
      : [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  })
}

export async function getVisibleText(session) {
  return evalExpr(
    session,
    `(() => (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').trim())()`,
  )
}

export async function listButtons(session) {
  return evalExpr(
    session,
    `(() => {
      const els = Array.from(document.querySelectorAll('button, [role="button"]'));
      return els.map((el) => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        const visible =
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          parseFloat(style.opacity || '1') > 0.02 &&
          rect.width > 1 &&
          rect.height > 1;
        const text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
        return {
          text,
          ariaLabel: el.getAttribute('aria-label') || '',
          ariaPressed: el.getAttribute('aria-pressed'),
          disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true'),
          visible,
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
          cx: rect.left + rect.width / 2,
          cy: rect.top + rect.height / 2,
        };
      }).filter((item) => item.visible);
    })()`,
  )
}

export async function getButtonRect(session, matcher, { exclude = null } = {}) {
  const buttons = await listButtons(session)
  const matches = (value) => {
    if (!value) return false
    if (typeof matcher === 'string') {
      return value === matcher || value.includes(matcher)
    }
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

export async function moveMouse(session, x, y) {
  await session.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: Math.round(x),
    y: Math.round(y),
    buttons: 0,
  })
}

export async function clickMouse(session, x, y) {
  const px = Math.round(x)
  const py = Math.round(y)
  await session.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: px,
    y: py,
    buttons: 0,
  })
  await session.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: px,
    y: py,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await sleep(18)
  await session.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: px,
    y: py,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

export async function clickByText(session, matcher, options = {}) {
  const btn = await getButtonRect(session, matcher, options)
  if (!btn) {
    return null
  }
  await clickMouse(session, btn.cx, btn.cy)
  return btn
}

export async function dragMouse(
  session,
  from,
  to,
  { steps = 16, stepDelayMs = 14, release = true, pauseBeforeReleaseMs = 0, onMidpoint = null } = {},
) {
  const x0 = Math.round(from.x)
  const y0 = Math.round(from.y)
  const x1 = Math.round(to.x)
  const y1 = Math.round(to.y)

  await session.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: x0,
    y: y0,
    buttons: 0,
  })
  await sleep(16)
  await session.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: x0,
    y: y0,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  const midStep = Math.floor(steps / 2)
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const xi = Math.round(x0 + (x1 - x0) * t)
    const yi = Math.round(y0 + (y1 - y0) * t)
    await session.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: xi,
      y: yi,
      button: 'left',
      buttons: 1,
    })
    if (stepDelayMs > 0) await sleep(stepDelayMs)
    if (onMidpoint && i === midStep) {
      await onMidpoint()
    }
  }

  if (pauseBeforeReleaseMs > 0) {
    await sleep(pauseBeforeReleaseMs)
  }

  if (release) {
    await session.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: x1,
      y: y1,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    })
  }
}

export async function tapTouch(session, x, y) {
  const px = Math.round(x)
  const py = Math.round(y)
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: px, y: py, id: 0 }],
  })
  await sleep(24)
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
}

export async function tapByText(session, matcher, options = {}) {
  const btn = await getButtonRect(session, matcher, options)
  if (!btn) return null
  await tapTouch(session, btn.cx, btn.cy)
  return btn
}

export async function dragTouch(
  session,
  from,
  to,
  { steps = 16, stepDelayMs = 14, pauseBeforeEndMs = 0, cancel = false, onMidpoint = null } = {},
) {
  const x0 = Math.round(from.x)
  const y0 = Math.round(from.y)
  const x1 = Math.round(to.x)
  const y1 = Math.round(to.y)

  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: x0, y: y0, id: 0 }],
  })
  await sleep(16)

  const midStep = Math.floor(steps / 2)
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const xi = Math.round(x0 + (x1 - x0) * t)
    const yi = Math.round(y0 + (y1 - y0) * t)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: xi, y: yi, id: 0 }],
    })
    if (stepDelayMs > 0) await sleep(stepDelayMs)
    if (onMidpoint && i === midStep) {
      await onMidpoint()
    }
  }

  if (pauseBeforeEndMs > 0) {
    await sleep(pauseBeforeEndMs)
  }

  await session.send('Input.dispatchTouchEvent', {
    type: cancel ? 'touchCancel' : 'touchEnd',
    touchPoints: [],
  })
}

export async function wheelZoom(session, x, y, deltaY) {
  await session.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: Math.round(x),
    y: Math.round(y),
    deltaX: 0,
    deltaY,
  })
}

export async function getLayoutAudit(session) {
  return evalExpr(
    session,
    `(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const docEl = document.documentElement;
      const scrollWidth = docEl ? docEl.scrollWidth : vw;
      const canvases = Array.from(document.querySelectorAll('canvas'));
      const canvasEl = canvases[0] || null;
      const canvasRect = canvasEl ? canvasEl.getBoundingClientRect() : null;
      let webglOk = false;
      let webglContextLost = false;
      let renderer = '';
      if (canvasEl) {
        const gl = canvasEl.getContext('webgl2') || canvasEl.getContext('webgl');
        if (gl) {
          webglContextLost = gl.isContextLost();
          webglOk = !webglContextLost;
          try {
            renderer = String(gl.getParameter(gl.RENDERER) || '');
          } catch {}
        }
      }
      const header = document.querySelector('.cake-header');
      const controls = document.querySelector('.cake-controls');
      const headerRect = header ? header.getBoundingClientRect() : null;
      const controlsRect = controls ? controls.getBoundingClientRect() : null;
      const buttons = Array.from(document.querySelectorAll('button')).map((btn) => {
        const r = btn.getBoundingClientRect();
        const st = window.getComputedStyle(btn);
        const visible = st.display !== 'none' && st.visibility !== 'hidden' && r.width > 1 && r.height > 1;
        return {
          text: (btn.innerText || btn.textContent || '').replace(/\\s+/g, ' ').trim(),
          visible,
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      }).filter((b) => b.visible);

      return {
        vw,
        vh,
        dpr: window.devicePixelRatio,
        scrollWidth,
        horizontalOverflow: scrollWidth > vw + 1,
        canvasCount: canvases.length,
        canvasRect: canvasRect ? {
          left: canvasRect.left,
          top: canvasRect.top,
          width: canvasRect.width,
          height: canvasRect.height,
        } : null,
        webglOk,
        webglContextLost,
        renderer,
        headerBottom: headerRect ? headerRect.bottom : null,
        controlsTop: controlsRect ? controlsRect.top : null,
        buttons,
        reducedMotionMatches: Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
      };
    })()`,
  )
}

export async function capturePng(session, { savePath } = {}) {
  const { data } = await session.send('Page.captureScreenshot', {
    format: 'png',
    optimizeForSpeed: true,
  })
  const buffer = Buffer.from(data, 'base64')
  if (savePath) {
    fs.mkdirSync(path.dirname(savePath), { recursive: true })
    fs.writeFileSync(savePath, buffer)
  }
  return buffer
}

function paethPredictor(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

export function decodePng(buffer) {
  assert(Buffer.isBuffer(buffer), 'decodePng expects a Buffer')
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert(buffer.length >= 33 && buffer.subarray(0, 8).equals(pngSig), 'Invalid PNG signature')

  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let interlace = 0
  const idatChunks = []

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii')
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    if (dataEnd + 4 > buffer.length) break

    const chunkData = buffer.subarray(dataStart, dataEnd)
    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0)
      height = chunkData.readUInt32BE(4)
      bitDepth = chunkData[8]
      colorType = chunkData[9]
      interlace = chunkData[12]
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData)
    } else if (type === 'IEND') {
      break
    }

    offset = dataEnd + 4
  }

  assert(width > 0 && height > 0, 'Missing IHDR dimensions in PNG')
  assert(bitDepth === 8, `Unsupported PNG bitDepth=${bitDepth} (expected 8)`)
  assert(interlace === 0, `Unsupported interlaced PNG (interlace=${interlace})`)
  assert(colorType === 2 || colorType === 6 || colorType === 0 || colorType === 4, `Unsupported PNG colorType=${colorType}`)

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1
  const raw = zlib.inflateSync(Buffer.concat(idatChunks))
  const stride = width * channels
  const expectedLen = height * (stride + 1)
  assert(raw.length >= expectedLen, `Inflated PNG payload too short: ${raw.length} < ${expectedLen}`)

  const recon = new Uint8Array(height * stride)
  for (let y = 0; y < height; y += 1) {
    const rowIn = y * (stride + 1)
    const filterType = raw[rowIn]
    const rowOut = y * stride
    const prevOut = (y - 1) * stride

    for (let x = 0; x < stride; x += 1) {
      const val = raw[rowIn + 1 + x]
      const left = x >= channels ? recon[rowOut + x - channels] : 0
      const up = y > 0 ? recon[prevOut + x] : 0
      const upLeft = y > 0 && x >= channels ? recon[prevOut + x - channels] : 0

      let decoded
      if (filterType === 0) {
        decoded = val
      } else if (filterType === 1) {
        decoded = (val + left) & 0xff
      } else if (filterType === 2) {
        decoded = (val + up) & 0xff
      } else if (filterType === 3) {
        decoded = (val + ((left + up) >> 1)) & 0xff
      } else if (filterType === 4) {
        decoded = (val + paethPredictor(left, up, upLeft)) & 0xff
      } else {
        throw new Error(`Unsupported PNG scanline filter type ${filterType}`)
      }
      recon[rowOut + x] = decoded
    }
  }

  const rgba = new Uint8Array(width * height * 4)
  if (channels === 4) {
    rgba.set(recon)
  } else if (channels === 3) {
    for (let i = 0, j = 0; i < width * height; i += 1, j += 3) {
      const o = i * 4
      rgba[o] = recon[j]
      rgba[o + 1] = recon[j + 1]
      rgba[o + 2] = recon[j + 2]
      rgba[o + 3] = 255
    }
  } else if (channels === 2) {
    for (let i = 0, j = 0; i < width * height; i += 1, j += 2) {
      const o = i * 4
      rgba[o] = recon[j]
      rgba[o + 1] = recon[j]
      rgba[o + 2] = recon[j]
      rgba[o + 3] = recon[j + 1]
    }
  } else {
    for (let i = 0; i < width * height; i += 1) {
      const o = i * 4
      rgba[o] = recon[i]
      rgba[o + 1] = recon[i]
      rgba[o + 2] = recon[i]
      rgba[o + 3] = 255
    }
  }

  return { width, height, data: rgba }
}

function clampRoi(roi, imgW, imgH) {
  const x0 = Math.max(0, Math.min(imgW - 1, Math.floor(roi.x)))
  const y0 = Math.max(0, Math.min(imgH - 1, Math.floor(roi.y)))
  const x1 = Math.max(x0 + 1, Math.min(imgW, Math.ceil(roi.x + roi.width)))
  const y1 = Math.max(y0 + 1, Math.min(imgH, Math.ceil(roi.y + roi.height)))
  return { x0, y0, x1, y1 }
}

export function computeStageROI(audit, imgW, imgH) {
  const vw = audit?.vw || imgW
  const vh = audit?.vh || imgH
  const scaleX = imgW / vw
  const scaleY = imgH / vh

  const topCss = audit?.headerBottom != null ? Math.max(80, audit.headerBottom + 6) : vh * 0.22
  const bottomCss = audit?.controlsTop != null ? Math.min(vh - 60, audit.controlsTop - 6) : vh * 0.72
  const safeTop = Math.min(topCss, vh * 0.45)
  const safeBottom = Math.max(safeTop + 80, bottomCss)

  return {
    x: Math.round(vw * 0.14 * scaleX),
    y: Math.round(safeTop * scaleY),
    width: Math.round(vw * 0.72 * scaleX),
    height: Math.round((safeBottom - safeTop) * scaleY),
    cssScaleX: scaleX,
    cssScaleY: scaleY,
  }
}

export function changedPixelRatio(imgA, imgB, roi, channelThreshold = 18) {
  assert(imgA.width === imgB.width && imgA.height === imgB.height, 'Screenshot dimensions must match')
  const { x0, y0, x1, y1 } = clampRoi(roi, imgA.width, imgA.height)
  let total = 0
  let changed = 0
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const idx = (y * imgA.width + x) * 4
      const dr = Math.abs(imgA.data[idx] - imgB.data[idx])
      const dg = Math.abs(imgA.data[idx + 1] - imgB.data[idx + 1])
      const db = Math.abs(imgA.data[idx + 2] - imgB.data[idx + 2])
      if (dr > channelThreshold || dg > channelThreshold || db > channelThreshold) {
        changed += 1
      }
      total += 1
    }
  }
  return total > 0 ? changed / total : 0
}

export function meanAbsDiff(imgA, imgB, roi) {
  assert(imgA.width === imgB.width && imgA.height === imgB.height, 'Screenshot dimensions must match')
  const { x0, y0, x1, y1 } = clampRoi(roi, imgA.width, imgA.height)
  let total = 0
  let sum = 0
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const idx = (y * imgA.width + x) * 4
      sum +=
        (Math.abs(imgA.data[idx] - imgB.data[idx]) +
          Math.abs(imgA.data[idx + 1] - imgB.data[idx + 1]) +
          Math.abs(imgA.data[idx + 2] - imgB.data[idx + 2])) /
        3
      total += 1
    }
  }
  return total > 0 ? sum / total : 0
}

export function colorVarianceStats(img, roi) {
  const { x0, y0, x1, y1 } = clampRoi(roi, img.width, img.height)
  let count = 0
  let sumLum = 0
  let sumLumSq = 0
  let brightCount = 0
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const idx = (y * img.width + x) * 4
      const r = img.data[idx]
      const g = img.data[idx + 1]
      const b = img.data[idx + 2]
      const lum = (r + g + b) / 3
      sumLum += lum
      sumLumSq += lum * lum
      if (r + g + b > 110) brightCount += 1
      count += 1
    }
  }
  if (count === 0) return { meanLum: 0, stdDevLum: 0, brightRatio: 0, brightCount: 0 }
  const meanLum = sumLum / count
  const variance = Math.max(0, sumLumSq / count - meanLum * meanLum)
  return {
    meanLum,
    stdDevLum: Math.sqrt(variance),
    brightRatio: brightCount / count,
    brightCount,
  }
}

export function brightCakeBounds(img, roi, lumSumThreshold = 110) {
  const { x0, y0, x1, y1 } = clampRoi(roi, img.width, img.height)
  const w = x1 - x0
  const h = y1 - y0
  const centralX0 = x0 + Math.floor(w * 0.14)
  const centralX1 = x0 + Math.floor(w * 0.86)

  const colCounts = new Int32Array(img.width)
  const rowCounts = new Int32Array(img.height)
  const mask = new Uint8Array(w * h)

  for (let y = y0; y < y1; y += 1) {
    for (let x = centralX0; x < centralX1; x += 1) {
      const idx = (y * img.width + x) * 4
      const sum = img.data[idx] + img.data[idx + 1] + img.data[idx + 2]
      if (sum > lumSumThreshold) {
        mask[(y - y0) * w + (x - x0)] = 1
        colCounts[x] += 1
        rowCounts[y] += 1
      }
    }
  }

  let minX = img.width
  let maxX = -1
  let minY = img.height
  let maxY = -1
  let sumX = 0
  let sumY = 0
  let denseCount = 0

  const minRowDensity = Math.max(8, Math.floor((centralX1 - centralX0) * 0.04))
  const minColDensity = Math.max(8, Math.floor(h * 0.04))

  for (let y = y0 + 1; y < y1 - 1; y += 1) {
    if (rowCounts[y] < minRowDensity) continue
    for (let x = centralX0 + 1; x < centralX1 - 1; x += 1) {
      if (colCounts[x] < minColDensity) continue
      const mIdx = (y - y0) * w + (x - x0)
      if (!mask[mIdx]) continue
      const neighbors =
        mask[mIdx - 1] +
        mask[mIdx + 1] +
        mask[mIdx - w] +
        mask[mIdx + w]
      if (neighbors < 2) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      sumX += x
      sumY += y
      denseCount += 1
    }
  }

  const scaleX = roi.cssScaleX || 1
  const scaleY = roi.cssScaleY || 1

  if (denseCount < 120 || maxX <= minX || maxY <= minY) {
    const cxImg = (x0 + x1) / 2
    const cyImg = (y0 + y1) / 2
    const rxImg = Math.min(w, h) * 0.34
    const ryImg = rxImg * 0.85
    return {
      fallback: true,
      denseCount,
      cx: cxImg / scaleX,
      cy: cyImg / scaleY,
      rx: rxImg / scaleX,
      ry: ryImg / scaleY,
      imgBox: {
        minX: Math.round(cxImg - rxImg),
        maxX: Math.round(cxImg + rxImg),
        minY: Math.round(cyImg - ryImg),
        maxY: Math.round(cyImg + ryImg),
      },
    }
  }

  const cxImg = sumX / denseCount
  const cyImg = sumY / denseCount
  const rxImg = (maxX - minX) / 2
  const ryImg = (maxY - minY) / 2

  return {
    fallback: false,
    denseCount,
    cx: cxImg / scaleX,
    cy: cyImg / scaleY,
    rx: rxImg / scaleX,
    ry: ryImg / scaleY,
    imgBox: { minX, maxX, minY, maxY },
  }
}

export function computeBandROI(bounds, angleDeg, imgW, imgH, scaleX = 1, scaleY = 1) {
  const rad = (angleDeg * Math.PI) / 180
  const p0x = (bounds.cx + bounds.rx * 0.95 * Math.cos(rad)) * scaleX
  const p0y = (bounds.cy + bounds.ry * 0.95 * Math.sin(rad)) * scaleY
  const p1x = bounds.cx * scaleX
  const p1y = bounds.cy * scaleY
  const pad = Math.max(24, Math.round(Math.min(bounds.rx, bounds.ry) * 0.28 * scaleX))
  const minX = Math.max(0, Math.floor(Math.min(p0x, p1x) - pad))
  const minY = Math.max(0, Math.floor(Math.min(p0y, p1y) - pad))
  const maxX = Math.min(imgW, Math.ceil(Math.max(p0x, p1x) + pad))
  const maxY = Math.min(imgH, Math.ceil(Math.max(p0y, p1y) + pad))
  return {
    x: minX,
    y: minY,
    width: Math.max(8, maxX - minX),
    height: Math.max(8, maxY - minY),
  }
}
