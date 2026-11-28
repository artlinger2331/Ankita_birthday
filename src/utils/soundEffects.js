import { romanticSoundtrack } from './romanticMusic.js'

function createNoiseBuffer(ctx, durationSec, pink = false) {
  const count = Math.max(1, Math.floor(ctx.sampleRate * durationSec))
  const buffer = ctx.createBuffer(1, count, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < count; i++) {
    const white = Math.random() * 2 - 1
    if (pink) {
      b0 = 0.997 * b0 + white * 0.029
      b1 = 0.985 * b1 + white * 0.032
      b2 = 0.95 * b2 + white * 0.048
      data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4
    } else {
      data[i] = white
    }
  }
  return buffer
}

function connectWithPan(ctx, node, dryDest, wetDest, pan = 0, wetAmount = 0.55) {
  let out = node
  if (ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner()
    panner.pan.value = Math.max(-0.85, Math.min(0.85, pan))
    node.connect(panner)
    out = panner
  }
  out.connect(dryDest)
  if (wetDest && wetAmount > 0) {
    const send = ctx.createGain()
    send.gain.value = wetAmount
    out.connect(send)
    send.connect(wetDest)
  }
}

function triggerChime(ctx, dryDest, wetDest, freq, when, duration, gainVal, pan = 0, wetAmount = 0.72) {
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, when)
  env.gain.linearRampToValueAtTime(gainVal, when + 0.012)
  env.gain.exponentialRampToValueAtTime(gainVal * 0.25, when + duration * 0.45)
  env.gain.exponentialRampToValueAtTime(0.0001, when + duration)
  connectWithPan(ctx, env, dryDest, wetDest, pan, wetAmount)

  const oscMain = ctx.createOscillator()
  oscMain.type = 'sine'
  oscMain.frequency.setValueAtTime(freq, when)
  oscMain.connect(env)
  oscMain.start(when)
  oscMain.stop(when + duration + 0.05)

  const oscShimmer = ctx.createOscillator()
  oscShimmer.type = 'sine'
  oscShimmer.frequency.setValueAtTime(freq * 2.002, when)
  const overGain = ctx.createGain()
  overGain.gain.setValueAtTime(0.28, when)
  overGain.gain.exponentialRampToValueAtTime(0.02, when + duration * 0.55)
  oscShimmer.connect(overGain)
  overGain.connect(env)
  oscShimmer.start(when)
  oscShimmer.stop(when + duration + 0.05)
}

function triggerFilteredNoise(
  ctx,
  dryDest,
  wetDest,
  { when, duration, startFreq, endFreq, q = 1.1, gain = 0.22, peakAt = 0.2, pink = true, pan = 0, wetAmount = 0.35 },
) {
  const src = ctx.createBufferSource()
  src.buffer = createNoiseBuffer(ctx, duration, pink)

  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(Math.max(40, startFreq), when)
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), when + duration)
  filter.Q.setValueAtTime(q, when)

  const env = ctx.createGain()
  const peakT = when + duration * Math.max(0.02, Math.min(0.85, peakAt))
  env.gain.setValueAtTime(0.0001, when)
  env.gain.linearRampToValueAtTime(gain, peakT)
  env.gain.exponentialRampToValueAtTime(0.0001, when + duration)

  src.connect(filter)
  filter.connect(env)
  connectWithPan(ctx, env, dryDest, wetDest, pan, wetAmount)
  src.start(when)
  src.stop(when + duration + 0.04)
}

/**
 * Crisp sub-bass pressure thump + latex snap for popping cake balloons.
 */
export function playBalloonPopSound() {
  const infra = romanticSoundtrack.getSfxNodes()
  if (!infra) return
  const { ctx, dryDest, wetDest } = infra
  const now = ctx.currentTime

  const thumpOsc = ctx.createOscillator()
  const thumpGain = ctx.createGain()
  thumpOsc.type = 'sine'
  thumpOsc.frequency.setValueAtTime(195, now)
  thumpOsc.frequency.exponentialRampToValueAtTime(38, now + 0.075)
  thumpGain.gain.setValueAtTime(0.36, now)
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)
  thumpOsc.connect(thumpGain)
  connectWithPan(ctx, thumpGain, dryDest, wetDest, 0, 0.22)
  thumpOsc.start(now)
  thumpOsc.stop(now + 0.1)

  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now,
    duration: 0.085,
    startFreq: 1150,
    endFreq: 750,
    q: 0.85,
    gain: 0.42,
    peakAt: 0.06,
    pink: false,
    wetAmount: 0.2,
  })
}

/**
 * Light All the Candles: soft warm flame whooshes + five staggered golden sparkle chimes.
 */
export function playCandleMagicSound() {
  const infra = romanticSoundtrack.getSfxNodes()
  if (!infra) return
  const { ctx, dryDest, wetDest } = infra
  const now = ctx.currentTime

  // Warm ignition breath whoosh as the five wicks catch fire
  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now,
    duration: 0.58,
    startFreq: 420,
    endFreq: 1550,
    q: 1.4,
    gain: 0.24,
    peakAt: 0.35,
    pink: true,
    wetAmount: 0.45,
  })

  // Staggered ascending F-major pentatonic ignition chimes
  const freqs = [698.46, 783.99, 880.0, 1046.5, 1396.91]
  for (let i = 0; i < freqs.length; i++) {
    const pan = (i - 2) * 0.18
    triggerChime(ctx, dryDest, wetDest, freqs[i], now + i * 0.068, 0.85, 0.125, pan, 0.72)
  }
}

