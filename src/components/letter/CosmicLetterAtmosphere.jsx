import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import {
  createSoftStarSpriteTexture,
  createStarSpikeSpriteTexture,
} from './letterTextures.js'

function smootherstep01(t) {
  const u = THREE.MathUtils.clamp(t, 0, 1)
  return u * u * u * (u * (u * 6 - 15) + 10)
}

function sampleParametricHeart(t, scale = 1) {
  const s = Math.sin(t)
  const c = Math.cos(t)
  const x = 16 * s * s * s
  const y = 13 * c - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
  return [x * scale, y * scale]
}

/**
 * Cardiac double-beat waveform (lub-dub -> rest) returning [0..1] intensity.
 */
function sampleHeartbeat(timeSec) {
  const cycle = (timeSec % 2.15) / 2.15
  const b1 = Math.exp(-Math.pow((cycle - 0.14) / 0.055, 2))
  const b2 = Math.exp(-Math.pow((cycle - 0.3) / 0.048, 2)) * 0.72
  return THREE.MathUtils.clamp(b1 + b2, 0, 1)
}

const NEBULA_DOME_VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const NEBULA_DOME_FRAGMENT = `
  uniform float uTime;
  uniform float uPulse;
  uniform float uFinaleGlow;
  varying vec3 vDir;

  float hash3(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i);
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float fbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      sum += amp * noise3(p);
      p = p * 2.08 + vec3(1.7, -2.3, 0.9);
      amp *= 0.48;
    }
    return sum;
  }

  void main() {
    vec3 d = normalize(vDir);
    float band = exp(-pow((d.y * 2.1 + d.x * 0.58), 2.0));
    float nBase = fbm(d * 2.5 + vec3(uTime * 0.006, 0.0, 0.0));
    float nRift = fbm(d * 5.2 - vec3(0.0, uTime * 0.009, uTime * 0.004));
    float cloud = smoothstep(0.32, 0.86, nBase * 0.65 + nRift * 0.35);
    float dustLane = smoothstep(0.45, 0.72, nRift);

    vec3 obsidian = vec3(0.009, 0.008, 0.018);
    vec3 midnightIndigo = vec3(0.036, 0.029, 0.072);
    vec3 velvetPlum = vec3(0.095, 0.035, 0.095);
    vec3 softRose = vec3(0.18, 0.048, 0.115);

    vec3 col = mix(obsidian, midnightIndigo, cloud * (0.45 + 0.55 * band));
    col = mix(col, velvetPlum, smoothstep(0.45, 0.92, cloud) * band * 0.68);
    col += softRose * smoothstep(0.62, 0.95, nRift) * band * (0.28 + uPulse * 0.18 + uFinaleGlow * 0.52);
    // Subtle dark astrophotography dust rifts for spatial contrast
    col *= 1.0 - dustLane * band * 0.36;

    gl_FragColor = vec4(col, 0.985);
  }
`

