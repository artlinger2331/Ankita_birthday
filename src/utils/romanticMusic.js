/**
 * Multi-movement procedural romantic mashup soundtrack.
 * Transitions smoothly between distinct musical arrangements on every page:
 *  - 'entered':  Starlight Crush Mashup (dreamy Rhodes, guitar plucks, lo-fi snap groove)
 *  - 'cake':     Birthday Joy Medley (Happy Birthday + sweet romantic pop-chime mashup)
 *  - 'memories': Nostalgic Love Medley (expressive singing flute lead, acoustic plucks, lush pads)
 *  - 'letter':   Midnight Velvet Serenade (intimate nylon guitar + velvet Rhodes + celesta duet)
 *  - 'surprise': Endless Universe Finale (radiant celebratory pop-orchestral mashup)
 */

function midiToFreq(midi) {
  if (!Number.isFinite(midi)) return 440
  return 440 * Math.pow(2, (midi - 69) / 12)
}

const N = {
  C2: 36, Cs2: 37, D2: 38, Eb2: 39, E2: 40, F2: 41, Fs2: 42, G2: 43, Ab2: 44, A2: 45, Bb2: 46, B2: 47,
  C3: 48, Cs3: 49, D3: 50, Eb3: 51, E3: 52, F3: 53, Fs3: 54, G3: 55, Ab3: 56, A3: 57, Bb3: 58, B3: 59,
  C4: 60, Cs4: 61, D4: 62, Eb4: 63, E4: 64, F4: 65, Fs4: 66, G4: 67, Ab4: 68, A4: 69, Bb4: 70, B4: 71,
  C5: 72, Cs5: 73, D5: 74, Eb5: 75, E5: 76, F5: 77, Fs5: 78, G5: 79, Ab5: 80, A5: 81, Bb5: 82, B5: 83,
  C6: 84, Cs6: 85, D6: 86, Eb6: 87, E6: 88, F6: 89, Fs6: 90, G6: 91,
}