/**
 * Make a Wish: sweeping magical harp glissando, warm chord bloom, & floating glitter twinkles
 * accompanying the celebration burst and 3D "HAPPY BIRTHDAY PORI" reveal.
 */
export function playMakeWishSound() {
  const infra = romanticSoundtrack.getSfxNodes()
  if (!infra) return
  const { ctx, dryDest, wetDest } = infra
  const now = ctx.currentTime

  // Joyful airy stardust sweep
  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now,
    duration: 0.95,
    startFreq: 520,
    endFreq: 2600,
    q: 1.8,
    gain: 0.18,
    peakAt: 0.45,
    pink: true,
    wetAmount: 0.65,
  })

  // 9-note rising harp cascade
  const harpNotes = [523.25, 587.33, 698.46, 880.0, 1046.5, 1174.66, 1396.91, 1760.0, 2093.0]
  for (let i = 0; i < harpNotes.length; i++) {
    const pan = -0.45 + (i / (harpNotes.length - 1)) * 0.9
    triggerChime(ctx, dryDest, wetDest, harpNotes[i], now + i * 0.052, 1.35, 0.115, pan, 0.82)
  }

  // Warm radiant Fmaj9 chord bloom
  const padFreqs = [349.23, 523.25, 659.25, 783.99]
  for (let i = 0; i < padFreqs.length; i++) {
    triggerChime(ctx, dryDest, wetDest, padFreqs[i], now + 0.18, 1.85, 0.072, (i - 1.5) * 0.2, 0.78)
  }

  // Delicate high fairy-dust glitter chimes as "HAPPY BIRTHDAY PORI" settles
  const glitters = [2349.32, 2793.83, 2093.0, 3135.96, 2637.02]
  for (let i = 0; i < glitters.length; i++) {
    triggerChime(ctx, dryDest, wetDest, glitters[i], now + 0.48 + i * 0.12, 0.75, 0.055, (i % 2 === 0 ? -0.35 : 0.35), 0.9)
  }
}

/**
 * Touch the Star: cosmic pulse chime + constellation heart draw sparkles + airy starlight fly-through.
 */
export function playTouchStarSound() {
  const infra = romanticSoundtrack.getSfxNodes()
  if (!infra) return
  const { ctx, dryDest, wetDest } = infra
  const now = ctx.currentTime

  // Initial starlight bell strike + deep warm root
  triggerChime(ctx, dryDest, wetDest, 293.66, now, 2.2, 0.12, 0, 0.7)
  triggerChime(ctx, dryDest, wetDest, 880.0, now, 1.8, 0.135, 0, 0.85)
  triggerChime(ctx, dryDest, wetDest, 1760.0, now + 0.02, 1.4, 0.075, 0.15, 0.9)

  // Ascending stars tracing the heart constellation (0.2s .. 1.7s)
  const stars = [587.33, 739.99, 880.0, 1108.73, 1318.51, 1760.0, 2217.46]
  for (let i = 0; i < stars.length; i++) {
    const pan = Math.sin((i / stars.length) * Math.PI * 2) * 0.45
    triggerChime(ctx, dryDest, wetDest, stars[i], now + 0.24 + i * 0.18, 1.1, 0.075, pan, 0.88)
  }

  // Smooth fly-through warp whoosh timed with the camera surge (1.75s .. 2.85s)
  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now + 1.65,
    duration: 1.2,
    startFreq: 240,
    endFreq: 1850,
    q: 1.9,
    gain: 0.22,
    peakAt: 0.55,
    pink: true,
    wetAmount: 0.7,
  })
}

/**
 * Synchronized 5-beat audio choreography for Envelope & Letter opening:
 * 1) Wax seal hairline fissure snaps + shatter burst,
 * 2) Stiff textured envelope flap folding open,
 * 3) Crisp parchment paper slide & letter unfold + warm reveal bloom.
 */
