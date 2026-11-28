/**
 * Self-contained procedural romantic soundtrack (warm felt piano, lush string pad,
 * delicate celesta sparkles, and generated stereo hall reverb) in F major (72 BPM, 6/8).
 * Zero external audio files or network requests required; unlocks cleanly on user click.
 */

const MIDI_BASE_A4 = 440
function midiToFreq(midi) {
  return MIDI_BASE_A4 * Math.pow(2, (midi - 69) / 12)
}

// Note constants for clarity in musical phrasing (F major / D minor ballad)
const N = {
  Bb2: 46, C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, Bb3: 58,
  C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, Bb4: 70,
  C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, Bb5: 82, C6: 84,
}

const STEP_SEC = 60 / 108 // ~0.555s per eighth-note beat in a gentle 6/8 ballad sway

// 16-bar expressive progression (6 beats per bar = 96 steps total, ~53.3s seamless loop)
const BARS = [
  // Phrase 1: Warm wonder (Fmaj7 -> C/E -> Dm9 -> Bbmaj7)
  { pad: [N.F3, N.A3, N.C4, N.E4], arp: [N.F3, N.C4, N.E4, N.A4, N.E4, N.C4], mel: [[0, N.A4, 3, 0.72], [3, N.C5, 2, 0.78], [5, N.E5, 1.5, 0.82]] },
  { pad: [N.E3, N.G3, N.C4, N.E4], arp: [N.E3, N.C4, N.G4, N.C5, N.G4, N.C4], mel: [[0, N.G4, 4, 0.74], [4, N.A4, 2, 0.68]] },
  { pad: [N.D3, N.A3, N.E4, N.F4], arp: [N.D3, N.A3, N.E4, N.F4, N.A4, N.F4], mel: [[0, N.F5, 2.5, 0.85], [3, N.E5, 1.5, 0.78], [4.5, N.D5, 2, 0.72]] },
  { pad: [N.Bb2, N.F3, N.A3, N.D4], arp: [N.Bb2, N.F3, N.A3, N.D4, N.F4, N.D4], mel: [[0, N.C5, 4.5, 0.75], [5, N.A4, 1.2, 0.64]] },

  // Phrase 2: Tender lift (Gm7 -> C9sus4/C7 -> Fmaj7 -> Dm7)
  { pad: [N.G3, N.Bb3, N.D4, N.F4], arp: [N.G3, N.D4, N.F4, N.Bb4, N.F4, N.D4], mel: [[0, N.D5, 2.5, 0.78], [3, N.F5, 2.5, 0.84], [5, N.E5, 1.4, 0.74]] },
  { pad: [N.C3, N.G3, N.Bb3, N.E4], arp: [N.C3, N.G3, N.Bb3, N.E4, N.G4, N.E4], mel: [[0, N.E5, 3, 0.78], [3, N.D5, 1.5, 0.7], [4.5, N.C5, 2, 0.68]] },
  { pad: [N.F3, N.A3, N.C4, N.E4], arp: [N.F3, N.C4, N.E4, N.A4, N.C5, N.A4], mel: [[0, N.A4, 3.5, 0.74], [4, N.C5, 2, 0.72]] },
  { pad: [N.D3, N.A3, N.C4, N.F4], arp: [N.D3, N.A3, N.C4, N.F4, N.A4, N.F4], mel: [[0, N.D5, 5, 0.72]] },

  // Phrase 3: Starlight bridge (Bbmaj7 -> Am7 -> Gm7 -> C9sus4)
  { pad: [N.Bb2, N.F3, N.A3, N.D4], arp: [N.Bb2, N.F3, N.A3, N.D4, N.F4, N.A4], mel: [[0, N.F5, 2.5, 0.86], [3, N.G5, 2, 0.9], [5, N.A5, 1.5, 0.88]] },
  { pad: [N.A3, N.E4, N.G4, N.C5], arp: [N.A3, N.E4, N.G4, N.C5, N.G4, N.E4], mel: [[0, N.G5, 3.5, 0.82], [4, N.E5, 2, 0.74]] },
  { pad: [N.G3, N.D4, N.F4, N.Bb4], arp: [N.G3, N.D4, N.F4, N.Bb4, N.F4, N.D4], mel: [[0, N.F5, 2.5, 0.82], [3, N.E5, 1.5, 0.76], [4.5, N.D5, 2, 0.72]] },
  { pad: [N.C3, N.G3, N.Bb3, N.D4], arp: [N.C3, N.G3, N.Bb3, N.D4, N.F4, N.E4], mel: [[0, N.C5, 4, 0.76], [4.5, N.D5, 1.5, 0.72]] },

  // Phrase 4: Gentle home resolution (Fmaj7 -> Dm9 -> Bbmaj7 -> C11)
  { pad: [N.F3, N.A3, N.C4, N.E4], arp: [N.F3, N.C4, N.E4, N.A4, N.E4, N.C4], mel: [[0, N.A5, 2.5, 0.85], [3, N.G5, 2, 0.8], [5, N.F5, 1.5, 0.78]] },
  { pad: [N.D3, N.A3, N.E4, N.F4], arp: [N.D3, N.A3, N.E4, N.F4, N.A4, N.F4], mel: [[0, N.E5, 3, 0.76], [3.5, N.D5, 2.5, 0.72]] },
  { pad: [N.Bb2, N.F3, N.A3, N.D4], arp: [N.Bb2, N.F3, N.A3, N.D4, N.F4, N.D4], mel: [[0, N.C5, 3, 0.74], [3.5, N.A4, 2.5, 0.68]] },
  { pad: [N.C3, N.G3, N.Bb3, N.E4], arp: [N.C3, N.G3, N.Bb3, N.D4, N.E4, N.G4], mel: [[0, N.G4, 4.5, 0.68]] },
]