// 8 steps per bar (eighth-note groove grid: steps 0..7)
const SCENE_SCORES = {
  entered: {
    label: 'Starlight Mashup',
    stepSec: 60 / 176, // 88 BPM upbeat dreamy pop groove
    groove: 'lofi',
    leadVoice: 'singing',
    bars: [
      // Part A: Dreamy romantic hook (Dmaj7 -> E6 -> C#m7 -> F#m7)
      { bass: N.D2, chord: [N.D3, N.Fs3, N.A3, N.Cs4], arp: [N.D4, N.A4, N.Cs5, N.Fs5, N.Cs5, N.A4, N.E5, N.Cs5], mel: [[0, N.Fs5, 2.5], [2.5, N.E5, 1.5], [4, N.Cs5, 2.5], [6.5, N.A4, 1.5]] },
      { bass: N.E2, chord: [N.E3, N.Ab3, N.B3, N.Cs4], arp: [N.E4, N.B4, N.E5, N.Ab5, N.E5, N.B4, N.Cs5, N.B4], mel: [[0, N.B4, 2], [2, N.Cs5, 2], [4, N.E5, 3], [7, N.Fs5, 1]] },
      { bass: N.Cs3, chord: [N.Cs3, N.E3, N.Ab3, N.B3], arp: [N.Cs4, N.Ab4, N.B4, N.E5, N.B4, N.Ab4, N.E5, N.B4], mel: [[0, N.Ab5, 2.5], [2.5, N.Fs5, 1.5], [4, N.E5, 2], [6, N.Cs5, 2]] },
      { bass: N.Fs3, chord: [N.Fs3, N.A3, N.Cs4, N.E4], arp: [N.Fs4, N.Cs5, N.E5, N.A5, N.E5, N.Cs5, N.A4, N.Cs5], mel: [[0, N.Cs5, 3], [3, N.B4, 1.5], [4.5, N.A4, 3.5]] },
      // Part B: Mashup lift chorus (Dmaj7 -> E -> A -> E/G#)
      { bass: N.D2, chord: [N.D3, N.A3, N.Cs4, N.Fs4], arp: [N.D4, N.Fs4, N.A4, N.Cs5, N.D5, N.Cs5, N.A4, N.Fs4], mel: [[0, N.A5, 2], [2, N.Ab5, 2], [4, N.Fs5, 2], [6, N.E5, 2]] },
      { bass: N.E2, chord: [N.E3, N.Ab3, N.B3, N.E4], arp: [N.E4, N.B4, N.E5, N.Ab5, N.Fs5, N.E5, N.B4, N.Ab4], mel: [[0, N.Ab5, 2.5], [2.5, N.E5, 1.5], [4, N.B4, 2], [6, N.E5, 2]] },
      { bass: N.A2, chord: [N.A3, N.Cs4, N.E4, N.A4], arp: [N.A4, N.E5, N.A5, N.Cs6, N.A5, N.E5, N.Cs5, N.E5], mel: [[0, N.A5, 3], [3, N.Cs6, 2], [5, N.B5, 3]] },
      { bass: N.Ab2, chord: [N.Ab3, N.B3, N.E4, N.Ab4], arp: [N.Ab4, N.E5, N.Ab5, N.B5, N.Ab5, N.E5, N.B4, N.E5], mel: [[0, N.Ab5, 2.5], [3, N.Fs5, 2], [5, N.E5, 3]] },
    ],
  },

  cake: {
    label: 'Birthday Medley',
    stepSec: 60 / 192, // 96 BPM joyful celebration pop-chime groove
    groove: 'party',
    leadVoice: 'chime',
    bars: [
      // Bars 1-4: Recognizable "Happy Birthday" mashup in bright C major pop groove
      { bass: N.C3, chord: [N.C4, N.E4, N.G4], arp: [N.C4, N.G4, N.E5, N.G4, N.C5, N.G4, N.E4, N.G4], mel: [[0, N.G4, 1], [1, N.G4, 1], [2, N.A4, 2], [4, N.G4, 2], [6, N.C5, 2]] },
      { bass: N.G2, chord: [N.G3, N.B3, N.D4, N.F4], arp: [N.G3, N.D4, N.B4, N.F4, N.D5, N.B4, N.G4, N.D4], mel: [[0, N.B4, 3.5], [4, N.G4, 1], [5, N.G4, 1], [6, N.A4, 2]] },
      { bass: N.C3, chord: [N.C4, N.E4, N.G4, N.Bb4], arp: [N.C4, N.G4, N.C5, N.E5, N.C5, N.G4, N.E5, N.C5], mel: [[0, N.G4, 2], [2, N.D5, 2], [4, N.C5, 3], [7, N.G4, 1]] },
      { bass: N.F2, chord: [N.F3, N.A3, N.C4, N.E4], arp: [N.F4, N.C5, N.A4, N.E5, N.C5, N.A4, N.F4, N.C5], mel: [[0, N.G4, 1], [1, N.G5, 2], [3, N.E5, 2], [5, N.C5, 1.5], [6.5, N.B4, 1.5]] },
      { bass: N.G2, chord: [N.F3, N.A3, N.C4, N.G4], arp: [N.G4, N.D5, N.F5, N.D5, N.C5, N.B4, N.G4, N.D4], mel: [[0, N.A4, 2], [2, N.F5, 1], [3, N.F5, 1], [4, N.E5, 2], [6, N.C5, 2]] },
      { bass: N.C3, chord: [N.C4, N.E4, N.G4, N.C5], arp: [N.C4, N.G4, N.E5, N.G5, N.E5, N.C5, N.G4, N.E4], mel: [[0, N.D5, 2], [2, N.C5, 4], [6, N.E5, 2]] },
      // Bars 7-8: Romantic sweet hook blend (Fmaj7 -> G6 -> Cmaj7)
      { bass: N.F2, chord: [N.F3, N.A3, N.C4, N.E4], arp: [N.F4, N.A4, N.C5, N.E5, N.G5, N.E5, N.C5, N.A4], mel: [[0, N.A5, 2.5], [2.5, N.G5, 1.5], [4, N.E5, 2], [6, N.D5, 2]] },
      { bass: N.G2, chord: [N.G3, N.B3, N.D4, N.F4], arp: [N.G4, N.B4, N.D5, N.G5, N.D5, N.B4, N.G4, N.D4], mel: [[0, N.D5, 3], [3, N.E5, 2], [5, N.C5, 3]] },
    ],
  },

  memories: {
    label: 'Memory Medley',
    stepSec: 60 / 164, // 82 BPM soulful emotional ballad groove
    groove: 'ballad',
    leadVoice: 'flute',
    bars: [
      // Soulful nostalgic minor-to-major mashup (Cm9 -> Abmaj7 -> Eb -> Bb)
      { bass: N.C3, chord: [N.C4, N.Eb4, N.G4, N.D5], arp: [N.C4, N.G4, N.D5, N.Eb5, N.G5, N.Eb5, N.D5, N.G4], mel: [[0, N.G5, 2.5], [2.5, N.F5, 1.5], [4, N.Eb5, 2.5], [6.5, N.D5, 1.5]] },
      { bass: N.Ab2, chord: [N.Ab3, N.C4, N.Eb4, N.G4], arp: [N.Ab3, N.Eb4, N.C5, N.Eb5, N.G5, N.Eb5, N.C5, N.Eb4], mel: [[0, N.C5, 3], [3, N.D5, 1.5], [4.5, N.Eb5, 3.5]] },
      { bass: N.Eb2, chord: [N.Eb3, N.G3, N.Bb3, N.D4], arp: [N.Eb4, N.Bb4, N.D5, N.G5, N.Bb5, N.G5, N.D5, N.Bb4], mel: [[0, N.Bb5, 2.5], [2.5, N.Ab5, 1.5], [4, N.G5, 2], [6, N.F5, 2]] },
      { bass: N.Bb2, chord: [N.Bb3, N.D4, N.F4, N.Eb5], arp: [N.Bb3, N.F4, N.Bb4, N.D5, N.F5, N.D5, N.Bb4, N.F4], mel: [[0, N.F5, 4], [4, N.Eb5, 2], [6, N.D5, 2]] },
      // Second mashup theme (Abmaj7 -> Bb -> Gm7 -> Cm7 -> Fm7 -> Bb9sus4)
      { bass: N.Ab2, chord: [N.Ab3, N.C4, N.Eb4, N.G4], arp: [N.Ab3, N.Eb4, N.G4, N.C5, N.Eb5, N.C5, N.G4, N.Eb4], mel: [[0, N.Eb5, 2], [2, N.F5, 2], [4, N.G5, 2.5], [6.5, N.Ab5, 1.5]] },
      { bass: N.Bb2, chord: [N.Bb3, N.D4, N.F4, N.Bb4], arp: [N.Bb3, N.F4, N.Bb4, N.D5, N.F5, N.D5, N.Bb4, N.F4], mel: [[0, N.G5, 2], [2, N.F5, 2], [4, N.D5, 4]] },
      { bass: N.G2, chord: [N.G3, N.Bb3, N.D4, N.F4], arp: [N.G3, N.D4, N.F4, N.Bb4, N.D5, N.Bb4, N.F4, N.D4], mel: [[0, N.Eb5, 2.5], [2.5, N.D5, 1.5], [4, N.C5, 4]] },
      { bass: N.Bb2, chord: [N.F3, N.Bb3, N.Eb4, N.F4], arp: [N.Bb3, N.Eb4, N.F4, N.Bb4, N.D5, N.Bb4, N.F4, N.Eb4], mel: [[0, N.D5, 3], [3, N.Eb5, 2], [5, N.F5, 3]] },
    ],
  },

  letter: {
    label: 'Velvet Serenade',
    stepSec: 60 / 148, // 74 BPM intimate acoustic serenade for Pori
    groove: 'intimate',
    leadVoice: 'piano',
    bars: [
      { bass: N.D3, chord: [N.D4, N.F4, N.A4, N.E5], arp: [N.D3, N.A3, N.E4, N.F4, N.A4, N.F4, N.E4, N.A3], mel: [[0, N.A5, 2.5], [2.5, N.G5, 1.5], [4, N.F5, 2], [6, N.E5, 2]] },
      { bass: N.Bb2, chord: [N.Bb3, N.D4, N.F4, N.A4], arp: [N.Bb2, N.F3, N.A3, N.D4, N.F4, N.D4, N.A3, N.F3], mel: [[0, N.D5, 3.5], [3.5, N.C5, 1.5], [5, N.D5, 3]] },
      { bass: N.F2, chord: [N.F3, N.A3, N.C4, N.E4], arp: [N.F3, N.C4, N.E4, N.A4, N.C5, N.A4, N.E4, N.C4], mel: [[0, N.C5, 2.5], [2.5, N.D5, 1.5], [4, N.E5, 2.5], [6.5, N.F5, 1.5]] },
      { bass: N.C3, chord: [N.C4, N.E4, N.G4, N.D5], arp: [N.C3, N.G3, N.D4, N.E4, N.G4, N.E4, N.D4, N.G3], mel: [[0, N.E5, 4], [4, N.D5, 2], [6, N.C5, 2]] },
      { bass: N.G2, chord: [N.G3, N.Bb3, N.D4, N.F4], arp: [N.G3, N.D4, N.F4, N.Bb4, N.D5, N.Bb4, N.F4, N.D4], mel: [[0, N.Bb4, 2], [2, N.D5, 2], [4, N.F5, 2.5], [6.5, N.G5, 1.5]] },
      { bass: N.C3, chord: [N.C4, N.E4, N.Bb4, N.D5], arp: [N.C3, N.G3, N.Bb3, N.E4, N.G4, N.E4, N.Bb3, N.G3], mel: [[0, N.E5, 2.5], [2.5, N.D5, 1.5], [4, N.C5, 4]] },
      { bass: N.A2, chord: [N.A3, N.C4, N.E4, N.G4], arp: [N.A3, N.E4, N.G4, N.C5, N.E5, N.C5, N.G4, N.E4], mel: [[0, N.A4, 2.5], [2.5, N.C5, 1.5], [4, N.E5, 4]] },
      { bass: N.D3, chord: [N.D4, N.F4, N.A4, N.C5], arp: [N.D3, N.A3, N.C4, N.F4, N.A4, N.F4, N.C4, N.A3], mel: [[0, N.F5, 3], [3, N.E5, 2], [5, N.D5, 3]] },
    ],
  },

  surprise: {
    label: 'Forever Finale',
    stepSec: 60 / 184, // 92 BPM radiant triumphant romantic finale
    groove: 'lofi',
    leadVoice: 'singing',
    bars: [
      { bass: N.G2, chord: [N.G3, N.B3, N.D4, N.Fs4], arp: [N.G4, N.D5, N.Fs5, N.B5, N.Fs5, N.D5, N.B4, N.D5], mel: [[0, N.B5, 2.5], [2.5, N.A5, 1.5], [4, N.G5, 2], [6, N.D5, 2]] },
      { bass: N.Fs2, chord: [N.D3, N.A3, N.D4, N.Fs4], arp: [N.Fs4, N.A4, N.D5, N.Fs5, N.D5, N.A4, N.Fs4, N.A4], mel: [[0, N.A5, 3], [3, N.G5, 1.5], [4.5, N.Fs5, 3.5]] },
      { bass: N.E2, chord: [N.E3, N.G3, N.B3, N.D4], arp: [N.E4, N.B4, N.D5, N.G5, N.D5, N.B4, N.G4, N.B4], mel: [[0, N.G5, 2.5], [2.5, N.Fs5, 1.5], [4, N.E5, 2], [6, N.D5, 2]] },
      { bass: N.C3, chord: [N.C4, N.E4, N.G4, N.D5], arp: [N.C4, N.G4, N.D5, N.E5, N.G5, N.E5, N.D5, N.G4], mel: [[0, N.E5, 3], [3, N.Fs5, 2], [5, N.G5, 3]] },
      { bass: N.C3, chord: [N.C4, N.E4, N.G4, N.B4], arp: [N.C4, N.G4, N.B4, N.E5, N.G5, N.E5, N.B4, N.G4], mel: [[0, N.B5, 2.5], [2.5, N.A5, 1.5], [4, N.G5, 2.5], [6.5, N.E5, 1.5]] },
      { bass: N.D3, chord: [N.D4, N.Fs4, N.A4, N.C5], arp: [N.D4, N.A4, N.C5, N.Fs5, N.A5, N.Fs5, N.C5, N.A4], mel: [[0, N.Fs5, 3], [3, N.G5, 2], [5, N.A5, 3]] },
      { bass: N.B2, chord: [N.B3, N.D4, N.Fs4, N.A4], arp: [N.B3, N.Fs4, N.A4, N.D5, N.Fs5, N.D5, N.A4, N.Fs4], mel: [[0, N.B5, 2.5], [2.5, N.Cs6, 1.5], [4, N.D6, 4]] },
      { bass: N.D3, chord: [N.G3, N.C4, N.D4, N.G4], arp: [N.D4, N.G4, N.B4, N.D5, N.G5, N.D5, N.B4, N.G4], mel: [[0, N.B5, 2], [2, N.A5, 2], [4, N.G5, 4]] },
    ],
  },
}