export function playEnvelopeAndLetterOpenSound({ reducedMotion = false } = {}) {
  const infra = romanticSoundtrack.getSfxNodes()
  if (!infra) return
  const { ctx, dryDest, wetDest } = infra
  const now = ctx.currentTime

  if (reducedMotion) {
    triggerFilteredNoise(ctx, dryDest, wetDest, {
      when: now,
      duration: 0.36,
      startFreq: 680,
      endFreq: 1500,
      q: 1.2,
      gain: 0.24,
      peakAt: 0.35,
      pink: true,
      wetAmount: 0.4,
    })
    triggerChime(ctx, dryDest, wetDest, 880.0, now + 0.08, 1.1, 0.1, 0, 0.75)
    return
  }

  // Beat 1 (~0.18..0.6s): delicate wax seal crackles
  const cracks = [0.18, 0.36, 0.55]
  for (let i = 0; i < cracks.length; i++) {
    triggerFilteredNoise(ctx, dryDest, wetDest, {
      when: now + cracks[i],
      duration: 0.045,
      startFreq: 2400 + i * 350,
      endFreq: 1400,
      q: 3.2,
      gain: 0.22,
      peakAt: 0.1,
      pink: false,
      pan: (i - 1) * 0.15,
      wetAmount: 0.35,
    })
  }

  // Beat 2 (~0.75s): crisp wax seal shatter pop + starlight sparkles
  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now + 0.74,
    duration: 0.11,
    startFreq: 1650,
    endFreq: 680,
    q: 1.1,
    gain: 0.38,
    peakAt: 0.08,
    pink: false,
    wetAmount: 0.48,
  })
  triggerChime(ctx, dryDest, wetDest, 1396.91, now + 0.76, 0.85, 0.075, -0.22, 0.85)
  triggerChime(ctx, dryDest, wetDest, 1760.0, now + 0.82, 0.85, 0.07, 0.22, 0.85)

  // Beat 3 (~1.48s..2.28s): realistic heavyweight black cotton-paper envelope flap unfolding
  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now + 1.48,
    duration: 0.78,
    startFreq: 480,
    endFreq: 1220,
    q: 1.55,
    gain: 0.28,
    peakAt: 0.42,
    pink: true,
    wetAmount: 0.32,
  })

  // Beat 4 (~1.92s..2.65s): stationery sliding cleanly out of envelope pocket
  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now + 1.9,
    duration: 0.72,
    startFreq: 1180,
    endFreq: 2150,
    q: 1.75,
    gain: 0.22,
    peakAt: 0.48,
    pink: true,
    pan: 0.1,
    wetAmount: 0.34,
  })

  // Beat 5 (~2.52s..3.15s): soft bottom-fold crease flattening open + warm romantic bloom
  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now + 2.52,
    duration: 0.42,
    startFreq: 1750,
    endFreq: 860,
    q: 1.4,
    gain: 0.2,
    peakAt: 0.3,
    pink: true,
    wetAmount: 0.38,
  })
  triggerChime(ctx, dryDest, wetDest, 523.25, now + 2.7, 1.45, 0.085, -0.15, 0.8)
  triggerChime(ctx, dryDest, wetDest, 698.46, now + 2.78, 1.5, 0.09, 0.1, 0.82)
  triggerChime(ctx, dryDest, wetDest, 1046.5, now + 2.88, 1.65, 0.08, 0.22, 0.88)
}

/**
 * Heart Incineration ("One Last Surprise"): igniting flame whoosh, warm ember crackles,
 * ascending harmonic swell, and final phoenix ascension chime across ~2.45s.
 */
export function playHeartBurnMagicSound() {
  const infra = romanticSoundtrack.getSfxNodes()
  if (!infra) return
  const { ctx, dryDest, wetDest } = infra
  const now = ctx.currentTime

  // Ignition warm flame surge (0.0s .. 0.75s)
  const bassOsc = ctx.createOscillator()
  const bassGain = ctx.createGain()
  bassOsc.type = 'sine'
  bassOsc.frequency.setValueAtTime(92, now)
  bassOsc.frequency.exponentialRampToValueAtTime(52, now + 0.55)
  bassGain.gain.setValueAtTime(0.0001, now)
  bassGain.gain.linearRampToValueAtTime(0.24, now + 0.08)
  bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75)
  bassOsc.connect(bassGain)
  connectWithPan(ctx, bassGain, dryDest, wetDest, 0, 0.35)
  bassOsc.start(now)
  bassOsc.stop(now + 0.8)

  triggerFilteredNoise(ctx, dryDest, wetDest, {
    when: now,
    duration: 2.35,
    startFreq: 280,
    endFreq: 1680,
    q: 1.25,
    gain: 0.22,
    peakAt: 0.28,
    pink: true,
    wetAmount: 0.58,
  })

  // Crisp glowing ember pops rising with the burn edge across the heart
  for (let i = 0; i < 14; i++) {
    const tPop = now + 0.14 + i * 0.15 + (i % 3) * 0.03
    const fBase = 1600 + ((i * 397) % 2100)
    triggerFilteredNoise(ctx, dryDest, wetDest, {
      when: tPop,
      duration: 0.036,
      startFreq: fBase,
      endFreq: fBase * 0.65,
      q: 3.8,
      gain: 0.16,
      peakAt: 0.12,
      pink: false,
      pan: Math.sin(i * 1.9) * 0.55,
      wetAmount: 0.45,
    })
  }

  // Rising phoenix harmonic ascent into Final Surprise (0.35s .. 2.45s)
  const ascent = [440.0, 587.33, 698.46, 880.0, 1174.66, 1396.91, 1760.0]
  for (let i = 0; i < ascent.length; i++) {
    triggerChime(
      ctx,
      dryDest,
      wetDest,
      ascent[i],
      now + 0.32 + i * 0.28,
      1.35,
      0.085,
      Math.cos(i) * 0.35,
      0.86,
    )
  }
}