class RomanticSoundtrackEngine {
  constructor() {
    this.ctx = null
    this.masterGain = null
    this.dryBus = null
    this.wetBus = null
    this.sfxGain = null
    this.sfxDryBus = null
    this.sfxWetBus = null
    this.schedulerId = null
    this.isPlaying = false
    this.isMuted = false
    this.started = false
    this.nextStepTime = 0
    this.currentBar = 0
    this.currentStep = 0
    this.listeners = new Set()
  }

  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  emit() {
    const snap = this.getState()
    for (const fn of this.listeners) fn(snap)
  }

  getState() {
    return {
      started: this.started,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
    }
  }

  ensureGraph() {
    if (typeof window === 'undefined') return false
    if (this.ctx) return true
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return false

    const ctx = new AudioCtx()
    const masterGain = ctx.createGain()
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime)

    const dryBus = ctx.createGain()
    dryBus.gain.value = 0.72
    dryBus.connect(masterGain)

    // Shared SFX bus respects mute toggle independently before shared reverb & output
    const sfxGain = ctx.createGain()
    sfxGain.gain.setValueAtTime(this.isMuted ? 0.0001 : 1.0, ctx.currentTime)

    const sfxDryBus = ctx.createGain()
    sfxDryBus.gain.value = 0.92
    sfxDryBus.connect(sfxGain)

    // Single shared hall impulse response reverb (2.8s warm stereo tail)
    const wetBus = ctx.createGain()
    wetBus.gain.value = 0.44
    const sfxWetBus = ctx.createGain()
    sfxWetBus.gain.value = 0.48

    const convolver = ctx.createConvolver()
    const rate = ctx.sampleRate
    const irLen = Math.floor(rate * 2.8)
    const irBuf = ctx.createBuffer(2, irLen, rate)
    for (let ch = 0; ch < 2; ch++) {
      const chData = irBuf.getChannelData(ch)
      for (let i = 0; i < irLen; i++) {
        const decay = Math.pow(1 - i / irLen, 2.75)
        chData[i] = (Math.random() * 2 - 1) * decay * 0.42
      }
    }
    convolver.buffer = irBuf

    const wetFilter = ctx.createBiquadFilter()
    wetFilter.type = 'lowpass'
    wetFilter.frequency.value = 3600

    // Route dry signals to output and gated wet signals into the single shared hall convolver
    const musicWetGate = ctx.createGain()
    musicWetGate.gain.setValueAtTime(0.0001, ctx.currentTime)
    wetBus.connect(musicWetGate)
    musicWetGate.connect(convolver)

    const sfxWetGate = ctx.createGain()
    sfxWetGate.gain.setValueAtTime(this.isMuted ? 0.0001 : 1.0, ctx.currentTime)
    sfxWetBus.connect(sfxWetGate)
    sfxWetGate.connect(convolver)

    masterGain.connect(ctx.destination)
    sfxGain.connect(ctx.destination)
    convolver.connect(wetFilter)
    wetFilter.connect(ctx.destination)