function resolveSceneKey(phase) {
  if (phase === 'cake') return 'cake'
  if (phase === 'memories') return 'memories'
  if (phase === 'letter') return 'letter'
  if (phase === 'surprise') return 'surprise'
  return 'entered'
}

class RomanticSoundtrackEngine {
  constructor() {
    this.ctx = null
    this.masterGain = null
    this.sceneGain = null
    this.dryBus = null
    this.wetBus = null
    this.noiseBuffer = null
    this.schedulerId = null
    this.crossfadeTimerId = null
    this.isPlaying = false
    this.isMuted = false
    this.started = false
    this.sceneKey = 'entered'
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
    const score = SCENE_SCORES[this.sceneKey] || SCENE_SCORES.entered
    return {
      started: this.started,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      scene: this.sceneKey,
      trackLabel: score.label,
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
    masterGain.connect(ctx.destination)

    const sceneGain = ctx.createGain()
    sceneGain.gain.setValueAtTime(1.0, ctx.currentTime)
    sceneGain.connect(masterGain)

    const dryBus = ctx.createGain()
    dryBus.gain.value = 0.78
    dryBus.connect(sceneGain)

    // Lightweight warm dual-tap stereo shimmer delay/reverb (zero heavy FFT convolution)
    const wetBus = ctx.createGain()
    wetBus.gain.value = 0.36

    const delayL = ctx.createDelay(1.0)
    const delayR = ctx.createDelay(1.0)
    delayL.delayTime.value = 0.28
    delayR.delayTime.value = 0.41

    const fbL = ctx.createGain()
    const fbR = ctx.createGain()
    fbL.gain.value = 0.34
    fbR.gain.value = 0.32

    const dampFilter = ctx.createBiquadFilter()
    dampFilter.type = 'lowpass'
    dampFilter.frequency.value = 2600

    wetBus.connect(dampFilter)
    dampFilter.connect(delayL)
    dampFilter.connect(delayR)
    delayL.connect(fbL)
    fbL.connect(delayR)
    delayR.connect(fbR)
    fbR.connect(delayL)

    if (ctx.createStereoPanner) {
      const panL = ctx.createStereoPanner()
      const panR = ctx.createStereoPanner()
      panL.pan.value = -0.55
      panR.pan.value = 0.55
      delayL.connect(panL)
      delayR.connect(panR)
      panL.connect(sceneGain)
      panR.connect(sceneGain)
    } else {
      delayL.connect(sceneGain)
      delayR.connect(sceneGain)
    }

    // Pre-generate white noise buffer for lo-fi shaker & crisp finger-snap percussion
    const rate = ctx.sampleRate
    const noiseLen = Math.floor(rate * 0.25)
    const noiseBuf = ctx.createBuffer(1, noiseLen, rate)
    const noiseData = noiseBuf.getChannelData(0)
    for (let i = 0; i < noiseLen; i++) {
      noiseData[i] = Math.random() * 2 - 1
    }

    this.ctx = ctx
    this.masterGain = masterGain
    this.sceneGain = sceneGain
    this.dryBus = dryBus
    this.wetBus = wetBus
    this.noiseBuffer = noiseBuf
    return true
  }

  connectPanned(node, pan, sendWet = true) {
    if (!this.ctx || !this.dryBus || !this.wetBus) return
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner()
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan))
      node.connect(p)
      p.connect(this.dryBus)
      if (sendWet) p.connect(this.wetBus)
    } else {
      node.connect(this.dryBus)
      if (sendWet) node.connect(this.wetBus)
    }
  }

  playBassNote(midi, when, durationSec) {
    if (!this.ctx) return
    const ctx = this.ctx
    const freq = midiToFreq(midi)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(280, when)

    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, when)
    env.gain.linearRampToValueAtTime(0.16, when + 0.03)
    env.gain.exponentialRampToValueAtTime(0.06, when + durationSec * 0.7)
    env.gain.exponentialRampToValueAtTime(0.0001, when + durationSec)

    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, when)
    osc.connect(filter)
    filter.connect(env)
    this.connectPanned(env, 0, false)
    osc.start(when)
    osc.stop(when + durationSec + 0.04)
  }

  playRhodesChord(midis, when, durationSec) {
    if (!this.ctx) return
    const ctx = this.ctx

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(1600, when)
    filter.frequency.exponentialRampToValueAtTime(750, when + durationSec)

    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, when)
    env.gain.linearRampToValueAtTime(0.045, when + 0.05)
    env.gain.setValueAtTime(0.038, when + Math.max(0.1, durationSec * 0.55))
    env.gain.exponentialRampToValueAtTime(0.0001, when + durationSec + 0.15)
    filter.connect(env)
    this.connectPanned(env, -0.08, true)

    for (let i = 0; i < midis.length; i++) {
      const f = midiToFreq(midis[i])
      const osc = ctx.createOscillator()
      osc.type = i % 2 === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(f * (i === 0 ? 0.999 : 1.0012), when)
      osc.connect(filter)
      osc.start(when)
      osc.stop(when + durationSec + 0.2)
    }
  }

  playPluckArp(midi, when, durationSec, pan = 0, vel = 0.55) {
    if (!this.ctx) return
    const ctx = this.ctx
    const freq = midiToFreq(midi)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(Math.min(3400, freq * 5.2), when)
    filter.frequency.exponentialRampToValueAtTime(Math.max(460, freq * 1.3), when + durationSec * 0.8)

    const env = ctx.createGain()
    const peak = 0.085 * vel
    env.gain.setValueAtTime(0.0001, when)
    env.gain.linearRampToValueAtTime(peak, when + 0.008)
    env.gain.exponentialRampToValueAtTime(peak * 0.25, when + durationSec * 0.35)
    env.gain.exponentialRampToValueAtTime(0.0001, when + durationSec)
    filter.connect(env)
    this.connectPanned(env, pan, true)

    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, when)
    osc.connect(filter)
    osc.start(when)
    osc.stop(when + durationSec + 0.04)
  }

  playExpressiveLead(midi, when, durationSec, mode = 'singing', pan = 0.1) {
    if (!this.ctx) return
    const ctx = this.ctx
    const freq = midiToFreq(midi)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(mode === 'chime' ? 4200 : 2400, when)
    filter.frequency.exponentialRampToValueAtTime(mode === 'chime' ? 1400 : 950, when + durationSec)

    const env = ctx.createGain()
    const attack = mode === 'chime' ? 0.008 : mode === 'flute' ? 0.075 : 0.025
    const peak = mode === 'chime' ? 0.11 : 0.135
    env.gain.setValueAtTime(0.0001, when)
    env.gain.linearRampToValueAtTime(peak, when + attack)
    env.gain.exponentialRampToValueAtTime(peak * 0.65, when + durationSec * 0.55)
    env.gain.exponentialRampToValueAtTime(0.0001, when + durationSec + 0.08)
    filter.connect(env)
    this.connectPanned(env, pan, true)

    const mainOsc = ctx.createOscillator()
    mainOsc.type = mode === 'chime' ? 'sine' : 'triangle'
    mainOsc.frequency.setValueAtTime(freq * 0.992, when)
    mainOsc.frequency.exponentialRampToValueAtTime(freq, when + 0.045)

    // Subtle human-like pitch vibrato for romantic warmth
    if (mode !== 'chime') {
      const vibOsc = ctx.createOscillator()
      const vibDepth = ctx.createGain()
      vibOsc.frequency.setValueAtTime(5.1, when)
      vibDepth.gain.setValueAtTime(0, when)
      vibDepth.gain.linearRampToValueAtTime(freq * 0.0045, when + Math.min(0.28, durationSec * 0.45))
      vibOsc.connect(vibDepth)
      vibDepth.connect(mainOsc.frequency)
      vibOsc.start(when)
      vibOsc.stop(when + durationSec + 0.12)
    }

    mainOsc.connect(filter)
    mainOsc.start(when)
    mainOsc.stop(when + durationSec + 0.12)

    // Bell / harmonic sparkle overtone layer
    const overOsc = ctx.createOscillator()
    overOsc.type = 'sine'
    overOsc.frequency.setValueAtTime(freq * (mode === 'chime' ? 3 : 2), when)
    const overGain = ctx.createGain()
    overGain.gain.setValueAtTime(mode === 'chime' ? 0.24 : 0.14, when)
    overGain.gain.exponentialRampToValueAtTime(0.005, when + Math.min(0.45, durationSec * 0.7))
    overOsc.connect(overGain)
    overGain.connect(filter)
    overOsc.start(when)
    overOsc.stop(when + durationSec + 0.12)
  }

  playGrooveHit(kind, when) {
    if (!this.ctx || !this.noiseBuffer) return
    const ctx = this.ctx

    if (kind === 'kick') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(115, when)
      osc.frequency.exponentialRampToValueAtTime(42, when + 0.09)
      gain.gain.setValueAtTime(0.18, when)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.14)
      osc.connect(gain)
      this.connectPanned(gain, 0, false)
      osc.start(when)
      osc.stop(when + 0.16)
      return
    }

    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()

    if (kind === 'snap') {
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(1950, when)
      filter.Q.value = 1.6
      gain.gain.setValueAtTime(0.075, when)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.075)
      noise.connect(filter)
      filter.connect(gain)
      this.connectPanned(gain, 0.18, true)
      noise.start(when)
      noise.stop(when + 0.09)
    } else if (kind === 'shaker') {
      filter.type = 'highpass'
      filter.frequency.setValueAtTime(5200, when)
      gain.gain.setValueAtTime(0.022, when)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.045)
      noise.connect(filter)
      filter.connect(gain)
      this.connectPanned(gain, -0.22, false)
      noise.start(when)
      noise.stop(when + 0.055)
    }
  }

  scheduleLookahead() {
    if (!this.ctx || !this.isPlaying) return
    const score = SCENE_SCORES[this.sceneKey] || SCENE_SCORES.entered
    const stepSec = score.stepSec
    const horizon = this.ctx.currentTime + 0.55

    while (this.nextStepTime < horizon) {
      const bar = score.bars[this.currentBar % score.bars.length]
      const stepTime = this.nextStepTime
      const s = this.currentStep

      if (s === 0) {
        this.playBassNote(bar.bass, stepTime, stepSec * 7.6)
        this.playRhodesChord(bar.chord, stepTime, stepSec * 7.8)
      } else if (s === 4 && score.groove !== 'intimate') {
        this.playBassNote(bar.bass, stepTime, stepSec * 3.6)
      }

      // Plucked arpeggio accompaniment
      const arpNote = bar.arp[s]
      if (arpNote) {
        const pan = (s % 2 === 0 ? -0.24 : 0.24) * 0.85
        this.playPluckArp(arpNote, stepTime, stepSec * 2.2, pan, s === 0 ? 0.68 : 0.46)
      }

      // Expressive melody line with swing offsets
      for (let i = 0; i < bar.mel.length; i++) {
        const [beatOffset, noteMidi, beatLen] = bar.mel[i]
        const wholeStep = Math.floor(beatOffset)
        if (wholeStep === s) {
          const fracDelay = (beatOffset - wholeStep) * stepSec
          const noteTime = stepTime + fracDelay
          const melPan = ((noteMidi - 67) / 18) * 0.32 + 0.08
          this.playExpressiveLead(noteMidi, noteTime, stepSec * beatLen * 1.15, score.leadVoice, melPan)
        }
      }

      // Soft rhythm groove tailored to page mood
      if (score.groove === 'lofi' || score.groove === 'party') {
        if (s === 0 || s === 3) this.playGrooveHit('kick', stepTime)
        if (s === 2 || s === 6) this.playGrooveHit('snap', stepTime)
        if (s % 2 === 1) this.playGrooveHit('shaker', stepTime)
      } else if (score.groove === 'ballad') {
        if (s === 0) this.playGrooveHit('kick', stepTime)
        if (s === 4) this.playGrooveHit('snap', stepTime)
        if (s === 2 || s === 6) this.playGrooveHit('shaker', stepTime)
      }

      this.nextStepTime += stepSec
      this.currentStep += 1
      if (this.currentStep >= 8) {
        this.currentStep = 0
        this.currentBar = (this.currentBar + 1) % score.bars.length
      }
    }
  }

  start(initialPhase = 'entered') {
    try {
      this.sceneKey = resolveSceneKey(initialPhase)
      if (!this.ensureGraph() || !this.ctx || !this.masterGain || !this.sceneGain) return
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
      this.currentBar = 0
      this.currentStep = 0
      const now = this.ctx.currentTime
      this.sceneGain.gain.setValueAtTime(1.0, now)
      this.masterGain.gain.cancelScheduledValues(now)
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now)
      this.masterGain.gain.linearRampToValueAtTime(0.85, now + 0.7)

      this.nextStepTime = now + 0.05
      this.scheduleLookahead()
      if (!this.schedulerId) {
        this.schedulerId = window.setInterval(() => this.scheduleLookahead(), 180)
      }
      this.emit()
    } catch {
      // Fail safely without impacting visual UX
    }
  }

  setScene(phase) {
    const nextScene = resolveSceneKey(phase)
    if (nextScene === this.sceneKey) return
    this.sceneKey = nextScene
    this.emit()

    if (!this.started || !this.isPlaying || !this.ctx || !this.sceneGain) return

    if (this.crossfadeTimerId) {
      clearTimeout(this.crossfadeTimerId)
      this.crossfadeTimerId = null
    }

    const now = this.ctx.currentTime
    this.sceneGain.gain.cancelScheduledValues(now)
    this.sceneGain.gain.setValueAtTime(Math.max(0.0001, this.sceneGain.gain.value), now)
    this.sceneGain.gain.linearRampToValueAtTime(0.02, now + 0.28)

    this.crossfadeTimerId = window.setTimeout(() => {
      this.crossfadeTimerId = null
      if (!this.ctx || !this.sceneGain || !this.isPlaying) return
      const switchTime = this.ctx.currentTime
      this.currentBar = 0
      this.currentStep = 0
      this.nextStepTime = switchTime + 0.04
      this.sceneGain.gain.cancelScheduledValues(switchTime)
      this.sceneGain.gain.setValueAtTime(0.02, switchTime)
      this.sceneGain.gain.linearRampToValueAtTime(1.0, switchTime + 0.48)
      this.scheduleLookahead()
    }, 280)
  }

  toggleMute() {
    if (!this.started) {
      this.start(this.sceneKey)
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
    this.masterGain.gain.linearRampToValueAtTime(this.isMuted ? 0.0001 : 0.85, now + 0.3)
    this.emit()
  }
}

export const romanticSoundtrack = new RomanticSoundtrackEngine()