const STAR_FIELD_VERTEX = `
  attribute float aSize;
  attribute float aPhase;
  attribute float aLayer;
  attribute vec3 aColor;
  attribute vec3 aHeartPos;
  attribute float aHeartParam;
  attribute float aGatherWeight;

  uniform float uTime;
  uniform float uStarRadius;
  uniform float uStarWave;
  uniform float uWarpStreak;
  uniform float uHeartGather;
  uniform float uIncinerate;
  uniform float uOutlineWaveHead;
  uniform float uOutlineWaveAlpha;
  uniform vec2 uPointer;
  uniform vec3 uFocalPos;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vStreak;

  void main() {
    vec3 p = position;
    // Depth-layered pointer parallax: distant (0), midground (1), foreground dust (2)
    float parallaxScale = aLayer > 1.5 ? 0.58 : (aLayer > 0.5 ? 0.24 : 0.07);
    p.x += uPointer.x * parallaxScale;
    p.y += uPointer.y * parallaxScale * 0.78;

    // Gentle drift for near-camera bokeh dust
    if (aLayer > 1.5) {
      p.x += sin(uTime * 0.24 + aPhase) * 0.22;
      p.y += cos(uTime * 0.19 + aPhase * 1.3) * 0.16;
    }

    // Phase D camera journey forward-rush stretch
    float rushZ = mod(p.z + uWarpStreak * 7.5 + 24.0, 32.0) - 24.0;
    p.z = mix(p.z, rushZ, smoothstep(0.0, 0.18, uWarpStreak));

    // Finale dimensional heart starlight assembly with helical motion
    float gather = smoothstep(0.0, 1.0, uHeartGather) * aGatherWeight;
    vec3 tgt = aHeartPos;
    float spin = gather * (1.0 - gather) * 3.1;
    float cs = cos(spin);
    float sn = sin(spin);
    vec2 spunXZ = vec2(p.x * cs - p.z * sn, p.x * sn + p.z * cs);
    vec3 spiralOrigin = vec3(spunXZ.x, p.y + sin(gather * 3.14159265) * 0.48, spunXZ.y);
    p = mix(spiralOrigin, tgt, gather);

    // Incinerate finale starlight heart into soaring golden-rose ember vortex
    float inc = clamp(uIncinerate, 0.0, 1.0);
    float emberBoost = 0.0;
    if (inc > 0.001) {
      float starBurnDelay = clamp((aHeartPos.y + 1.1) * 0.24, 0.0, 0.48);
      float localBurn = smoothstep(starBurnDelay, 1.0, inc) * aGatherWeight;
      float swirlAng = localBurn * 4.2 + aPhase * 2.0;
      float burstR = localBurn * (1.4 + sin(aPhase * 5.0) * 0.65);
      p.x += cos(swirlAng) * burstR;
      p.y += pow(localBurn, 1.15) * (3.2 + sin(aPhase * 3.0) * 0.9);
      p.z += sin(swirlAng) * burstR * 0.75 + localBurn * 1.1;
      emberBoost = localBurn;
    }

    // Heartbeat star light ripples illuminating surrounding midground stars
    float distFocal = length(p - uFocalPos);
    float nearLit = exp(-distFocal * distFocal * 0.26) * uStarWave * 0.55;
    float waveHit = exp(-pow((distFocal - uStarRadius) * 0.72, 2.0)) * uStarWave;

    // Traveling luminous outline wave along finale starlight heart
    float dWave = abs(fract(aHeartParam - uOutlineWaveHead + 0.5) - 0.5);
    float contourPulse = exp(-pow(dWave * 9.5, 2.0)) * uOutlineWaveAlpha * gather;

    float twinkle = 0.62 + 0.38 * sin(uTime * (aLayer > 1.5 ? 1.1 : 1.75) + aPhase);
    vec3 warmHighlight = vec3(1.0, 0.76, 0.91);
    vec3 silverPeak = vec3(1.0, 0.95, 0.99);
    vec3 moltenEmber = vec3(1.0, 0.62, 0.26);

    vColor = mix(aColor, warmHighlight, clamp(waveHit * 0.8 + nearLit * 0.65 + gather * 0.45, 0.0, 1.0));
    vColor = mix(vColor, silverPeak, clamp(contourPulse * 0.88, 0.0, 1.0));
    vColor = mix(vColor, moltenEmber, clamp(emberBoost * 0.92 + inc * 0.35, 0.0, 1.0));

    float baseAlpha = aLayer > 1.5 ? 0.34 : (aLayer > 0.5 ? 0.84 : 0.72);
    float incFade = 1.0 - smoothstep(0.75, 1.0, inc) * aGatherWeight;
    vAlpha = clamp((twinkle * baseAlpha + waveHit * 0.95 + nearLit + contourPulse * 0.95 + emberBoost * 0.9) * incFade, 0.02, 1.0);
    vStreak = max(uWarpStreak * (aLayer > 0.5 ? 1.0 : 0.5), emberBoost * 0.85);

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float distScale = 128.0 / max(1.6, -mvPos.z);
    float ptSize = (aSize + waveHit * 1.4 + contourPulse * 1.65 + nearLit * 0.9 + emberBoost * 1.5) * distScale;
    gl_PointSize = clamp(ptSize, 1.2, aLayer > 1.5 ? 26.0 : 20.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

const STAR_FIELD_FRAGMENT = `
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vStreak;

  void main() {
    vec2 uv = gl_PointCoord;
    // Slight vertical/radial elongation cue during Phase D warp rush
    uv.y = (uv.y - 0.5) / (1.0 + vStreak * 0.75) + 0.5;
    vec4 t = texture2D(uTex, uv);
    gl_FragColor = vec4(vColor, t.a * vAlpha);
  }
`

const CORONA_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const CORONA_FRAGMENT = `
  uniform float uPulse;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 c = (vUv - 0.5) * 2.0;
    float r = length(c);
    float core = exp(-r * r * (9.5 - uPulse * 2.5));
    float halo = exp(-r * (2.6 - uPulse * 0.5)) * 0.58;
    float ring = exp(-pow((r - (0.38 + uPulse * 0.32)) * 9.0, 2.0)) * (0.28 + uPulse * 0.35);
    float edgeFade = 1.0 - smoothstep(0.78, 1.0, r);
    float a = (core + halo + ring) * edgeFade * uOpacity;
    gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.96, 0.99), core * 0.75), a);
  }
`

const WAVE_RING_FRAGMENT = `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float outerFade = 1.0 - smoothstep(0.86, 1.0, r);
    float ringPrimary = exp(-pow((r - 0.8) * 32.0, 2.0)) * 0.72;
    float a = ringPrimary * outerFade * uOpacity;
    gl_FragColor = vec4(uColor, a);
  }
`

const TRAIL_VERTEX = `
  attribute float aProgress;
  varying float vProgress;
  void main() {
    vProgress = aProgress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const TRAIL_FRAGMENT = `
  uniform float uDraw;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying float vProgress;

  void main() {
    // Symmetric draw: both left & right lobes sweep from top cleft (0/1) to bottom tip (0.5) simultaneously
    float symP = 1.0 - abs(vProgress * 2.0 - 1.0);
    float head = uDraw;
    float vis = 1.0 - smoothstep(head - 0.05, head + 0.02, symP);
    float tipGlow = exp(-pow((symP - head) * 16.0, 2.0)) * step(symP, head + 0.04);
    vec3 col = mix(uColor, vec3(1.0, 0.94, 0.99), tipGlow * 0.88);
    gl_FragColor = vec4(col, (vis * 0.78 + tipGlow * 0.92) * uOpacity);
  }
`

const FLY_NODE_VERTEX = `
  attribute vec3 aTarget;
  uniform float uFlyT;
  varying float vFade;
  void main() {
    float t = clamp(uFlyT, 0.0, 1.0);
    vec3 p = mix(position, aTarget, t);
    p.y += sin(t * 3.14159265) * 0.36;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vFade = sin(t * 3.14159265);
    gl_PointSize = clamp(24.0 / max(1.5, -mvPos.z), 2.0, 20.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

const FLY_NODE_FRAGMENT = `
  uniform sampler2D uTex;
  uniform vec3 uColor;
  varying float vFade;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(uColor, t.a * vFade * 0.95);
  }