    this.ctx = ctx
    this.masterGain = masterGain
    this.musicWetGate = musicWetGate
    this.dryBus = dryBus
    this.wetBus = wetBus
    this.sfxGain = sfxGain
    this.sfxWetGate = sfxWetGate
    this.sfxDryBus = sfxDryBus
    this.sfxWetBus = sfxWetBus
    return true
  }

  getSfxNodes() {
    try {
      if (!this.ensureGraph() || !this.ctx || !this.sfxDryBus || !this.sfxWetBus) return null
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      if (this.isMuted) return null
      return {
        ctx: this.ctx,
        dryDest: this.sfxDryBus,
        wetDest: this.sfxWetBus,
      }
    } catch {
      return null
    }
  }

  playFeltPianoNote(midi, when, durationSec, velocity = 0.75, pan = 0) {
    if (!this.ctx || !this.dryBus || !this.wetBus) return
    const ctx = this.ctx
    const freq = midiToFreq(midi)

    const voiceFilter = ctx.createBiquadFilter()
    voiceFilter.type = 'lowpass'
    voiceFilter.frequency.setValueAtTime(Math.min(3200, freq * 3.8 + 450), when)
    voiceFilter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.45), when + durationSec * 0.85)

    const panNode = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (panNode) {
      panNode.pan.setValueAtTime(Math.max(-0.55, Math.min(0.55, pan)), when)
      voiceFilter.connect(panNode)
      panNode.connect(this.dryBus)
      panNode.connect(this.wetBus)
    } else {
      voiceFilter.connect(this.dryBus)
      voiceFilter.connect(this.wetBus)
    }

    const env = ctx.createGain()
    const peak = 0.145 * velocity
    env.gain.setValueAtTime(0.0001, when)
    env.gain.linearRampToValueAtTime(peak, when + 0.016)
    env.gain.exponentialRampToValueAtTime(peak * 0.34, when + durationSec * 0.42)
    env.gain.exponentialRampToValueAtTime(0.0001, when + durationSec)
    env.connect(voiceFilter)

    const osc1 = ctx.createOscillator()
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(freq, when)
    osc1.connect(env)
    osc1.start(when)
    osc1.stop(when + durationSec + 0.04)

    const osc2 = ctx.createOscillator()
    osc2.type = 'triangle'
    osc2.frequency.setValueAtTime(freq * 2, when)
    const overtoneGain = ctx.createGain()
    overtoneGain.gain.setValueAtTime(0.16, when)
    overtoneGain.gain.exponentialRampToValueAtTime(0.015, when + Math.min(0.65, durationSec * 0.5))
    osc2.connect(overtoneGain)
    overtoneGain.connect(env)
    osc2.start(when)
    osc2.stop(when + durationSec + 0.04)
  }

  playWarmStringPad(midis, when, durationSec) {
    if (!this.ctx || !this.dryBus || !this.wetBus) return
    const ctx = this.ctx

    const padFilter = ctx.createBiquadFilter()
    padFilter.type = 'lowpass'
    padFilter.frequency.setValueAtTime(740, when)
    padFilter.connect(this.dryBus)
    padFilter.connect(this.wetBus)

    const padEnv = ctx.createGain()
    padEnv.gain.setValueAtTime(0.0001, when)
    padEnv.gain.linearRampToValueAtTime(0.042, when + 1.05)
    padEnv.gain.setValueAtTime(0.038, when + Math.max(1.1, durationSec - 1.15))
    padEnv.gain.exponentialRampToValueAtTime(0.0001, when + durationSec + 0.25)
    padEnv.connect(padFilter)

    for (let i = 0; i < midis.length; i++) {
      const f = midiToFreq(midis[i])
      const oscA = ctx.createOscillator()
      oscA.type = 'triangle'
      oscA.frequency.setValueAtTime(f * 0.9982, when)
      oscA.connect(padEnv)
      oscA.start(when)
      oscA.stop(when + durationSec + 0.3)

      const oscB = ctx.createOscillator()
      oscB.type = 'sine'
      oscB.frequency.setValueAtTime(f * 1.0018, when)
      oscB.connect(padEnv)
      oscB.start(when)
      oscB.stop(when + durationSec + 0.3)
    }
  }

  scheduleLookahead() {
    if (!this.ctx || !this.isPlaying) return
    const horizon = this.ctx.currentTime + 0.65

    while (this.nextStepTime < horizon) {
      const bar = BARS[this.currentBar]
      const stepTime = this.nextStepTime
      const stepInBar = this.currentStep

      if (stepInBar === 0) {
        this.playWarmStringPad(bar.pad, stepTime, STEP_SEC * 6)
      }

      const arpNote = bar.arp[stepInBar]
      if (arpNote) {
        const arpPan = ((arpNote - 60) / 24) * 0.32 - 0.12
        const arpVel = stepInBar === 0 ? 0.62 : 0.44
        this.playFeltPianoNote(arpNote, stepTime, STEP_SEC * 3.1, arpVel, arpPan)
      }

      for (let i = 0; i < bar.mel.length; i++) {
        const [beatOffset, noteMidi, beatLen, vel] = bar.mel[i]
        const wholeStep = Math.floor(beatOffset)
        if (wholeStep === stepInBar) {
          const fracDelay = (beatOffset - wholeStep) * STEP_SEC
          const noteTime = stepTime + fracDelay
          const melPan = ((noteMidi - 66) / 20) * 0.35 + 0.1
          this.playFeltPianoNote(noteMidi, noteTime, STEP_SEC * beatLen * 1.25, vel, melPan)
        }
      }

      this.nextStepTime += STEP_SEC
      this.currentStep += 1
      if (this.currentStep >= 6) {
        this.currentStep = 0
        this.currentBar = (this.currentBar + 1) % BARS.length
      }
    }
  }

  start() {
    try {
      if (!this.ensureGraph() || !this.ctx || !this.masterGain) return
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }

      this.started = true
      if (this.isPlaying) {
        this.emit()
        return
      }

      this.isPlaying = true
      this.isMuted = false
      const now = this.ctx.currentTime
      this.masterGain.gain.cancelScheduledValues(now)
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now)
      this.masterGain.gain.linearRampToValueAtTime(0.88, now + 0.85)
      if (this.musicWetGate) {
        this.musicWetGate.gain.cancelScheduledValues(now)
        this.musicWetGate.gain.setValueAtTime(Math.max(0.0001, this.musicWetGate.gain.value), now)
        this.musicWetGate.gain.linearRampToValueAtTime(0.88, now + 0.85)
      }
      if (this.sfxGain) {
        this.sfxGain.gain.cancelScheduledValues(now)
        this.sfxGain.gain.setValueAtTime(1.0, now)
      }
      if (this.sfxWetGate) {
        this.sfxWetGate.gain.cancelScheduledValues(now)
        this.sfxWetGate.gain.setValueAtTime(1.0, now)
      }

      this.nextStepTime = now + 0.06
      this.scheduleLookahead()
      if (!this.schedulerId) {
        this.schedulerId = window.setInterval(() => this.scheduleLookahead(), 200)
      }
      this.emit()
    } catch {
      // Fail safely without blocking visual experience
    }
  }

  toggleMute() {
    if (!this.started) {
      this.start()
      return
    }
    if (!this.ctx || !this.masterGain) return
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    this.isMuted = !this.isMuted
    const now = this.ctx.currentTime
    this.masterGain.gain.cancelScheduledValues(now)
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now)
    this.masterGain.gain.linearRampToValueAtTime(this.isMuted ? 0.0001 : 0.88, now + 0.35)
    if (this.musicWetGate) {
      this.musicWetGate.gain.cancelScheduledValues(now)
      this.musicWetGate.gain.setValueAtTime(Math.max(0.0001, this.musicWetGate.gain.value), now)
      this.musicWetGate.gain.linearRampToValueAtTime(this.isMuted ? 0.0001 : 0.88, now + 0.35)
    }
    if (this.sfxGain) {
      this.sfxGain.gain.cancelScheduledValues(now)
      this.sfxGain.gain.setValueAtTime(Math.max(0.0001, this.sfxGain.gain.value), now)
      this.sfxGain.gain.linearRampToValueAtTime(this.isMuted ? 0.0001 : 1.0, now + 0.15)
    }
    if (this.sfxWetGate) {
      this.sfxWetGate.gain.cancelScheduledValues(now)
      this.sfxWetGate.gain.setValueAtTime(Math.max(0.0001, this.sfxWetGate.gain.value), now)
      this.sfxWetGate.gain.linearRampToValueAtTime(this.isMuted ? 0.0001 : 1.0, now + 0.15)
    }
    this.emit()
  }
}

export const romanticSoundtrack = new RomanticSoundtrackEngine()
