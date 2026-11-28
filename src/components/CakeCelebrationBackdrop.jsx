import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getCakeLayout } from '../utils/sceneLayout.js'
import WishBirthdayText3D from './WishBirthdayText3D.jsx'

const DOME_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const DOME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uLitFraction;
  uniform float uWishMix;
  uniform float uOpacity;
  varying vec3 vWorldDir;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3D(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise3D(p);
      p = p * 2.07 + vec3(11.3, 7.1, 17.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = dir.y;
    float t = uTime * 0.065;

    float n1 = fbm(dir * 2.4 + vec3(t, -t * 0.6, t * 0.4));
    float n2 = fbm(dir * 4.6 + vec3(-t * 0.8, t * 0.5, 2.3));

    float horizonGlow = exp(-abs(elev + 0.04) * 3.1);
    float ribbonBand = smoothstep(0.36, 0.82, n1 * 0.65 + n2 * 0.45) * (0.45 + 0.55 * horizonGlow);

    vec3 plumMist = vec3(0.24, 0.09, 0.38);
    vec3 berryAurora = vec3(0.62, 0.18, 0.52);
    vec3 champagneGold = vec3(0.96, 0.72, 0.44);

    vec3 col = plumMist * (0.28 + horizonGlow * 0.48)
      + berryAurora * ribbonBand * (0.52 + uLitFraction * 0.34 + uWishMix * 0.28)
      + champagneGold * smoothstep(0.58, 0.94, n2) * horizonGlow * (0.24 + uLitFraction * 0.28 + uWishMix * 0.4);

    float curtain = pow(max(0.0, sin(atan(dir.z, dir.x) * 3.0 + n1 * 3.6 + t * 2.2) * 0.5 + 0.5), 2.4);
    col += vec3(0.78, 0.46, 0.96) * curtain * smoothstep(-0.2, 0.6, elev) * 0.22;

    float alpha = clamp(
      (0.18 + horizonGlow * 0.24 + ribbonBand * 0.32 + curtain * 0.14) * uOpacity,
      0.0,
      0.72
    );
    gl_FragColor = vec4(col, alpha);
  }
`

const FAIRY_SPARK_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uLitBoost;
  uniform float uReducedMotion;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float motion = 1.0 - uReducedMotion;
    float cycle = mod(p.y + 2.2 + uTime * aSpeed * 0.36 * motion, 6.2) - 2.2;
    p.y = cycle;
    float angle = uTime * (0.18 + aSpeed * 0.14) * motion + aPhase;
    p.x += sin(angle) * 0.24 * motion;
    p.z += cos(angle * 0.85) * 0.24 * motion;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + aSpeed * 1.6) * motion + aPhase);
    float edgeFade = smoothstep(-2.2, -1.35, p.y) * (1.0 - smoothstep(3.15, 4.0, p.y));

    vColor = mix(aColor, vec3(1.0, 0.9, 0.68), uLitBoost * 0.35);
    vAlpha = twinkle * edgeFade * (0.58 + uLitBoost * 0.42);
    gl_PointSize = aSize * uPixelRatio * (1.0 + uLitBoost * 0.28) * (140.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`

const FAIRY_SPARK_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 24.0);
    float halo = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vColor + vec3(0.28) * core, (core * 0.75 + halo * 0.48) * vAlpha);
  }
`

const PEDESTAL_HALO_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uLitFraction;
  uniform float uWishMix;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float a = atan(p.y, p.x);
    float coreGlow = exp(-r * r * 5.2) * (0.34 + uLitFraction * 0.18 + uWishMix * 0.22);
    float ring1 = exp(-pow((r - 0.62) * 18.0, 2.0)) * (0.55 + 0.45 * sin(a * 8.0 + uTime * 1.4));
    float ring2 = exp(-pow((r - 0.84) * 22.0, 2.0)) * (0.45 + 0.55 * cos(a * 12.0 - uTime * 1.1));

    vec3 pinkGlow = vec3(1.0, 0.52, 0.82);
    vec3 goldGlow = vec3(1.0, 0.82, 0.48);
    vec3 lavender = vec3(0.72, 0.56, 1.0);

    vec3 col = pinkGlow * coreGlow + mix(lavender, goldGlow, 0.55 + uWishMix * 0.45) * (ring1 * 0.42 + ring2 * 0.34);
    float alpha = clamp(coreGlow + ring1 * 0.42 + ring2 * 0.32, 0.0, 0.92) * smoothstep(1.0, 0.72, r);
    gl_FragColor = vec4(col, alpha);
  }
`

const WISH_RING_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ring = exp(-pow((r - 0.82) * 10.5, 2.0));
    float innerMist = exp(-pow((r - 0.72) * 5.2, 2.0)) * 0.35;
    vec3 col = mix(vec3(1.0, 0.56, 0.86), vec3(1.0, 0.88, 0.56), smoothstep(0.6, 0.95, r));
    gl_FragColor = vec4(col, (ring + innerMist) * uOpacity);
  }