`

const FINALE_OUTLINE_FRAGMENT = `
  uniform float uHead;
  uniform float uAlpha;
  uniform float uIgnite;
  uniform vec3 uColor;
  varying float vProgress;
  void main() {
    float d = abs(fract(vProgress - uHead + 0.5) - 0.5);
    float pulse = exp(-pow(d * 8.5, 2.0));
    float base = 0.22;
    vec3 col = mix(uColor, vec3(1.0, 0.95, 0.99), pulse * 0.9);
    col = mix(col, vec3(1.0, 0.68, 0.3), clamp(uIgnite, 0.0, 1.0));
    gl_FragColor = vec4(col, (base + pulse * 0.95 + uIgnite * 0.55) * uAlpha);
  }
`

const BURN_HEART_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vViewPos;
  void main() {
    vLocal = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`

const BURN_HEART_FRAGMENT = `
  uniform float uBurn;
  uniform float uOpacity;
  uniform float uEmissive;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying vec3 vViewPos;

  float hash3(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i);
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    return noise3(p) * 0.56 + noise3(p * 2.15 + 3.1) * 0.3 + noise3(p * 4.4 - 1.7) * 0.14;
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    vec3 lKey = normalize(vec3(-0.55, 0.68, 0.72));
    vec3 lRim = normalize(vec3(0.35, 0.45, -0.82));

    float diff = max(dot(n, lKey), 0.0);
    float spec = pow(max(dot(n, normalize(lKey + v)), 0.0), 42.0);
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.6);
    float rim = max(dot(n, lRim), 0.0) * fresnel;

    vec3 baseCol = vec3(0.96, 0.34, 0.66) * (0.42 + diff * 0.58)
                 + vec3(0.84, 0.16, 0.48) * uEmissive
                 + vec3(1.0, 0.88, 0.96) * (spec * 0.75 + rim * 0.9);

    if (uBurn <= 0.001) {
      gl_FragColor = vec4(baseCol, uOpacity);
      return;
    }

    // Bottom-to-top organic fiery incineration dissolve threshold
    float heightMask = (vLocal.y + 1.08) / 2.08;
    float fireNoise = fbm(vLocal * 2.8);
    float field = heightMask * 0.58 + fireNoise * 0.42;
    float burnCutoff = uBurn * 1.24 - 0.08;

    if (field < burnCutoff) discard;

    float edgeDist = field - burnCutoff;
    float charMask = 1.0 - smoothstep(0.0, 0.18, edgeDist);
    float hotMask = 1.0 - smoothstep(0.0, 0.075, edgeDist);
    vec3 charColor = mix(baseCol, vec3(0.18, 0.03, 0.08), charMask * 0.68);
    vec3 emberGlow = mix(vec3(1.0, 0.36, 0.12), vec3(1.0, 0.94, 0.72), hotMask);
    vec3 finalCol = mix(charColor, emberGlow, smoothstep(0.16, 0.0, edgeDist));

    gl_FragColor = vec4(finalCol, uOpacity * (0.72 + hotMask * 0.28));
  }
`

const EMBER_VORTEX_VERTEX = `
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aRadius;
  uniform float uProgress;
  varying float vAlpha;
  varying vec3 vCol;
  void main() {
    float p = clamp((uProgress - aPhase * 0.35) / 0.65, 0.0, 1.0);
    float ang = aPhase * 12.566 + p * aSpeed * 4.5;
    float spread = aRadius * (0.35 + p * 2.6);
    vec3 pos = vec3(
      position.x + cos(ang) * spread,
      position.y + pow(p, 1.1) * (2.6 + aSpeed * 1.4),
      position.z + sin(ang) * spread * 0.8 + p * 0.9
    );
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vAlpha = sin(p * 3.14159265) * 0.95;
    vCol = mix(vec3(1.0, 0.44, 0.16), vec3(1.0, 0.9, 0.66), 1.0 - p * 0.65);
    gl_PointSize = clamp((22.0 * (1.0 - p * 0.45)) / max(1.2, -mvPos.z), 1.5, 24.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

const EMBER_VORTEX_FRAGMENT = `
  uniform sampler2D uTex;
  varying float vAlpha;
  varying vec3 vCol;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(vCol, t.a * vAlpha);
  }