`

const BALLOON_SPECS = [
  { pos: [-3.35, 1.35, -1.9], color: '#ff70c8', scale: 1.02, phase: 0.2 },
  { pos: [-2.65, 2.05, -2.85], color: '#c496ff', scale: 0.88, phase: 1.4 },
  { pos: [-4.05, 0.35, -2.55], color: '#f7c58f', scale: 0.84, phase: 2.6 },
  { pos: [-2.95, -0.35, -3.3], color: '#ff96d8', scale: 0.78, phase: 3.8 },
  { pos: [3.35, 1.85, -3.15], color: '#f7c58f', scale: 0.96, phase: 0.9 },
  { pos: [4.25, 0.95, -2.45], color: '#c496ff', scale: 0.88, phase: 2.1 },
  { pos: [2.75, 2.35, -3.65], color: '#ff70c8', scale: 0.8, phase: 3.3 },
  { pos: [4.45, -0.4, -3.35], color: '#ffe1f2', scale: 0.78, phase: 4.5 },
]

const BALLOON_MOBILE_SCALE = 0.62
const SHARDS_PER_BALLOON = 14
const SPARKS_PER_BALLOON = 22
const RUPTURE_DURATION = 0.048
const SHARD_LIFETIME = 1.08
const SPARK_LIFETIME = 0.96
const PUFF_DURATION = 0.28
const RESPAWN_DELAY = 7.5
const RESPAWN_RISE_DURATION = 1.65

let sharedPopAudioCtx = null

/**
 * Synthesizes a crisp acoustic balloon pop (air-pressure thump + latex snap)
 * directly from the user's tap/click gesture with graceful fallback.
 */
function playBalloonPopSound() {
  if (typeof window === 'undefined') return
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!sharedPopAudioCtx) {
      sharedPopAudioCtx = new AudioCtx()
    }
    const ctx = sharedPopAudioCtx
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }

    const now = ctx.currentTime

    // 1. Sub-bass pressure wave thump
    const thumpOsc = ctx.createOscillator()
    const thumpGain = ctx.createGain()
    thumpOsc.type = 'sine'
    thumpOsc.frequency.setValueAtTime(195, now)
    thumpOsc.frequency.exponentialRampToValueAtTime(38, now + 0.075)
    thumpGain.gain.setValueAtTime(0.42, now)
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)
    thumpOsc.connect(thumpGain)
    thumpGain.connect(ctx.destination)
    thumpOsc.start(now)
    thumpOsc.stop(now + 0.095)

    // 2. Band-passed noise snap of tearing rubber
    const sampleCount = Math.floor(ctx.sampleRate * 0.085)
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.pow(1 - i / sampleCount, 2.2)
      data[i] = (Math.random() * 2 - 1) * env
    }
    const noiseSrc = ctx.createBufferSource()
    noiseSrc.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1050, now)
    filter.Q.setValueAtTime(0.85, now)
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.55, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085)
    noiseSrc.connect(filter)
    filter.connect(noiseGain)
    noiseGain.connect(ctx.destination)
    noiseSrc.start(now)
  } catch {
    // AudioContext blocked or unsupported; visual pop proceeds cleanly
  }
}

function seeded(index, salt) {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

function createBalloonGeometry() {
  const geo = new THREE.SphereGeometry(0.32, 24, 20)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const ny = THREE.MathUtils.clamp((y + 0.32) / 0.64, 0, 1)
    const taper = 0.58 + 0.52 * Math.sin(ny * Math.PI * 0.88)
    pos.setXYZ(i, x * taper, y * 1.24, z * taper)
  }
  geo.computeVertexNormals()
  return geo
}

function createBalloonRibbonGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.4, 0),
    new THREE.Vector3(0.05, -0.68, 0.04),
    new THREE.Vector3(-0.06, -0.98, -0.03),
    new THREE.Vector3(0.04, -1.28, 0.03),
    new THREE.Vector3(-0.03, -1.56, 0),
  ])
  return new THREE.TubeGeometry(curve, 18, 0.0085, 6, false)
}

function createCurledShardGeometry() {
  // Slightly curved irregular triangular/ribbon latex scrap
  const geo = new THREE.PlaneGeometry(0.11, 0.065, 3, 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const edgeTaper = 1 - Math.abs(x / 0.055) * 0.38
    pos.setXYZ(i, x, y * edgeTaper, Math.sin((x + 0.055) * 32) * 0.018)
  }
  geo.computeVertexNormals()
  return geo
}

function createAirPuffTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const c = size / 2
    const grad = ctx.createRadialGradient(c, c, size * 0.14, c, c, c)
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)')
    grad.addColorStop(0.45, 'rgba(255, 240, 250, 0.42)')
    grad.addColorStop(0.7, 'rgba(255, 198, 236, 0.65)')
    grad.addColorStop(0.86, 'rgba(255, 236, 200, 0.25)')
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createShardPool(totalShards) {
  const dummy = new THREE.Object3D()
  const items = Array.from({ length: totalShards }, (_, i) => {
    const localIdx = i % SHARDS_PER_BALLOON
    const phi = Math.acos(1 - (2 * (localIdx + 0.5)) / SHARDS_PER_BALLOON)
    const theta = localIdx * 2.39996 + seeded(i, 91) * 0.45
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi) * 0.85 + 0.25,
      Math.sin(phi) * Math.sin(theta),
    ).normalize()
    const speed = 2.6 + seeded(i, 92) * 2.1
    return {
      active: false,
      age: 0,
      origin: new THREE.Vector3(),
      vel: dir.multiplyScalar(speed),
      rot: new THREE.Euler(seeded(i, 93) * 6, seeded(i, 94) * 6, seeded(i, 95) * 6),
      spin: new THREE.Vector3(
        (seeded(i, 96) - 0.5) * 18,
        (seeded(i, 97) - 0.5) * 18,
        (seeded(i, 98) - 0.5) * 18,
      ),
      scale: 0.72 + seeded(i, 99) * 0.65,
    }
  })
  return { items, dummy }
}

function createPopSparkPool(totalPopSparks) {
  const dummy = new THREE.Object3D()
  const goldPalette = ['#fff2c6', '#ffd478', '#ff94da', '#ffffff'].map((h) => new THREE.Color(h))
  const items = Array.from({ length: totalPopSparks }, (_, i) => {
    const phi = seeded(i, 101) * Math.PI
    const theta = seeded(i, 102) * Math.PI * 2
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi) * 0.9 + 0.2,
      Math.sin(phi) * Math.sin(theta),
    ).normalize()
    const speed = 1.9 + seeded(i, 103) * 2.9
    return {
      active: false,
      age: 0,
      origin: new THREE.Vector3(),
      vel: dir.multiplyScalar(speed),
      spin: (seeded(i, 104) - 0.5) * 14,
      scale: 0.65 + seeded(i, 105) * 0.75,
      color: goldPalette[i % goldPalette.length],
    }
  })
  return { items, dummy }
}

/**
 * Festive 3D celebration ambiance exclusive to the Birthday Cake phase:
 * 360 aurora sky dome, enchanted pedestal light pool & rotating starlight rings,
 * curving fairy-light string garland, interactive tappable balloons with realistic pop physics
 * (pressure snap stretch, air-puff shockwave, flying curled latex scraps, confetti & falling ribbon),
 * fluttering metallic confetti, ascending fairy sparks, and a wish celebration pulse wave.
 */
export default function CakeCelebrationBackdrop({
  active,
  cakeMode,
  litCount,
  wishMade,
  hasSlice,
  reducedMotion,
}) {
  const { viewport, size, gl } = useThree()
  const isMobile = size.width < 768
  const isCutMode = cakeMode === 'cut'
  const cakeLayout = useMemo(
    () => getCakeLayout(viewport, size, wishMade, hasSlice),
    [viewport, size, wishMade, hasSlice],
  )

  const domeUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uLitFraction: { value: 0 },
      uWishMix: { value: 0 },
      uOpacity: { value: 0.96 },
    }),
    [],
  )

  const pedestalUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uLitFraction: { value: 0 },
      uWishMix: { value: 0 },
    }),
    [],
  )

  const sparkUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
      uLitBoost: { value: 0 },
      uReducedMotion: { value: reducedMotion ? 1 : 0 },
    }),
    [gl, reducedMotion],
  )

  const wishRingUniforms = useMemo(() => ({ uOpacity: { value: 0 } }), [])

  const domeMatRef = useRef(null)
  const pedestalMatRef = useRef(null)
  const sparkMatRef = useRef(null)
  const balloonGroupRefs = useRef([])
  const balloonBodyRefs = useRef([])
  const ribbonDropRefs = useRef([])
  const knotMatRefs = useRef([])
  const ribbonMatRefs = useRef([])
  const puffMeshRefs = useRef([])
  const puffMatRefs = useRef([])
  const shardMeshRef = useRef(null)
  const popSparkMeshRef = useRef(null)
  const bulbMatRefs = useRef([])
  const confettiMeshRef = useRef(null)
  const wishWaveRef = useRef(null)
  const wishWaveMatRef = useRef(null)
  const wishWaveAgeRef = useRef(-1)
  const prevWishRef = useRef(wishMade)
  const litSmoothRef = useRef(0)
  const wishSmoothRef = useRef(0)
  const hoveredBalloonRef = useRef(false)

  // Per-balloon lifecycle & particle pool state (pre-allocated, zero GC churn in useFrame)
  const balloonStatesRef = useRef(
    BALLOON_SPECS.map(() => ({
      status: 'alive', // 'alive' | 'rupturing' | 'popped' | 'respawning'
      popAge: 0,
      respawnT: 0,
      popOrigin: new THREE.Vector3(),
      popScale: 1,
    })),
  )

  const totalShards = BALLOON_SPECS.length * SHARDS_PER_BALLOON
  const totalPopSparks = BALLOON_SPECS.length * SPARKS_PER_BALLOON

  const shardPoolRef = useRef(null)
  const popSparkPoolRef = useRef(null)

  const balloonGeo = useMemo(() => createBalloonGeometry(), [])
  const ribbonGeo = useMemo(() => createBalloonRibbonGeometry(), [])
  const shardGeo = useMemo(() => createCurledShardGeometry(), [])
  const popSparkGeo = useMemo(() => new THREE.PlaneGeometry(0.055, 0.055), [])
  const airPuffTexture = useMemo(() => createAirPuffTexture(), [])

  const { garlandCurveGeo, garlandBulbs } = useMemo(() => {
    const span = isMobile ? 3.25 : 5.15
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-span, 3.05, -3.75),
      new THREE.Vector3(-span * 0.52, 2.38, -3.25),
      new THREE.Vector3(0, 2.18, -3.05),
      new THREE.Vector3(span * 0.52, 2.38, -3.25),
      new THREE.Vector3(span, 3.05, -3.75),
    ])
    const curveGeo = new THREE.TubeGeometry(archCurve, 44, 0.014, 6, false)
    const bulbPalette = ['#ffe49e', '#ff85d0', '#d8b4ff']
    const bulbs = Array.from({ length: 15 }, (_, idx) => {
      const t = idx / 14
      const pt = archCurve.getPoint(t)
      return {
        key: idx,
        position: [pt.x, pt.y - 0.045, pt.z],
        color: bulbPalette[idx % bulbPalette.length],
        phase: idx * 0.55,
      }
    })
    return { garlandCurveGeo: curveGeo, garlandBulbs: bulbs }
  }, [isMobile])

  const sparkGeo = useMemo(() => {
    const count = isMobile ? 105 : 210
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const speeds = new Float32Array(count)
    const palette = ['#ffd98e', '#ff8cd8', '#d2b4ff', '#fff4e2'].map((c) => new THREE.Color(c))

    for (let i = 0; i < count; i++) {
      const angle = seeded(i, 1) * Math.PI * 2
      const radius = 1.55 + Math.pow(seeded(i, 2), 0.72) * (isMobile ? 2.6 : 4.25)
      positions[i * 3] = Math.cos(angle) * radius
      positions[i * 3 + 1] = -2.0 + seeded(i, 3) * 5.8
      positions[i * 3 + 2] = Math.sin(angle) * radius - 0.45

      const col = palette[i % palette.length]
      colors[i * 3] = col.r
      colors[i * 3 + 1] = col.g
      colors[i * 3 + 2] = col.b

      sizes[i] = 0.24 + seeded(i, 4) * 0.42
      phases[i] = seeded(i, 5) * Math.PI * 2
      speeds[i] = 0.5 + seeded(i, 6) * 0.95
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
    return geo
  }, [isMobile])

  const confettiCount = isMobile ? 44 : 88
  const confettiGeo = useMemo(() => new THREE.PlaneGeometry(0.11, 0.055), [])
  const confettiData = useMemo(() => {
    const palette = ['#ff78cf', '#ffd269', '#c496ff', '#fff0fa', '#ff9ec7'].map((h) => new THREE.Color(h))
    const dummy = new THREE.Object3D()
    const items = []
    for (let i = 0; i < confettiCount; i++) {
      const angle = seeded(i, 21) * Math.PI * 2
      const radius = 2.0 + seeded(i, 22) * (isMobile ? 2.6 : 4.6)
      items.push({
        baseX: Math.cos(angle) * radius,
        baseZ: Math.sin(angle) * radius - 0.35,
        yOffset: seeded(i, 23) * 7.0,
        fallSpeed: 0.38 + seeded(i, 24) * 0.42,
        swayAmp: 0.16 + seeded(i, 25) * 0.26,
        phase: seeded(i, 26) * Math.PI * 2,
        rotSpeedX: 1.4 + seeded(i, 27) * 2.2,
        rotSpeedY: 1.2 + seeded(i, 28) * 1.9,
        color: palette[i % palette.length],
        scale: 0.78 + seeded(i, 29) * 0.6,
      })
    }
    return { items, dummy }
  }, [confettiCount, isMobile])

  // Initialize instance colors + particle pools + park pop pool matrices at scale 0
  useEffect(() => {
    if (!shardPoolRef.current) shardPoolRef.current = createShardPool(totalShards)
    if (!popSparkPoolRef.current) popSparkPoolRef.current = createPopSparkPool(totalPopSparks)

    const mesh = confettiMeshRef.current
    if (mesh) {
      for (let i = 0; i < confettiCount; i++) {
        mesh.setColorAt(i, confettiData.items[i].color)
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    const shardMesh = shardMeshRef.current
    if (shardMesh) {
      const dummy = shardPoolRef.current.dummy
      dummy.scale.setScalar(0)
      dummy.updateMatrix()
      for (let i = 0; i < totalShards; i++) {
        const bIdx = Math.floor(i / SHARDS_PER_BALLOON)
        shardMesh.setColorAt(i, new THREE.Color(BALLOON_SPECS[bIdx].color))
        shardMesh.setMatrixAt(i, dummy.matrix)
      }
      if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true
      shardMesh.instanceMatrix.needsUpdate = true
    }

    const popSparkMesh = popSparkMeshRef.current
    if (popSparkMesh) {
      const dummy = popSparkPoolRef.current.dummy
      dummy.scale.setScalar(0)
      dummy.updateMatrix()
      for (let i = 0; i < totalPopSparks; i++) {
        const bIdx = Math.floor(i / SPARKS_PER_BALLOON)
        const baseColor = new THREE.Color(BALLOON_SPECS[bIdx].color)
        const tinted = baseColor.lerp(popSparkPoolRef.current.items[i].color, 0.55)
        popSparkMesh.setColorAt(i, tinted)
        popSparkMesh.setMatrixAt(i, dummy.matrix)
      }
      if (popSparkMesh.instanceColor) popSparkMesh.instanceColor.needsUpdate = true
      popSparkMesh.instanceMatrix.needsUpdate = true
    }
  }, [confettiCount, confettiData, totalShards, totalPopSparks])

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined' && hoveredBalloonRef.current) {
        document.body.style.cursor = 'auto'
        hoveredBalloonRef.current = false
      }
      balloonGeo.dispose()
      ribbonGeo.dispose()
      shardGeo.dispose()
      popSparkGeo.dispose()
      airPuffTexture.dispose()
      garlandCurveGeo.dispose()
      sparkGeo.dispose()
      confettiGeo.dispose()
    }
  }, [balloonGeo, ribbonGeo, shardGeo, popSparkGeo, airPuffTexture, garlandCurveGeo, sparkGeo, confettiGeo])

  useEffect(() => {
    if ((!active || isCutMode) && typeof document !== 'undefined' && hoveredBalloonRef.current) {
      document.body.style.cursor = 'auto'
      hoveredBalloonRef.current = false
    }
  }, [active, isCutMode])

  useEffect(() => {
    if (wishMade && !prevWishRef.current) {
      wishWaveAgeRef.current = 0
    } else if (!wishMade) {
      wishWaveAgeRef.current = -1
    }
    prevWishRef.current = wishMade
  }, [wishMade])

  const spawnBalloonBurst = useCallback(
    (idx, origin, scale) => {
      if (!shardPoolRef.current || !popSparkPoolRef.current) return
      const shardStart = idx * SHARDS_PER_BALLOON
      for (let k = 0; k < SHARDS_PER_BALLOON; k++) {
        const item = shardPoolRef.current.items[shardStart + k]
        item.active = true
        item.age = 0
        const rOff = 0.14 * scale
        item.origin.set(
          origin.x + item.vel.x * 0.03 * rOff,
          origin.y + item.vel.y * 0.03 * rOff,
          origin.z + item.vel.z * 0.03 * rOff,
        )
      }

      const sparkStart = idx * SPARKS_PER_BALLOON
      for (let k = 0; k < SPARKS_PER_BALLOON; k++) {
        const item = popSparkPoolRef.current.items[sparkStart + k]
        item.active = true
        item.age = 0
        item.origin.copy(origin)
      }

      const puffMesh = puffMeshRefs.current[idx]
      const puffMat = puffMatRefs.current[idx]
      if (puffMesh && puffMat) {
        puffMesh.position.copy(origin)
        puffMesh.scale.setScalar(0.32 * scale)
        puffMesh.visible = true
        puffMat.opacity = 0.85
      }
    },
    [],
  )

  const handlePopBalloon = useCallback(
    (idx) => {
      if (!active || isCutMode) return
      const bState = balloonStatesRef.current[idx]
      const grp = balloonGroupRefs.current[idx]
      if (!bState || !grp || bState.status === 'rupturing' || bState.status === 'popped') return

      playBalloonPopSound()

      if (typeof document !== 'undefined' && hoveredBalloonRef.current) {
        document.body.style.cursor = 'auto'
        hoveredBalloonRef.current = false
      }

      bState.popOrigin.copy(grp.position)
      bState.popScale = BALLOON_SPECS[idx].scale * (isMobile ? BALLOON_MOBILE_SCALE : 1)
      bState.popAge = 0
      bState.respawnT = 0

      if (reducedMotion) {
        bState.status = 'popped'
        if (balloonBodyRefs.current[idx]) balloonBodyRefs.current[idx].visible = false
        spawnBalloonBurst(idx, bState.popOrigin, bState.popScale)
      } else {
        bState.status = 'rupturing'
      }
    },
    [active, isCutMode, isMobile, reducedMotion, spawnBalloonBurst],
  )

  useFrame((state, delta) => {
    if (!active) return
    const safeDelta = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const xMult = isMobile ? 0.56 : 1

    litSmoothRef.current = THREE.MathUtils.damp(litSmoothRef.current, litCount / 5, 3.8, safeDelta)
    wishSmoothRef.current = THREE.MathUtils.damp(wishSmoothRef.current, wishMade ? 1 : 0, 3.0, safeDelta)

    if (domeMatRef.current) {
      domeMatRef.current.uniforms.uTime.value = t
      domeMatRef.current.uniforms.uLitFraction.value = litSmoothRef.current
      domeMatRef.current.uniforms.uWishMix.value = wishSmoothRef.current
    }
    if (pedestalMatRef.current) {
      pedestalMatRef.current.uniforms.uTime.value = t
      pedestalMatRef.current.uniforms.uLitFraction.value = litSmoothRef.current
      pedestalMatRef.current.uniforms.uWishMix.value = wishSmoothRef.current
    }
    if (sparkMatRef.current) {
      sparkMatRef.current.uniforms.uTime.value = t
      sparkMatRef.current.uniforms.uLitBoost.value = Math.min(
        1,
        litSmoothRef.current * 0.65 + wishSmoothRef.current * 0.45,
      )
      sparkMatRef.current.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0
    }

    // Update each balloon (floating, rupture snap, detached falling ribbon, air puff, respawn)
    for (let i = 0; i < BALLOON_SPECS.length; i++) {
      const grp = balloonGroupRefs.current[i]
      const bodyMesh = balloonBodyRefs.current[i]
      const ribbonDrop = ribbonDropRefs.current[i]
      const knotMat = knotMatRefs.current[i]
      const ribbonMat = ribbonMatRefs.current[i]
      const puffMesh = puffMeshRefs.current[i]
      const puffMat = puffMatRefs.current[i]
      const spec = BALLOON_SPECS[i]
      const bState = balloonStatesRef.current[i]
      if (!grp || !bodyMesh || !ribbonDrop || !spec || !bState) continue

      const yLift = reducedMotion
        ? 0
        : Math.sin(t * 0.95 + spec.phase) * (0.14 + wishSmoothRef.current * 0.06)
      const sway = reducedMotion ? 0 : Math.cos(t * 0.72 + spec.phase) * 0.08
      const targetX = spec.pos[0] * xMult + sway
      const targetY = spec.pos[1] + yLift

      if (bState.status === 'alive') {
        grp.position.set(targetX, targetY, spec.pos[2])
        grp.rotation.z = reducedMotion ? 0 : Math.sin(t * 0.8 + spec.phase) * 0.075
        grp.rotation.y = reducedMotion ? 0 : Math.sin(t * 0.45 + spec.phase) * 0.2
        bodyMesh.visible = true
        bodyMesh.scale.set(1, 1, 1)
        ribbonDrop.visible = true
        ribbonDrop.position.set(0, 0, 0)
        ribbonDrop.rotation.set(0, 0, 0)
        if (knotMat) knotMat.opacity = 1
        if (ribbonMat) ribbonMat.opacity = 1
      } else if (bState.status === 'rupturing') {
        bState.popAge += safeDelta
        const rP = Math.min(1, bState.popAge / RUPTURE_DURATION)
        // Over-inflation bulge snap right at the millisecond before rupture
        const radialStretch = 1 + rP * 0.19
        const verticalSquash = 1 - rP * 0.08
        bodyMesh.visible = true
        bodyMesh.scale.set(radialStretch, verticalSquash, radialStretch)
        if (rP >= 1) {
          bState.status = 'popped'
          bState.popAge = 0
          bodyMesh.visible = false
          spawnBalloonBurst(i, bState.popOrigin, bState.popScale)
        }
      } else if (bState.status === 'popped') {
        bState.popAge += safeDelta
        // Air-pressure radial shockwave puff
        if (puffMesh && puffMat && bState.popAge < PUFF_DURATION) {
          const pp = bState.popAge / PUFF_DURATION
          const easeP = 1 - Math.pow(1 - pp, 3)
          puffMesh.visible = true
          puffMesh.quaternion.copy(state.camera.quaternion)
          puffMesh.scale.setScalar((0.36 + easeP * 1.65) * bState.popScale)
          puffMat.opacity = (1 - pp) * 0.82
        } else if (puffMesh) {
          puffMesh.visible = false
        }

        // Detached ribbon & knot tumbling downward under gravity then fading out cleanly
        const dropAge = bState.popAge
        if (dropAge < 1.25) {
          ribbonDrop.visible = true
          ribbonDrop.position.set(
            Math.sin(dropAge * 4.5 + spec.phase) * 0.08,
            -2.6 * dropAge * dropAge,
            0,
          )
          ribbonDrop.rotation.z = dropAge * 1.1 * (i % 2 === 0 ? 1 : -1)
          const fade = THREE.MathUtils.clamp(1 - Math.max(0, dropAge - 0.55) / 0.7, 0, 1)
          if (knotMat) knotMat.opacity = fade
          if (ribbonMat) ribbonMat.opacity = fade
        } else {
          ribbonDrop.visible = false
        }

        // After celebratory cooldown, let a fresh balloon float gently back up from below
        if (bState.popAge >= RESPAWN_DELAY) {
          bState.status = 'respawning'
          bState.respawnT = 0
          bodyMesh.visible = true
          bodyMesh.scale.set(1, 1, 1)
          ribbonDrop.visible = true
          ribbonDrop.position.set(0, 0, 0)
          ribbonDrop.rotation.set(0, 0, 0)
          if (knotMat) knotMat.opacity = 1
          if (ribbonMat) ribbonMat.opacity = 1
        }
      } else if (bState.status === 'respawning') {
        bState.respawnT += safeDelta / RESPAWN_RISE_DURATION
        const u = Math.min(1, bState.respawnT)
        const ease = 1 - Math.pow(1 - u, 3)
        grp.position.set(targetX, THREE.MathUtils.lerp(-4.8, targetY, ease), spec.pos[2])
        bodyMesh.visible = true
        bodyMesh.scale.setScalar(0.55 + 0.45 * ease)
        ribbonDrop.visible = true
        if (u >= 1) {
          bState.status = 'alive'
        }
      }
    }

    // Update flying curled latex shards from all active pops
    const shardMesh = shardMeshRef.current
    if (shardMesh && shardPoolRef.current) {
      const { items, dummy } = shardPoolRef.current
      let anyShardDirty = false
      for (let i = 0; i < items.length; i++) {
        const it = items[i]
        if (!it.active) continue
        anyShardDirty = true
        it.age += safeDelta
        const p = it.age / SHARD_LIFETIME
        if (p >= 1) {
          it.active = false
          dummy.scale.setScalar(0)
          dummy.updateMatrix()
          shardMesh.setMatrixAt(i, dummy.matrix)
          continue
        }
        // Exponential air drag deceleration + realistic gravity curl
        const dragDist = (1 - Math.exp(-3.4 * it.age)) / 3.4
        const px = it.origin.x + it.vel.x * dragDist
        const py = it.origin.y + it.vel.y * dragDist - 1.95 * it.age * it.age
        const pz = it.origin.z + it.vel.z * dragDist

        dummy.position.set(px, py, pz)
        dummy.rotation.set(
          it.rot.x + it.spin.x * it.age,
          it.rot.y + it.spin.y * it.age,
          it.rot.z + it.spin.z * it.age,
        )
        const s = it.scale * (1 - Math.pow(p, 2.2))
        dummy.scale.setScalar(s)
        dummy.updateMatrix()
        shardMesh.setMatrixAt(i, dummy.matrix)
      }
      if (anyShardDirty) shardMesh.instanceMatrix.needsUpdate = true
    }

    // Update sparkling pop confetti/glitter burst particles
    const popSparkMesh = popSparkMeshRef.current
    if (popSparkMesh && popSparkPoolRef.current) {
      const { items, dummy } = popSparkPoolRef.current
      let anySparkDirty = false
      for (let i = 0; i < items.length; i++) {
        const it = items[i]
        if (!it.active) continue
        anySparkDirty = true
        it.age += safeDelta
        const p = it.age / SPARK_LIFETIME
        if (p >= 1) {
          it.active = false
          dummy.scale.setScalar(0)
          dummy.updateMatrix()
          popSparkMesh.setMatrixAt(i, dummy.matrix)
          continue
        }
        const dragDist = (1 - Math.exp(-4.2 * it.age)) / 4.2
        dummy.position.set(
          it.origin.x + it.vel.x * dragDist,
          it.origin.y + it.vel.y * dragDist - 1.35 * it.age * it.age,
          it.origin.z + it.vel.z * dragDist,
        )
        dummy.rotation.set(it.age * it.spin, it.age * it.spin * 0.8, 0)
        dummy.scale.setScalar(it.scale * (1 - Math.pow(p, 1.8)))
        dummy.updateMatrix()
        popSparkMesh.setMatrixAt(i, dummy.matrix)
      }
      if (anySparkDirty) popSparkMesh.instanceMatrix.needsUpdate = true
    }

    // Fairy bulb subtle warm twinkle
    for (let i = 0; i < bulbMatRefs.current.length; i++) {
      const mat = bulbMatRefs.current[i]
      const bulb = garlandBulbs[i]
      if (!mat || !bulb) continue
      const pulse = reducedMotion ? 0.8 : 0.65 + 0.35 * Math.sin(t * 2.1 + bulb.phase)
      mat.emissiveIntensity = (0.95 + litSmoothRef.current * 0.45 + wishSmoothRef.current * 0.55) * pulse
    }

    // Drifting shimmering confetti instances
    const mesh = confettiMeshRef.current
    if (mesh) {
      const { items, dummy } = confettiData
      const speedMult = reducedMotion ? 0 : 1 + wishSmoothRef.current * 0.65
      for (let i = 0; i < items.length; i++) {
        const it = items[i]
        const fall = (it.yOffset + t * it.fallSpeed * speedMult) % 7.0
        const py = 4.2 - fall
        const px = it.baseX + (reducedMotion ? 0 : Math.sin(t * 1.1 + it.phase) * it.swayAmp)
        const pz = it.baseZ + (reducedMotion ? 0 : Math.cos(t * 0.9 + it.phase) * it.swayAmp * 0.7)

        dummy.position.set(px, py, pz)
        dummy.rotation.set(
          reducedMotion ? 0.4 : t * it.rotSpeedX + it.phase,
          reducedMotion ? it.phase : t * it.rotSpeedY,
          it.phase * 0.5,
        )
        dummy.scale.setScalar(it.scale)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }

    // Wish-triggered expanding golden shockwave ring
    if (wishWaveRef.current && wishWaveMatRef.current) {
      if (wishWaveAgeRef.current >= 0) {
        wishWaveAgeRef.current += safeDelta
        const p = Math.min(1, wishWaveAgeRef.current / 1.45)
        const ease = 1 - Math.pow(1 - p, 3)
        wishWaveRef.current.visible = p < 1
        wishWaveRef.current.scale.setScalar(1.3 + ease * 7.8)
        wishWaveMatRef.current.uniforms.uOpacity.value = (1 - p) * 0.78
        if (p >= 1) wishWaveAgeRef.current = -1
      } else {
        wishWaveRef.current.visible = false
        wishWaveMatRef.current.uniforms.uOpacity.value = 0
      }
    }
  })

  if (!active) return null

  const pedestalY = cakeLayout.position[1] - 1.44 * cakeLayout.scale

  return (
    <group>
      {/* 360-degree celebratory aurora sky dome so orbiting shows glowing sky everywhere */}
      <mesh raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[30, 36, 24]} />
        <shaderMaterial
          ref={domeMatRef}
          uniforms={domeUniforms}
          vertexShader={DOME_VERTEX}
          fragmentShader={DOME_FRAGMENT}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Radiant floor halo & starlight rings directly below the cake pedestal */}
      <mesh
        position={[cakeLayout.position[0], pedestalY, cakeLayout.position[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={cakeLayout.scale * 5.1}
        raycast={() => null}
      >
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          ref={pedestalMatRef}
          uniforms={pedestalUniforms}
          vertexShader={`
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={PEDESTAL_HALO_FRAGMENT}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Curved fairy-light string arc behind the cake */}
      <group raycast={() => null}>
        <mesh geometry={garlandCurveGeo} raycast={() => null}>
          <meshStandardMaterial color="#3c265a" roughness={0.65} metalness={0.35} />
        </mesh>
        {garlandBulbs.map((bulb, idx) => (
          <mesh key={bulb.key} position={bulb.position} raycast={() => null}>
            <sphereGeometry args={[0.044, 12, 10]} />
            <meshStandardMaterial
              ref={(el) => {
                bulbMatRefs.current[idx] = el
              }}
              color={bulb.color}
              emissive={bulb.color}
              emissiveIntensity={1.1}
              roughness={0.25}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Symmetrical floating metallic/pearlescent balloons (tappable outside Cut Mode) */}
      {BALLOON_SPECS.map((spec, idx) => (
        <group
          key={spec.pos.join(',')}
          ref={(el) => {
            balloonGroupRefs.current[idx] = el
          }}
          position={[spec.pos[0] * (isMobile ? 0.56 : 1), spec.pos[1], spec.pos[2]]}
          scale={spec.scale * (isMobile ? BALLOON_MOBILE_SCALE : 1)}
        >
          <mesh
            ref={(el) => {
              balloonBodyRefs.current[idx] = el
            }}
            geometry={balloonGeo}
            raycast={isCutMode ? () => null : undefined}
            onClick={(event) => {
              if (event.delta > 8 || isCutMode) return
              event.stopPropagation()
              handlePopBalloon(idx)
            }}
            onPointerOver={(event) => {
              if (isCutMode) return
              event.stopPropagation()
              if (typeof document !== 'undefined') {
                document.body.style.cursor = 'pointer'
                hoveredBalloonRef.current = true
              }
            }}
            onPointerOut={() => {
              if (typeof document !== 'undefined' && hoveredBalloonRef.current) {
                document.body.style.cursor = 'auto'
                hoveredBalloonRef.current = false
              }
            }}
          >
            <meshPhysicalMaterial
              color={spec.color}
              roughness={0.26}
              metalness={0.08}
              clearcoat={0.62}
              clearcoatRoughness={0.24}
              emissive={spec.color}
              emissiveIntensity={0.16}
            />
          </mesh>

          <group
            ref={(el) => {
              ribbonDropRefs.current[idx] = el
            }}
          >
            <mesh position={[0, -0.4, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
              <torusGeometry args={[0.025, 0.01, 8, 14]} />
              <meshStandardMaterial
                ref={(el) => {
                  knotMatRefs.current[idx] = el
                }}
                color="#f5dfba"
                metalness={0.65}
                roughness={0.28}
                transparent
              />
            </mesh>
            <mesh geometry={ribbonGeo} raycast={() => null}>
              <meshStandardMaterial
                ref={(el) => {
                  ribbonMatRefs.current[idx] = el
                }}
                color="#e8d0f8"
                metalness={0.4}
                roughness={0.35}
                transparent
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Pooled air-pressure shockwave puffs */}
      {BALLOON_SPECS.map((spec, idx) => (
        <mesh
          key={`puff-${spec.pos.join(',')}`}
          ref={(el) => {
            puffMeshRefs.current[idx] = el
          }}
          visible={false}
          raycast={() => null}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={(el) => {
              puffMatRefs.current[idx] = el
            }}
            map={airPuffTexture}
            color={spec.color}
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      {/* Curled torn latex shards from popped balloons */}
      <instancedMesh
        ref={shardMeshRef}
        args={[shardGeo, undefined, totalShards]}
        raycast={() => null}
        frustumCulled={false}
      >
        <meshStandardMaterial
          roughness={0.28}
          metalness={0.08}
          side={THREE.DoubleSide}
          emissive="#240b2c"
          emissiveIntensity={0.18}
        />
      </instancedMesh>

      {/* Fine glitter & confetti released when a balloon pops */}
      <instancedMesh
        ref={popSparkMeshRef}
        args={[popSparkGeo, undefined, totalPopSparks]}
        raycast={() => null}
        frustumCulled={false}
      >
        <meshBasicMaterial toneMapped={false} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Fluttering metallic celebration confetti petals */}
      <instancedMesh
        ref={confettiMeshRef}
        args={[confettiGeo, undefined, confettiCount]}
        raycast={() => null}
        frustumCulled={false}
      >
        <meshStandardMaterial
          roughness={0.25}
          metalness={0.65}
          side={THREE.DoubleSide}
          emissive="#4a1e52"
          emissiveIntensity={0.24}
        />
      </instancedMesh>

      {/* Ascending champagne & starlight fairy sparks */}
      <points geometry={sparkGeo} raycast={() => null} frustumCulled={false}>
        <shaderMaterial
          ref={sparkMatRef}
          uniforms={sparkUniforms}
          vertexShader={FAIRY_SPARK_VERTEX}
          fragmentShader={FAIRY_SPARK_FRAGMENT}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Wish-triggered celebration light pulse ring */}
      <mesh
        ref={wishWaveRef}
        position={[cakeLayout.position[0], cakeLayout.position[1] + 0.65 * cakeLayout.scale, cakeLayout.position[2]]}
        rotation={[Math.PI / 2, 0, 0]}
        visible={false}
        raycast={() => null}
      >
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          ref={wishWaveMatRef}
          uniforms={wishRingUniforms}
          vertexShader={`
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={WISH_RING_FRAGMENT}
          transparent
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Extruded 3D "HAPPY BIRTHDAY PORI" with hearts, mini balloons & orbiting magic dust */}
      <WishBirthdayText3D
        visible={wishMade}
        cakePosition={cakeLayout.position}
        cakeScale={cakeLayout.scale}
        isMobile={isMobile}
        reducedMotion={reducedMotion}
      />
    </group>
  )
}