`

/**
 * Renders the letter-page cosmos: volumetric obsidian-violet nebula dome,
 * 3-layer parallax starfield + foreground bokeh dust, cardiac heartbeat star
 * with volumetric corona & optical rays, progressive heart constellation with
 * animated light trails, camera fly-through warp streaks, and Finale particle
 * assembly into a dimensional 3D heart of starlight.
 */
export default function CosmicLetterAtmosphere({
  subStage,
  animStateRef,
  isMobile,
  reducedMotion,
  introHovered,
  onIntroHoveredChange,
  onTriggerIntroConstellation,
}) {
  const starSprite = useMemo(() => createSoftStarSpriteTexture(), [])
  const spikeSprite = useMemo(() => createStarSpikeSpriteTexture(), [])

  const skyMatRef = useRef(null)
  const starMatRef = useRef(null)
  const coronaMatRef = useRef(null)
  const focalCoreRef = useRef(null)
  const focalCoreMatRef = useRef(null)
  const spikeAref = useRef(null)
  const spikeBref = useRef(null)
  const spikeBMatRef = useRef(null)
  const introStarGroupRef = useRef(null)
  const pulseWaveMeshRef = useRef(null)
  const pulseWaveMatRef = useRef(null)

  const constellationGroupRef = useRef(null)
  const trailMatRef = useRef(null)
  const nodeMatRef = useRef(null)
  const flyMatRef = useRef(null)

  const finalePrismRef = useRef(null)
  const finalePrismMatRef = useRef(null)
  const finaleWaveMeshRef = useRef(null)
  const finaleWaveMatRef = useRef(null)
  const emberVortexRef = useRef(null)
  const emberVortexMatRef = useRef(null)

  const skyUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uFinaleGlow: { value: 0 },
    }),
    [],
  )

  // Multi-layer starfield + foreground dust + Finale dimensional heart target positions
  const starFieldGeo = useMemo(() => {
    const bgCount = isMobile ? 620 : 1280
    const midCount = isMobile ? 280 : 540
    const dustCount = isMobile ? 28 : 56
    const total = bgCount + midCount + dustCount

    const pos = new Float32Array(total * 3)
    const hPos = new Float32Array(total * 3)
    const hParam = new Float32Array(total)
    const cols = new Float32Array(total * 3)
    const sizes = new Float32Array(total)
    const phases = new Float32Array(total)
    const layers = new Float32Array(total)
    const gatherWeight = new Float32Array(total)

    const bgPalette = [
      new THREE.Color('#eef2ff'),
      new THREE.Color('#d2d8ef'),
      new THREE.Color('#c2aff4'),
      new THREE.Color('#f7b8db'),
    ]

    for (let i = 0; i < total; i++) {
      const f1 = ((Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1 + 1) % 1
      const f2 = ((Math.sin(i * 78.233 + 4.7) * 43758.5453) % 1 + 1) % 1
      const f3 = ((Math.sin(i * 39.425 + 9.1) * 43758.5453) % 1 + 1) % 1
      const f4 = ((Math.sin(i * 91.713 + 3.2) * 43758.5453) % 1 + 1) % 1

      let layer = 0
      if (i < bgCount) {
        layer = 0
        pos[i * 3] = (f1 - 0.5) * 38
        pos[i * 3 + 1] = (f2 - 0.5) * 24
        pos[i * 3 + 2] = -27 + f3 * 15
        sizes[i] = 0.28 + f4 * 0.46
      } else if (i < bgCount + midCount) {
        layer = 1
        pos[i * 3] = (f1 - 0.5) * 21
        pos[i * 3 + 1] = (f2 - 0.5) * 14
        pos[i * 3 + 2] = -12 + f3 * 10
        sizes[i] = 0.42 + f4 * 0.62
      } else {
        layer = 2
        pos[i * 3] = (f1 - 0.5) * 10.5
        pos[i * 3 + 1] = (f2 - 0.5) * 6.8
        pos[i * 3 + 2] = 0.85 + f3 * 3.6
        sizes[i] = 0.85 + f4 * 0.95
      }

      // Parametric dimensional starlight heart target (contour shell + volume lattice matched to 3D crystal core)
      const isContour = i % 3 !== 0
      const rawT = f1 * Math.PI * 2
      const ht = rawT + Math.sin(rawT) * 0.22
      const [hx, hy] = sampleParametricHeart(ht, 0.098)
      const shellFill = isContour ? 0.94 + f2 * 0.14 : 0.32 + f2 * 0.62
      const depthCurve = (1 - Math.abs(shellFill - 0.3) * 0.55) * (f3 - 0.5) * 0.95
      hPos[i * 3] = hx * shellFill
      hPos[i * 3 + 1] = hy * shellFill + 0.36
      hPos[i * 3 + 2] = 0.24 + depthCurve

      hParam[i] = (ht / (Math.PI * 2) + 1) % 1
      layers[i] = layer
      phases[i] = f2 * Math.PI * 2
      gatherWeight[i] = layer === 1 || (layer === 0 && i % 3 === 0) ? 1.0 : 0.0

      const c = bgPalette[i % bgPalette.length]
      cols[i * 3] = c.r
      cols[i * 3 + 1] = c.g
      cols[i * 3 + 2] = c.b
    }

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aHeartPos', new THREE.BufferAttribute(hPos, 3))
    g.setAttribute('aHeartParam', new THREE.BufferAttribute(hParam, 1))
    g.setAttribute('aColor', new THREE.BufferAttribute(cols, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    g.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1))
    g.setAttribute('aGatherWeight', new THREE.BufferAttribute(gatherWeight, 1))
    return g
  }, [isMobile])

  // Constellation: 28 luminous 3D anchor stars + smooth spline trail connecting them
  const { nodeGeo, trailGeo, flyGeo } = useMemo(() => {
    const nodeCount = 28
    const nodePos = new Float32Array(nodeCount * 3)
    const anchors = []
    for (let i = 0; i < nodeCount; i++) {
      const t = (i / nodeCount) * Math.PI * 2
      const [hx, hy] = sampleParametricHeart(t, 0.118)
      const z = -3.1 + Math.sin(t * 2) * 0.34
      const pt = new THREE.Vector3(hx, hy + 0.22, z)
      anchors.push(pt)
      nodePos[i * 3] = pt.x
      nodePos[i * 3 + 1] = pt.y
      nodePos[i * 3 + 2] = pt.z
    }
    const nGeo = new THREE.BufferGeometry()
    nGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3))

    const curve = new THREE.CatmullRomCurve3(anchors, true, 'centripetal', 0.5)
    const sampled = curve.getPoints(168)
    const tPos = new Float32Array(sampled.length * 3)
    const tProg = new Float32Array(sampled.length)
    for (let i = 0; i < sampled.length; i++) {
      tPos[i * 3] = sampled[i].x
      tPos[i * 3 + 1] = sampled[i].y
      tPos[i * 3 + 2] = sampled[i].z
      tProg[i] = i / (sampled.length - 1)
    }
    const tGeo = new THREE.BufferGeometry()
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3))
    tGeo.setAttribute('aProgress', new THREE.BufferAttribute(tProg, 1))

    // Flying particle streams traveling from focal star out to constellation nodes
    const flyCount = nodeCount * 3
    const fBase = new Float32Array(flyCount * 3)
    const fTarget = new Float32Array(flyCount * 3)
    for (let i = 0; i < flyCount; i++) {
      const anchor = anchors[i % anchors.length]
      fBase[i * 3] = ((i % 5) - 2) * 0.05
      fBase[i * 3 + 1] = 0.18 + ((i % 3) - 1) * 0.05
      fBase[i * 3 + 2] = -3.35
      fTarget[i * 3] = anchor.x
      fTarget[i * 3 + 1] = anchor.y
      fTarget[i * 3 + 2] = anchor.z
    }
    const fGeo = new THREE.BufferGeometry()
    fGeo.setAttribute('position', new THREE.BufferAttribute(fBase, 3))
    fGeo.setAttribute('aTarget', new THREE.BufferAttribute(fTarget, 3))

    return { nodeGeo: nGeo, trailGeo: tGeo, flyGeo: fGeo }
  }, [])

  // Clean beveled crystalline heart core + outline wave contour for Finale (no cleft overlap)
  const { finalePrismGeo, finaleOutlineGeo, emberVortexGeo } = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(0, 0.36)
    s.bezierCurveTo(0.24, 0.92, 0.96, 0.92, 0.98, 0.26)
    s.bezierCurveTo(1.0, -0.24, 0.46, -0.68, 0, -1.02)
    s.bezierCurveTo(-0.46, -0.68, -1.0, -0.24, -0.98, 0.26)
    s.bezierCurveTo(-0.96, 0.92, -0.24, 0.92, 0, 0.36)
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.22,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.05,
      bevelThickness: 0.08,
      curveSegments: 36,
    })
    geo.center()
    geo.computeVertexNormals()

    const pts = []
    const outlineSegs = 128
    for (let i = 0; i <= outlineSegs; i++) {
      const t = (i / outlineSegs) * Math.PI * 2
      const [hx, hy] = sampleParametricHeart(t, 0.102)
      pts.push(new THREE.Vector3(hx, hy + 0.36, 0.34))
    }
    const oPos = new Float32Array(pts.length * 3)
    const oProg = new Float32Array(pts.length)
    for (let i = 0; i < pts.length; i++) {
      oPos[i * 3] = pts[i].x
      oPos[i * 3 + 1] = pts[i].y
      oPos[i * 3 + 2] = pts[i].z
      oProg[i] = i / (pts.length - 1)
    }
    const oGeo = new THREE.BufferGeometry()
    oGeo.setAttribute('position', new THREE.BufferAttribute(oPos, 3))
    oGeo.setAttribute('aProgress', new THREE.BufferAttribute(oProg, 1))

    // Rising Phoenix Ember Vortex geometry emitted during heart incineration
    const emberCount = isMobile ? 150 : 280
    const ePos = new Float32Array(emberCount * 3)
    const ePhase = new Float32Array(emberCount)
    const eSpeed = new Float32Array(emberCount)
    const eRad = new Float32Array(emberCount)
    for (let i = 0; i < emberCount; i++) {
      const f1 = ((Math.sin(i * 19.31 + 2.1) * 43758.5453) % 1 + 1) % 1
      const f2 = ((Math.sin(i * 73.17 + 5.7) * 43758.5453) % 1 + 1) % 1
      const ht = f1 * Math.PI * 2
      const [hx, hy] = sampleParametricHeart(ht, 0.086)
      const fill = 0.25 + f2 * 0.75
      ePos[i * 3] = hx * fill
      ePos[i * 3 + 1] = hy * fill + 0.34
      ePos[i * 3 + 2] = 0.22 + (f1 - 0.5) * 0.32
      ePhase[i] = f1
      eSpeed[i] = 0.65 + f2 * 0.85
      eRad[i] = 0.32 + f2 * 0.72
    }
    const eGeo = new THREE.BufferGeometry()
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3))
    eGeo.setAttribute('aPhase', new THREE.BufferAttribute(ePhase, 1))
    eGeo.setAttribute('aSpeed', new THREE.BufferAttribute(eSpeed, 1))
    eGeo.setAttribute('aRadius', new THREE.BufferAttribute(eRad, 1))

    return { finalePrismGeo: geo, finaleOutlineGeo: oGeo, emberVortexGeo: eGeo }
  }, [isMobile])

  const starUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uStarRadius: { value: 0 },
      uStarWave: { value: 0 },
      uWarpStreak: { value: 0 },
      uHeartGather: { value: 0 },
      uIncinerate: { value: 0 },
      uOutlineWaveHead: { value: 0 },
      uOutlineWaveAlpha: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uFocalPos: { value: new THREE.Vector3(0, 0.18, -3.35) },
      uTex: { value: starSprite },
    }),
    [starSprite],
  )

  const coronaUniforms = useMemo(
    () => ({
      uPulse: { value: 0 },
      uOpacity: { value: 1 },
      uColor: { value: new THREE.Color('#ff80c4') },
    }),
    [],
  )

  const pulseWaveUniforms = useMemo(
    () => ({
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#ffaddc') },
    }),
    [],
  )

  const trailUniforms = useMemo(
    () => ({
      uDraw: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#ffa2d6') },
    }),
    [],
  )

  const finaleWaveUniforms = useMemo(
    () => ({
      uHead: { value: 0 },
      uAlpha: { value: 0 },
      uIgnite: { value: 0 },
      uColor: { value: new THREE.Color('#ff9cd2') },
    }),
    [],
  )

  const burnHeartUniforms = useMemo(
    () => ({
      uBurn: { value: 0 },
      uOpacity: { value: 0 },
      uEmissive: { value: 0.65 },
    }),
    [],
  )

  const emberVortexUniforms = useMemo(
    () => ({
      uProgress: { value: 0 },
      uTex: { value: starSprite },
    }),
    [starSprite],
  )

  const flyUniforms = useMemo(
    () => ({
      uFlyT: { value: 0 },
      uTex: { value: starSprite },
      uColor: { value: new THREE.Color('#fff0f8') },
    }),
    [starSprite],
  )

  useEffect(() => {
    return () => {
      starFieldGeo.dispose()
      nodeGeo.dispose()
      trailGeo.dispose()
      flyGeo.dispose()
      finalePrismGeo.dispose()
      finaleOutlineGeo.dispose()
      emberVortexGeo.dispose()
      if (starSprite) starSprite.dispose()
      if (spikeSprite) spikeSprite.dispose()
    }
  }, [starFieldGeo, nodeGeo, trailGeo, flyGeo, finalePrismGeo, finaleOutlineGeo, emberVortexGeo, starSprite, spikeSprite])

  useFrame((state) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const {
      introMix,
      warpStreak,
      heartGather,
      incinerate,
      outlineWaveHead,
      outlineWaveAlpha,
      pointerX,
      pointerY,
      warmingUp,
    } = animStateRef.current
    const t = state.clock.elapsedTime
    const pulse = reducedMotion ? 0.25 : sampleHeartbeat(t)
    const showIntro = subStage === 'intro' || subStage === 'intro_constellation'

    // Radial pulse cycle matching cardiac beat
    const cyclePhase = reducedMotion ? 0 : (t % 2.15) / 2.15
    const idleWaveStrength = subStage === 'intro' ? Math.sin(cyclePhase * Math.PI) * 0.65 : 0
    const burstWaveStrength =
      subStage === 'intro_constellation' ? Math.sin(THREE.MathUtils.clamp(introMix * 1.4, 0, 1) * Math.PI) * 1.35 : 0

    if (skyMatRef.current) {
      skyMatRef.current.uniforms.uTime.value = reducedMotion ? 0 : t
      skyMatRef.current.uniforms.uPulse.value = showIntro ? pulse : 0
      skyMatRef.current.uniforms.uFinaleGlow.value = heartGather
    }

    if (starMatRef.current) {
      starMatRef.current.uniforms.uTime.value = reducedMotion ? 0 : t
      starMatRef.current.uniforms.uPointer.value.set(pointerX, pointerY)
      starMatRef.current.uniforms.uStarRadius.value =
        subStage === 'intro_constellation' ? introMix * 14.5 : cyclePhase * 7.5
      starMatRef.current.uniforms.uStarWave.value = Math.max(idleWaveStrength, burstWaveStrength)
      starMatRef.current.uniforms.uWarpStreak.value = warpStreak
      starMatRef.current.uniforms.uHeartGather.value = heartGather
      starMatRef.current.uniforms.uIncinerate.value = incinerate
      starMatRef.current.uniforms.uOutlineWaveHead.value = outlineWaveHead
      starMatRef.current.uniforms.uOutlineWaveAlpha.value = outlineWaveAlpha
    }

    if (introStarGroupRef.current) {
      introStarGroupRef.current.visible = showIntro
      if (showIntro) {
        const hoverMult = introHovered ? 1.2 : 1.0
        const fade = subStage === 'intro_constellation' ? 1 - smootherstep01((introMix - 0.35) / 0.45) : 1
        introStarGroupRef.current.scale.setScalar(Math.max(0.001, (1 + pulse * 0.22) * hoverMult * fade))
        introStarGroupRef.current.position.set(pointerX * 0.08, 0.18 + pointerY * 0.06, -3.35)
      }
    }

    if (focalCoreRef.current && !reducedMotion) {
      focalCoreRef.current.rotation.y = t * 0.52
      focalCoreRef.current.rotation.x = Math.sin(t * 0.41) * 0.35
    }
    if (focalCoreMatRef.current) {
      focalCoreMatRef.current.emissiveIntensity = (introHovered ? 2.1 : 1.35) + pulse * 1.45
    }
    if (coronaMatRef.current) {
      const fade = subStage === 'intro_constellation' ? 1 - smootherstep01((introMix - 0.32) / 0.45) : 1
      coronaMatRef.current.uniforms.uPulse.value = pulse
      coronaMatRef.current.uniforms.uOpacity.value = fade * (0.85 + pulse * 0.25)
    }
    if (spikeAref.current && spikeBref.current) {
      const s = 1.65 + pulse * 0.65
      spikeAref.current.scale.set(s, s, 1)
      spikeBref.current.scale.set(s * 0.68, s * 0.68, 1)
      if (!reducedMotion && spikeBMatRef.current) {
        spikeBMatRef.current.rotation = Math.PI / 4 + t * 0.14
      }
    }

    if (pulseWaveMeshRef.current && pulseWaveMatRef.current) {
      const activeWave = subStage === 'intro' ? cyclePhase : subStage === 'intro_constellation' ? THREE.MathUtils.clamp(introMix * 1.4, 0, 1) : 0
      const showWave = showIntro && !reducedMotion && activeWave > 0.05 && activeWave < 0.95
      pulseWaveMeshRef.current.visible = showWave
      if (showWave) {
        const sc = 0.6 + activeWave * (subStage === 'intro_constellation' ? 11.5 : 4.8)
        pulseWaveMeshRef.current.scale.setScalar(sc)
        pulseWaveMatRef.current.uniforms.uOpacity.value = Math.sin(activeWave * Math.PI) * (subStage === 'intro_constellation' ? 0.48 : 0.26)
      }
    }

    // Phase C: Particles travel to constellation anchors -> draw full 100% closed heart -> luminous hold -> fade during fly-through
    const showConstellation = subStage === 'intro_constellation'
    if (constellationGroupRef.current) {
      constellationGroupRef.current.visible = warmingUp || showConstellation
      if (warmingUp && !showConstellation) {
        constellationGroupRef.current.scale.setScalar(0.0001)
      } else {
        constellationGroupRef.current.scale.setScalar(1)
      }
    }
    if (showConstellation) {
      // Draw completes 100% by introMix = 0.42; holds full heart cleanly 0.42..0.72; fades softly as camera flies through 0.72..1.0
      const drawT = smootherstep01(THREE.MathUtils.clamp((introMix - 0.06) / 0.36, 0, 1))
      const holdPulse =
        introMix > 0.42 && introMix < 0.74
          ? 1.0 + Math.sin(((introMix - 0.42) / 0.32) * Math.PI) * 0.35
          : 1.0
      const fadeOut = 1 - smootherstep01(THREE.MathUtils.clamp((introMix - 0.74) / 0.24, 0, 1))

      if (trailMatRef.current) {
        trailMatRef.current.uniforms.uDraw.value = drawT
        trailMatRef.current.uniforms.uOpacity.value = fadeOut * 0.96 * holdPulse
      }
      if (nodeMatRef.current) {
        nodeMatRef.current.opacity =
          smootherstep01(THREE.MathUtils.clamp((introMix - 0.04) / 0.22, 0, 1)) * fadeOut * 0.98
        nodeMatRef.current.size = 0.3 * holdPulse
      }
      if (flyMatRef.current) {
        flyMatRef.current.uniforms.uFlyT.value = smootherstep01(THREE.MathUtils.clamp(introMix / 0.34, 0, 1))
      }
    }

    // Finale translucent crystalline heart core + organic burn-dissolve & soaring ember vortex
    const inFinaleOrBurn = subStage === 'finale' || subStage === 'finale_incinerate' || subStage === 'finale_done'
    const showFinale = inFinaleOrBurn && heartGather > 0.35
    if (finalePrismRef.current && finalePrismMatRef.current) {
      finalePrismRef.current.visible = warmingUp || showFinale
      if (warmingUp && !showFinale) {
        finalePrismRef.current.position.set(0, 0, -2)
        finalePrismRef.current.scale.setScalar(0.0001)
      } else if (showFinale) {
        const crystalMix = smootherstep01((heartGather - 0.35) / 0.65)
        const baseScale = (isMobile ? 1.15 : 1.48) * crystalMix * (1 + incinerate * 0.14)
        finalePrismRef.current.scale.setScalar(
          Math.max(0.001, baseScale * (1 + (reducedMotion ? 0 : Math.sin(t * 1.45) * 0.025))),
        )
        finalePrismRef.current.position.set(0, isMobile ? 0.42 : 0.36, 0.22)
        finalePrismRef.current.rotation.y = (reducedMotion ? -0.14 : Math.sin(t * 0.5) * 0.22) + pointerX * 0.16
        finalePrismMatRef.current.uniforms.uOpacity.value = crystalMix * 0.84 * (1 - THREE.MathUtils.smoothstep(incinerate, 0.78, 0.98))
        finalePrismMatRef.current.uniforms.uEmissive.value = 0.65 + outlineWaveAlpha * 0.45 + incinerate * 0.9
        finalePrismMatRef.current.uniforms.uBurn.value = THREE.MathUtils.clamp((incinerate - 0.1) / 0.72, 0, 1)
      }
    }
    if (finaleWaveMeshRef.current && finaleWaveMatRef.current) {
      const showFW = inFinaleOrBurn && heartGather > 0.35 && !reducedMotion && incinerate < 0.7
      finaleWaveMeshRef.current.visible = warmingUp || showFW
      if (warmingUp && !showFW) {
        finaleWaveMeshRef.current.scale.setScalar(0.0001)
      } else if (showFW) {
        finaleWaveMeshRef.current.scale.setScalar((isMobile ? 0.85 : 1.0) * (1 + incinerate * 0.22))
        finaleWaveMatRef.current.uniforms.uHead.value = outlineWaveHead
        finaleWaveMatRef.current.uniforms.uAlpha.value = Math.max(0.2, outlineWaveAlpha) * heartGather * (1 - incinerate)
        finaleWaveMatRef.current.uniforms.uIgnite.value = THREE.MathUtils.clamp(incinerate * 2.5, 0, 1)
      }
    }
    if (emberVortexRef.current && emberVortexMatRef.current) {
      const showEmbers = subStage === 'finale_incinerate' && !reducedMotion
      emberVortexRef.current.visible = warmingUp || showEmbers
      if (warmingUp && !showEmbers) {
        emberVortexRef.current.scale.setScalar(0.0001)
      } else if (showEmbers) {
        emberVortexRef.current.scale.setScalar(isMobile ? 0.85 : 1.0)
        emberVortexMatRef.current.uniforms.uProgress.value = incinerate
      }
    }
  })

  return (
    <group>
      {/* Layered volumetric obsidian-indigo-rose cosmos dome */}
      <mesh frustumCulled={false} renderOrder={-2}>
        <sphereGeometry args={[40, 32, 24]} />
        <shaderMaterial
          ref={skyMatRef}
          uniforms={skyUniforms}
          vertexShader={NEBULA_DOME_VERTEX}
          fragmentShader={NEBULA_DOME_FRAGMENT}
          side={THREE.BackSide}
          depthWrite={false}
          transparent
        />
      </mesh>

      {/* Multi-depth starfield + midground parallax stars + near-camera bokeh dust */}
      {starSprite ? (
        <points geometry={starFieldGeo} raycast={() => null} frustumCulled={false}>
          <shaderMaterial
            ref={starMatRef}
            uniforms={starUniforms}
            vertexShader={STAR_FIELD_VERTEX}
            fragmentShader={STAR_FIELD_FRAGMENT}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      ) : null}

      {/* Phase B: Sculpted Cardiac Heartbeat Star with volumetric corona & optical spikes */}
      <group ref={introStarGroupRef} position={[0, 0.18, -3.35]}>
        <mesh
          onClick={(e) => {
            e.stopPropagation()
            if (subStage === 'intro') onTriggerIntroConstellation?.()
          }}
          onPointerOver={(e) => {
            e.stopPropagation()
            if (subStage === 'intro') {
              onIntroHoveredChange?.(true)
              document.body.style.cursor = 'pointer'
            }
          }}
          onPointerOut={(e) => {
            e.stopPropagation()
            onIntroHoveredChange?.(false)
            document.body.style.cursor = 'auto'
          }}
        >
          <sphereGeometry args={[0.92, 12, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>

        <mesh ref={focalCoreRef}>
          <icosahedronGeometry args={[0.17, 1]} />
          <meshPhysicalMaterial
            ref={focalCoreMatRef}
            color="#ffeaf5"
            emissive="#ff5eb2"
            emissiveIntensity={1.45}
            roughness={0.14}
            metalness={0.15}
            clearcoat={0.9}
          />
        </mesh>

        {/* Volumetric shader corona disc */}
        <mesh position={[0, 0, -0.02]} raycast={() => null}>
          <planeGeometry args={[1.95, 1.95]} />
          <shaderMaterial
            ref={coronaMatRef}
            uniforms={coronaUniforms}
            vertexShader={CORONA_VERTEX}
            fragmentShader={CORONA_FRAGMENT}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>

        {/* Crisp optical diffraction star rays */}
        {spikeSprite ? (
          <>
            <sprite ref={spikeAref} scale={[1.65, 1.65, 1]}>
              <spriteMaterial
                map={spikeSprite}
                color="#ffd0ea"
                transparent
                opacity={0.82}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </sprite>
            <sprite ref={spikeBref} scale={[1.1, 1.1, 1]}>
              <spriteMaterial
                ref={spikeBMatRef}
                map={spikeSprite}
                color="#d8b6ff"
                transparent
                opacity={0.55}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </sprite>
          </>
        ) : null}
      </group>

      {/* Expanding thin shader pulse ring from heartbeat star */}
      <mesh ref={pulseWaveMeshRef} position={[0, 0.18, -3.32]} visible={false} raycast={() => null}>
        <planeGeometry args={[1.6, 1.6]} />
        <shaderMaterial
          ref={pulseWaveMatRef}
          uniforms={pulseWaveUniforms}
          vertexShader={CORONA_VERTEX}
          fragmentShader={WAVE_RING_FRAGMENT}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Phase C: Progressive Heart Constellation Light Trails & Anchor Stars */}
      <group ref={constellationGroupRef} visible={false}>
        <lineLoop geometry={trailGeo} raycast={() => null}>
          <shaderMaterial
            ref={trailMatRef}
            uniforms={trailUniforms}
            vertexShader={TRAIL_VERTEX}
            fragmentShader={TRAIL_FRAGMENT}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </lineLoop>

        {starSprite ? (
          <>
            <points geometry={nodeGeo} raycast={() => null}>
              <pointsMaterial
                ref={nodeMatRef}
                map={starSprite}
                color="#ffcbe8"
                size={0.28}
                transparent
                opacity={0}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </points>
            <points geometry={flyGeo} raycast={() => null}>
              <shaderMaterial
                ref={flyMatRef}
                uniforms={flyUniforms}
                vertexShader={FLY_NODE_VERTEX}
                fragmentShader={FLY_NODE_FRAGMENT}
                transparent
                depthWrite={false}
                toneMapped={false}
                blending={THREE.AdditiveBlending}
              />
            </points>
          </>
        ) : null}
      </group>

      {/* Finale Luminous Rose-Crystal Heart Core with Procedural Fire-Dissolve Burn Shader */}
      <mesh ref={finalePrismRef} geometry={finalePrismGeo} visible={false} raycast={() => null}>
        <shaderMaterial
          ref={finalePrismMatRef}
          uniforms={burnHeartUniforms}
          vertexShader={BURN_HEART_VERTEX}
          fragmentShader={BURN_HEART_FRAGMENT}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <lineLoop ref={finaleWaveMeshRef} geometry={finaleOutlineGeo} visible={false} raycast={() => null}>
        <shaderMaterial
          ref={finaleWaveMatRef}
          uniforms={finaleWaveUniforms}
          vertexShader={TRAIL_VERTEX}
          fragmentShader={FINALE_OUTLINE_FRAGMENT}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </lineLoop>

      {starSprite ? (
        <points ref={emberVortexRef} geometry={emberVortexGeo} visible={false} raycast={() => null} frustumCulled={false}>
          <shaderMaterial
            ref={emberVortexMatRef}
            uniforms={emberVortexUniforms}
            vertexShader={EMBER_VORTEX_VERTEX}
            fragmentShader={EMBER_VORTEX_FRAGMENT}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      ) : null}
    </group>
  )
}
