import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import {
  createEnvelopeAndPaperMaps,
  createSoftStarSpriteTexture,
  normalizePlanarUVs,
} from './letterTextures.js'

function smootherstep01(t) {
  const u = THREE.MathUtils.clamp(t, 0, 1)
  return u * u * u * (u * (u * 6 - 15) + 10)
}

function createRoundedRectShape(w, h, r) {
  const s = new THREE.Shape()
  const hw = w * 0.5
  const hh = h * 0.5
  const rad = Math.min(r, hw * 0.4, hh * 0.4)
  s.moveTo(-hw + rad, -hh)
  s.lineTo(hw - rad, -hh)
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad)
  s.lineTo(hw, hh - rad)
  s.quadraticCurveTo(hw, hh, hw - rad, hh)
  s.lineTo(-hw + rad, hh)
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad)
  s.lineTo(-hw, -hh + rad)
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh)
  return s
}

function createTopFlapShape(w, dropY) {
  const hw = w * 0.5
  const s = new THREE.Shape()
  s.moveTo(-hw + 0.045, 0)
  s.lineTo(hw - 0.045, 0)
  s.quadraticCurveTo(hw - 0.015, -0.04, hw * 0.94, -0.1)
  s.lineTo(0.14, -dropY + 0.1)
  s.quadraticCurveTo(0, -dropY - 0.03, -0.14, -dropY + 0.1)
  s.lineTo(-hw * 0.94, -0.1)
  s.quadraticCurveTo(-hw + 0.015, -0.04, -hw + 0.045, 0)
  return s
}

function createSideFlapShape(halfW, halfH, sideSign) {
  const s = new THREE.Shape()
  const xOuter = sideSign * (halfW - 0.025)
  const xInner = sideSign * 0.18
  s.moveTo(xOuter, halfH - 0.06)
  s.lineTo(xInner, 0.07)
  s.quadraticCurveTo(sideSign * 0.1, 0, xInner, -0.09)
  s.lineTo(xOuter, -halfH + 0.06)
  s.closePath()
  return s
}

function createBottomFlapShape(w, h) {
  const hw = w * 0.5
  const hh = h * 0.5
  const s = new THREE.Shape()
  s.moveTo(-hw + 0.06, -hh + 0.02)
  s.lineTo(hw - 0.06, -hh + 0.02)
  s.lineTo(0.28, 0.14)
  s.quadraticCurveTo(0, 0.25, -0.28, 0.14)
  s.closePath()
  return s
}

/**
 * Generates an organic multi-rimmed poured wax seal base puck + raised dish.
 */
function createWaxMedallionGeometry() {
  const pts = []
  const segs = 48
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2
    const wave =
      1 +
      Math.sin(a * 3 + 0.7) * 0.065 +
      Math.cos(a * 5 - 1.1) * 0.042 +
      Math.sin(a * 8 + 2.3) * 0.022
    const r = 0.295 * wave
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r))
  }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth: 0.042,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.032,
    bevelThickness: 0.024,
    curveSegments: 28,
  })
  geo.center()
  geo.computeVertexNormals()
  return geo
}

function createWaxStampRingGeometry() {
  const geo = new THREE.TorusGeometry(0.215, 0.022, 14, 40)
  geo.computeVertexNormals()
  return geo
}

function createWaxHeartReliefGeometry(scale = 1.28) {
  const s = new THREE.Shape()
  s.moveTo(0, 0.042 * scale)
  s.bezierCurveTo(0.028 * scale, 0.112 * scale, 0.12 * scale, 0.112 * scale, 0.122 * scale, 0.034 * scale)
  s.bezierCurveTo(0.124 * scale, -0.028 * scale, 0.058 * scale, -0.08 * scale, 0, -0.12 * scale)
  s.bezierCurveTo(-0.058 * scale, -0.08 * scale, -0.124 * scale, -0.028 * scale, -0.122 * scale, 0.034 * scale)
  s.bezierCurveTo(-0.12 * scale, 0.112 * scale, -0.028 * scale, 0.112 * scale, 0, 0.042 * scale)
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.026 * scale,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.018 * scale,
    bevelThickness: 0.018 * scale,
    curveSegments: 32,
  })
  geo.center()
  geo.computeVertexNormals()
  return geo
}

/**
 * Generates 14 irregular beveled 3D wax seal fragments + 2 central heart halves
 * with staggered velocity vectors, radial spread, and angular spin rates.
 */
function createWaxShardsData() {
  const shards = []
  const count = 14
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * Math.PI * 2
    const a1 = ((i + 1) / count) * Math.PI * 2
    const mid = (a0 + a1) * 0.5
    const rInner = i % 3 === 0 ? 0.02 : 0.085
    const rOuter = 0.24 + (i % 4) * 0.038

    const shape = new THREE.Shape()
    shape.moveTo(Math.cos(a0) * rInner, Math.sin(a0) * rInner)
    shape.lineTo(Math.cos(a0) * rOuter, Math.sin(a0) * rOuter)
    shape.lineTo(Math.cos(mid) * (rOuter + 0.038), Math.sin(mid) * (rOuter + 0.038))
    shape.lineTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter)
    shape.lineTo(Math.cos(a1) * rInner, Math.sin(a1) * rInner)
    shape.closePath()

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.032 + (i % 3) * 0.012,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.008,
      bevelThickness: 0.01,
    })
    geo.computeVertexNormals()

    const speed = 1.25 + (i % 4) * 0.34
    shards.push({
      geo,
      hasTrail: i % 2 === 0,
      vel: new THREE.Vector3(
        Math.cos(mid) * speed,
        Math.sin(mid) * speed + 0.22,
        0.95 + (i % 3) * 0.58,
      ),
      rotVel: new THREE.Vector3(
        (i % 2 === 0 ? 1 : -1) * (4.6 + i * 0.32),
        (i % 3 === 0 ? -1 : 1) * (5.2 + i * 0.26),
        (i % 2 === 0 ? -1 : 1) * (3.8 + i * 0.22),
      ),
    })
  }
  return shards
}

function createCurvedStationeryHalfGeometry(w, h, isUpper) {
  const geo = new THREE.PlaneGeometry(w, h, 24, 18)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const edgeBend = Math.pow(Math.abs(x) / (w * 0.5), 2) * 0.028
    const seamFlex = isUpper ? Math.max(0, 1 - (y + h * 0.5) / h) * 0.018 : Math.max(0, 1 - (h * 0.5 - y) / h) * 0.018
    pos.setZ(i, edgeBend + seamFlex)
  }
  geo.computeVertexNormals()
  return geo
}

const SHARD_TRAIL_VERTEX = `
  attribute float aSize;
  attribute vec3 aVel;
  attribute float aPhase;
  uniform float uProgress;
  varying float vAlpha;
  void main() {
    float p = clamp(uProgress, 0.0, 1.0);
    float trailOffset = fract(p - aPhase * 0.18);
    vec3 pos = position + aVel * max(0.0, p - aPhase * 0.14);
    pos.y -= pow(max(0.0, p - aPhase * 0.14), 2.0) * 0.52;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vAlpha = sin(clamp(p, 0.0, 1.0) * 3.14159265) * (0.45 + 0.55 * (1.0 - aPhase));
    gl_PointSize = clamp(aSize * (150.0 / max(1.5, -mvPos.z)) * (1.0 - trailOffset * 0.25), 1.2, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

const SHARD_TRAIL_FRAGMENT = `
  uniform sampler2D uTex;
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    gl_FragColor = vec4(uColor, t.a * vAlpha);
  }
`

/**
 * Physically layered 3D luxury matte-black cotton envelope with brushed
 * silver-rose metallic interior liner, sculpted 3D wax heart seal, 14-shard
 * volumetric shatter + luminous particle trails, real hinged top flap, and
 * physically emerging dark obsidian-velvet stationery sheet.
 */
export default function EnvelopeAssembly3D({
  subStage,
  animStateRef,
  metrics,
  reducedMotion,
  sealHovered,
  onSealHoveredChange,
  onStartOpen,
}) {
  const envelopeGroupRef = useRef(null)
  const flapHingeRef = useRef(null)
  const sealGroupRef = useRef(null)
  const sealMatRef = useRef(null)
  const sealRingMatRef = useRef(null)
  const sealStampMatRef = useRef(null)
  const crackGroupRef = useRef(null)
  const shardGroupRef = useRef(null)
  const shardMeshRefs = useRef([])
  const shardMatRef = useRef(null)
  const trailPointsRef = useRef(null)
  const trailMatRef = useRef(null)

  const letterPivotRef = useRef(null)
  const letterBottomFoldRef = useRef(null)

  const paperMaps = useMemo(() => createEnvelopeAndPaperMaps(metrics.isMobile ? 128 : 256), [metrics.isMobile])
  const starSprite = useMemo(() => createSoftStarSpriteTexture(), [])

  const {
    backGeo,
    linerBackGeo,
    sideLeftGeo,
    sideRightGeo,
    bottomFlapGeo,
    topFlapGeo,
    topLinerGeo,
    trimBottomGeo,
    trimTopGeo,
    pocketLipGeo,
    waxMedallionGeo,
    waxRingGeo,
    waxHeartGeo,
    crackLinesGeo,
    waxShards,
    shardTrailGeo,
    sheetUpperGeo,
    sheetLowerGeo,
    sheetTrimUpperGeo,
    sheetTrimLowerGeo,
  } = useMemo(() => {
    // Hero physical envelope proportions (EW = 3.56, EH = 2.34, real pocket volume)
    const ew = 3.56
    const eh = 2.34

    const bGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(ew, eh, 0.085), {
      depth: 0.072,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.02,
      bevelThickness: 0.018,
      curveSegments: 18,
    })
    bGeo.center()
    normalizePlanarUVs(bGeo)
    bGeo.computeVertexNormals()

    // Interior metallic rose-silver envelope lining
    const lBack = new THREE.PlaneGeometry(ew - 0.14, eh - 0.14)
    const flapOpts = {
      depth: 0.018,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.012,
      bevelThickness: 0.01,
      curveSegments: 16,
    }
    const sLeft = normalizePlanarUVs(new THREE.ExtrudeGeometry(createSideFlapShape(ew * 0.5, eh * 0.5, -1), flapOpts))
    sLeft.computeVertexNormals()
    const sRight = normalizePlanarUVs(new THREE.ExtrudeGeometry(createSideFlapShape(ew * 0.5, eh * 0.5, 1), flapOpts))
    sRight.computeVertexNormals()
    const bFlap = normalizePlanarUVs(new THREE.ExtrudeGeometry(createBottomFlapShape(ew, eh), flapOpts))
    bFlap.computeVertexNormals()

    const dropY = eh * 0.555
    const tFlap = normalizePlanarUVs(new THREE.ExtrudeGeometry(createTopFlapShape(ew, dropY), flapOpts))
    tFlap.computeVertexNormals()

    const tLiner = new THREE.ShapeGeometry(createTopFlapShape(ew - 0.14, dropY - 0.1))
    tLiner.computeVertexNormals()

    // Fine debossed silver-rose foil miter catchlights along top edge & lower pocket curve
    const lipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-ew * 0.5 + 0.09, eh * 0.5 - 0.01, 0.036),
      new THREE.Vector3(0, eh * 0.5 - 0.01, 0.036),
      new THREE.Vector3(ew * 0.5 - 0.09, eh * 0.5 - 0.01, 0.036),
    ])
    const pocketLip = new THREE.TubeGeometry(lipCurve, 24, 0.004, 6, false)

    const botTrimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-ew * 0.5 + 0.07, -eh * 0.5 + 0.024, 0.068),
      new THREE.Vector3(-0.27, 0.14, 0.068),
      new THREE.Vector3(0, 0.195, 0.068),
      new THREE.Vector3(0.27, 0.14, 0.068),
      new THREE.Vector3(ew * 0.5 - 0.07, -eh * 0.5 + 0.024, 0.068),
    ])
    const trimBot = new THREE.TubeGeometry(botTrimCurve, 36, 0.0042, 6, false)

    const topTrimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-ew * 0.46, -0.09, 0.028),
      new THREE.Vector3(-0.14, -dropY + 0.1, 0.028),
      new THREE.Vector3(0, -dropY + 0.035, 0.028),
      new THREE.Vector3(0.14, -dropY + 0.1, 0.028),
      new THREE.Vector3(ew * 0.46, -0.09, 0.028),
    ])
    const trimTop = new THREE.TubeGeometry(topTrimCurve, 36, 0.0042, 6, false)

    const wMed = createWaxMedallionGeometry()
    const wRing = createWaxStampRingGeometry()
    const wHeart = createWaxHeartReliefGeometry(1.36)

    // 7 branching fracture fissures for Beat 1 glow
    const crackGeos = Array.from({ length: 7 }, (_, idx) => {
      const a = (idx / 7) * Math.PI * 2 + 0.25
      const pts = [
        new THREE.Vector3(Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.048),
        new THREE.Vector3(Math.cos(a + 0.14) * 0.14, Math.sin(a + 0.14) * 0.14, 0.046),
        new THREE.Vector3(Math.cos(a - 0.08) * 0.27, Math.sin(a - 0.08) * 0.27, 0.04),
      ]
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0055, 5, false)
    })

    const shards = createWaxShardsData()

    // Luminous particle ribbon trails attached to shattering wax shard trajectories
    const trailPtsCount = shards.length * 6
    const tPos = new Float32Array(trailPtsCount * 3)
    const tVel = new Float32Array(trailPtsCount * 3)
    const tSizes = new Float32Array(trailPtsCount)
    const tPhases = new Float32Array(trailPtsCount)
    for (let i = 0; i < shards.length; i++) {
      const sh = shards[i]
      for (let k = 0; k < 6; k++) {
        const idx = i * 6 + k
        tPos[idx * 3] = 0
        tPos[idx * 3 + 1] = 0
        tPos[idx * 3 + 2] = 0.06
        tVel[idx * 3] = sh.vel.x * 1.1
        tVel[idx * 3 + 1] = sh.vel.y * 1.05
        tVel[idx * 3 + 2] = sh.vel.z * 0.9
        tSizes[idx] = 0.72 - k * 0.08
        tPhases[idx] = k / 5
      }
    }
    const sTrailGeo = new THREE.BufferGeometry()
    sTrailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3))
    sTrailGeo.setAttribute('aVel', new THREE.BufferAttribute(tVel, 3))
    sTrailGeo.setAttribute('aSize', new THREE.BufferAttribute(tSizes, 1))
    sTrailGeo.setAttribute('aPhase', new THREE.BufferAttribute(tPhases, 1))

    // Matte-black luxury stationery halves emerging from inside pocket
    const sw = 3.16
    const shHalf = 1.98
    const shUp = createCurvedStationeryHalfGeometry(sw, shHalf, true)
    const shLow = createCurvedStationeryHalfGeometry(sw, shHalf, false)

    // Delicate straight silver foil inset border strips for 3D stationery realism (zero rounded bulge)
    const upBorderPath = new THREE.CurvePath()
    const uPts = [
      new THREE.Vector3(-sw * 0.445, -shHalf * 0.46, 0.028),
      new THREE.Vector3(-sw * 0.445, shHalf * 0.435, 0.028),
      new THREE.Vector3(sw * 0.445, shHalf * 0.435, 0.028),
      new THREE.Vector3(sw * 0.445, -shHalf * 0.46, 0.028),
    ]
    for (let k = 0; k < uPts.length - 1; k++) {
      upBorderPath.add(new THREE.LineCurve3(uPts[k], uPts[k + 1]))
    }
    const shTrimUp = new THREE.TubeGeometry(upBorderPath, 24, 0.0045, 4, false)

    const lowBorderPath = new THREE.CurvePath()
    const lPts = [
      new THREE.Vector3(-sw * 0.445, shHalf * 0.46, 0.028),
      new THREE.Vector3(-sw * 0.445, -shHalf * 0.435, 0.028),
      new THREE.Vector3(sw * 0.445, -shHalf * 0.435, 0.028),
      new THREE.Vector3(sw * 0.445, shHalf * 0.46, 0.028),
    ]
    for (let k = 0; k < lPts.length - 1; k++) {
      lowBorderPath.add(new THREE.LineCurve3(lPts[k], lPts[k + 1]))
    }
    const shTrimLow = new THREE.TubeGeometry(lowBorderPath, 24, 0.0045, 4, false)

    return {
      backGeo: bGeo,
      linerBackGeo: lBack,
      sideLeftGeo: sLeft,
      sideRightGeo: sRight,
      bottomFlapGeo: bFlap,
      topFlapGeo: tFlap,
      topLinerGeo: tLiner,
      trimBottomGeo: trimBot,
      trimTopGeo: trimTop,
      pocketLipGeo: pocketLip,
      waxMedallionGeo: wMed,
      waxRingGeo: wRing,
      waxHeartGeo: wHeart,
      crackLinesGeo: crackGeos,
      waxShards: shards,
      shardTrailGeo: sTrailGeo,
      sheetUpperGeo: shUp,
      sheetLowerGeo: shLow,
      sheetTrimUpperGeo: shTrimUp,
      sheetTrimLowerGeo: shTrimLow,
    }
  }, [])

  // Physically differentiated materials (cotton black paper vs brushed foil vs obsidian card vs translucent wax)
  const blackOuterMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: paperMaps.blackAlbedo,
        normalMap: paperMaps.paperNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: paperMaps.paperRoughness,
        roughness: 1.0,
        metalness: 0.04,
        emissive: '#08060f',
        emissiveIntensity: 0.14,
        envMapIntensity: 0.68,
      }),
    [paperMaps],
  )

  const blackFlapMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#e8e2f4',
        map: paperMaps.blackAlbedo,
        normalMap: paperMaps.paperNormal,
        normalScale: new THREE.Vector2(0.58, 0.58),
        roughnessMap: paperMaps.paperRoughness,
        roughness: 1.0,
        metalness: 0.06,
        emissive: '#0c0816',
        emissiveIntensity: 0.16,
        envMapIntensity: 0.78,
      }),
    [paperMaps],
  )

  const foilLinerMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#d9bdd0',
        map: paperMaps.linerAlbedo,
        normalMap: paperMaps.paperNormal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.28,
        metalness: 0.78,
        clearcoat: 0.35,
        side: THREE.DoubleSide,
        envMapIntensity: 1.25,
      }),
    [paperMaps],
  )

  const obsidianSheetMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: paperMaps.charcoalStationery,
        normalMap: paperMaps.paperNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: paperMaps.paperRoughness,
        roughness: 0.92,
        metalness: 0.05,
        sheen: 0.28,
        sheenRoughness: 0.65,
        sheenColor: new THREE.Color('#c8b6de'),
        emissive: '#080610',
        emissiveIntensity: 0.15,
        side: THREE.DoubleSide,
        envMapIntensity: 0.72,
      }),
    [paperMaps],
  )

  const silverRoseEdgeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#e6cadb',
        metalness: 0.88,
        roughness: 0.24,
        emissive: '#4d2238',
        emissiveIntensity: 0.24,
        envMapIntensity: 1.4,
      }),
    [],
  )

  const shardMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#c92a6a',
        emissive: '#75153f',
        emissiveIntensity: 0.32,
        roughness: 0.28,
        metalness: 0.06,
        clearcoat: 0.56,
        clearcoatRoughness: 0.18,
        transparent: true,
        opacity: 1,
      }),
    [],
  )

  useEffect(() => {
    shardMatRef.current = shardMat
  }, [shardMat])

  const trailUniforms = useMemo(
    () => ({
      uProgress: { value: 0 },
      uTex: { value: starSprite },
      uColor: { value: new THREE.Color('#ffa2d6') },
    }),
    [starSprite],
  )

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto'
      backGeo.dispose()
      linerBackGeo.dispose()
      sideLeftGeo.dispose()
      sideRightGeo.dispose()
      bottomFlapGeo.dispose()
      topFlapGeo.dispose()
      topLinerGeo.dispose()
      trimBottomGeo.dispose()
      trimTopGeo.dispose()
      pocketLipGeo.dispose()
      waxMedallionGeo.dispose()
      waxRingGeo.dispose()
      waxHeartGeo.dispose()
      crackLinesGeo.forEach((g) => g.dispose())
      waxShards.forEach((s) => s.geo.dispose())
      shardTrailGeo.dispose()
      sheetUpperGeo.dispose()
      sheetLowerGeo.dispose()
      sheetTrimUpperGeo.dispose()
      sheetTrimLowerGeo.dispose()
      blackOuterMat.dispose()
      blackFlapMat.dispose()
      foilLinerMat.dispose()
      obsidianSheetMat.dispose()
      silverRoseEdgeMat.dispose()
      shardMat.dispose()
      if (starSprite) starSprite.dispose()
      if (paperMaps.blackAlbedo) paperMaps.blackAlbedo.dispose()
      if (paperMaps.charcoalStationery) paperMaps.charcoalStationery.dispose()
      if (paperMaps.linerAlbedo) paperMaps.linerAlbedo.dispose()
      if (paperMaps.paperNormal) paperMaps.paperNormal.dispose()
      if (paperMaps.paperRoughness) paperMaps.paperRoughness.dispose()
    }
  }, [
    backGeo,
    linerBackGeo,
    sideLeftGeo,
    sideRightGeo,
    bottomFlapGeo,
    topFlapGeo,
    topLinerGeo,
    trimBottomGeo,
    trimTopGeo,
    pocketLipGeo,
    waxMedallionGeo,
    waxRingGeo,
    waxHeartGeo,
    crackLinesGeo,
    waxShards,
    shardTrailGeo,
    sheetUpperGeo,
    sheetLowerGeo,
    sheetTrimUpperGeo,
    sheetTrimLowerGeo,
    blackOuterMat,
    blackFlapMat,
    foilLinerMat,
    obsidianSheetMat,
    silverRoseEdgeMat,
    shardMat,
    starSprite,
    paperMaps,
  ])

  useFrame((state) => {
    if (typeof document !== 'undefined' && document.hidden) return
    const { introMix, openP, pointerX, pointerY, warmingUp } = animStateRef.current
    const t = state.clock.elapsedTime

    // Beat 1 (0.00..0.24): Wax pulse + branching glowing fractures
    const b1T =
      subStage === 'opening' && openP < 0.24 ? Math.sin((openP / 0.24) * Math.PI) : 0
    // Keep wax seal attached during intro envelope reveal so envelope never pops in seal-less
    const sealVisible =
      warmingUp ||
      subStage === 'envelope' ||
      (subStage === 'opening' && openP < 0.22) ||
      (subStage === 'intro_constellation' && introMix > 0.62)
    if (sealGroupRef.current) {
      sealGroupRef.current.visible = sealVisible
      const hoverScale = sealHovered && subStage === 'envelope' ? 1.1 : 1.0
      const pulseScale = 1 + b1T * 0.24
      sealGroupRef.current.scale.setScalar(warmingUp ? 0.0001 : hoverScale * pulseScale)
    }
    if (sealMatRef.current) {
      sealMatRef.current.emissiveIntensity = 0.16 + (sealHovered ? 0.35 : 0) + b1T * 2.1
    }
    if (sealRingMatRef.current) {
      sealRingMatRef.current.emissiveIntensity = 0.22 + b1T * 2.5
    }
    if (sealStampMatRef.current) {
      sealStampMatRef.current.emissiveIntensity = 0.28 + (sealHovered ? 0.45 : 0) + b1T * 2.8
    }
    if (crackGroupRef.current) {
      crackGroupRef.current.visible = warmingUp || (subStage === 'opening' && openP > 0.06 && openP < 0.23)
    }

    // Beat 2 (0.22..0.58): 14 tumbling 3D wax fragments + luminous trails
    const b2T = THREE.MathUtils.clamp((openP - 0.22) / 0.36, 0, 1)
    const showShards = subStage === 'opening' && openP >= 0.22 && openP < 0.62
    if (shardGroupRef.current) {
      shardGroupRef.current.visible = warmingUp || showShards
      if (warmingUp) {
        shardGroupRef.current.scale.setScalar(0.0001)
      } else {
        shardGroupRef.current.scale.setScalar(1)
      }
      if (showShards) {
        const shardEase = smootherstep01(b2T)
        for (let i = 0; i < waxShards.length; i++) {
          const m = shardMeshRefs.current[i]
          if (!m) continue
          const sh = waxShards[i]
          m.position.set(
            sh.vel.x * shardEase * 1.45,
            sh.vel.y * shardEase * 1.25 - shardEase * shardEase * 0.56,
            sh.vel.z * shardEase * 1.15,
          )
          m.rotation.set(
            sh.rotVel.x * shardEase,
            sh.rotVel.y * shardEase,
            sh.rotVel.z * shardEase,
          )
          m.scale.setScalar(Math.max(0.01, 1.1 - shardEase * 0.96))
        }
        if (shardMatRef.current) {
          shardMatRef.current.opacity = Math.max(0, 1 - shardEase * 1.05)
        }
      }
    }

    if (trailMatRef.current && trailPointsRef.current && envelopeGroupRef.current) {
      const es = envelopeGroupRef.current.scale.x
      trailPointsRef.current.position.set(
        envelopeGroupRef.current.position.x,
        envelopeGroupRef.current.position.y - 0.04 * es,
        envelopeGroupRef.current.position.z + 0.1 * es,
      )
      trailPointsRef.current.rotation.copy(envelopeGroupRef.current.rotation)
      trailPointsRef.current.scale.setScalar(es)
      trailMatRef.current.uniforms.uProgress.value =
        subStage === 'opening' && openP >= 0.22 ? THREE.MathUtils.clamp((openP - 0.22) / 0.4, 0, 1) : 0
    }

    // Beat 3 (0.44..0.72): Hinged top flap opens cleanly around top fold crease
    if (flapHingeRef.current) {
      const b3T = smootherstep01(THREE.MathUtils.clamp((openP - 0.44) / 0.28, 0, 1))
      flapHingeRef.current.rotation.x = THREE.MathUtils.lerp(0.02, -2.74, b3T)
    }

    // Hero Envelope Placement & Asymmetric Framing across Envelope -> Opening -> Reading
    const envelopeActive =
      subStage === 'envelope' ||
      subStage === 'opening' ||
      subStage === 'reading' ||
      (subStage === 'intro_constellation' && introMix > 0.62)

    if (envelopeGroupRef.current) {
      envelopeGroupRef.current.visible = warmingUp || envelopeActive
      if (warmingUp && !envelopeActive) {
        envelopeGroupRef.current.position.set(0, 0, -2)
        envelopeGroupRef.current.scale.setScalar(0.0001)
      } else if (envelopeActive) {
        const revealFade =
          subStage === 'intro_constellation'
            ? smootherstep01(THREE.MathUtils.clamp((introMix - 0.62) / 0.38, 0, 1))
            : 1
        const settleT =
          subStage === 'reading'
            ? 1
            : smootherstep01(THREE.MathUtils.clamp((openP - 0.56) / 0.34, 0, 1))

        // Asymmetric hero resting placement completely outside stationery bounds (zero XY/Z overlap)
        const heroX = metrics.isDesktop ? -0.18 : 0
        const heroY = metrics.isDesktop ? 0.02 : 0.12
        const restX = metrics.isDesktop ? -metrics.worldW * 0.42 : 0
        const restY = metrics.isDesktop ? -metrics.worldH * 0.19 : -metrics.worldH * 0.54
        const restZ = metrics.isDesktop ? -1.15 : -1.55

        const floatY = reducedMotion ? 0 : Math.sin(t * 0.9) * 0.032
        const flapKickZ =
          subStage === 'opening'
            ? Math.sin(THREE.MathUtils.clamp((openP - 0.44) / 0.28, 0, 1) * Math.PI) * -0.05
            : 0

        envelopeGroupRef.current.position.set(
          THREE.MathUtils.lerp(heroX, restX, settleT),
          THREE.MathUtils.lerp(heroY, restY, settleT) + floatY,
          THREE.MathUtils.lerp(0.24 + flapKickZ, restZ, settleT),
        )

        // Expressive 3/4 oblique angle reveals physical bevel thickness, flap depth, and specular highlights
        const ptrW = subStage === 'envelope' ? 1 : 0.2
        envelopeGroupRef.current.rotation.set(
          THREE.MathUtils.lerp(0.16 - pointerY * 0.12 * ptrW, 0.26, settleT),
          THREE.MathUtils.lerp(
            (metrics.isDesktop ? -0.22 : -0.08) + pointerX * 0.16 * ptrW + (reducedMotion ? 0 : Math.sin(t * 0.45) * 0.045),
            metrics.isDesktop ? 0.46 : -0.04,
            settleT,
          ),
          THREE.MathUtils.lerp(-0.025 - pointerX * 0.04 * ptrW, metrics.isDesktop ? -0.08 : 0.02, settleT),
        )

        const baseScale = metrics.envelopeScale * revealFade
        const restMult = metrics.isDesktop ? 0.46 : 0.34
        envelopeGroupRef.current.scale.setScalar(
          Math.max(0.001, THREE.MathUtils.lerp(baseScale, baseScale * restMult, settleT)),
        )
      }
    }

    // Beats 4 & 5 (0.54..0.96): Physical dark-velvet stationery lifts forward clear of envelope before unfolding
    if (letterPivotRef.current && letterBottomFoldRef.current) {
      const showSheet =
        (subStage === 'opening' && openP >= 0.54) || subStage === 'reading'
      letterPivotRef.current.visible = warmingUp || showSheet
      if (warmingUp && !showSheet) {
        letterPivotRef.current.position.set(0, 0, -2)
        letterPivotRef.current.scale.setScalar(0.0001)
      } else if (showSheet) {
        const riseT = smootherstep01(THREE.MathUtils.clamp((openP - 0.54) / 0.2, 0, 1))
        const dockT = smootherstep01(THREE.MathUtils.clamp((openP - 0.66) / 0.3, 0, 1))
        const unfoldT = smootherstep01(THREE.MathUtils.clamp((openP - 0.64) / 0.26, 0, 1))

        const es = metrics.envelopeScale
        const heroX = metrics.isDesktop ? -0.18 : 0
        const heroY = metrics.isDesktop ? 0.02 : 0.12
        const emergeY = heroY + riseT * 1.72 * es
        const emergeZ = 0.36 + riseT * 0.22 * es
        const targetY = metrics.sheetOffsetY + (reducedMotion ? 0 : Math.sin(t * 0.85) * 0.012)

        letterPivotRef.current.position.set(
          THREE.MathUtils.lerp(heroX, metrics.sheetOffsetX, dockT),
          THREE.MathUtils.lerp(emergeY, targetY, dockT),
          THREE.MathUtils.lerp(emergeZ, 0.06, dockT),
        )
        letterBottomFoldRef.current.rotation.x = THREE.MathUtils.lerp(Math.PI * 0.92, 0.0, unfoldT)

        const targetScaleX = (metrics.sheetWorldW + 0.12) / 3.16
        const targetScaleY = (metrics.sheetWorldH + 0.12) / 3.96
        letterPivotRef.current.scale.set(
          THREE.MathUtils.lerp(es * 0.94, targetScaleX, dockT),
          THREE.MathUtils.lerp(es * 0.72, targetScaleY, dockT),
          THREE.MathUtils.lerp(es, 1.0, dockT),
        )
        letterPivotRef.current.rotation.set(
          THREE.MathUtils.lerp(0.16, metrics.isDesktop ? 0.018 : 0, dockT),
          THREE.MathUtils.lerp(metrics.isDesktop ? -0.22 : -0.06, metrics.isDesktop ? -0.04 : 0, dockT),
          THREE.MathUtils.lerp(-0.025, 0, dockT),
        )
      }
    }
  })

  return (
    <group>
      {/* Physical 3D Matte-Black Envelope + Brushed Foil Liner + Sculpted Heart Wax Seal */}
      <group ref={envelopeGroupRef} visible={false}>
        {/* Outer thick rounded cotton paper body */}
        <mesh geometry={backGeo} material={blackOuterMat} castShadow receiveShadow />
        {/* Brushed rose-silver metallic interior pocket liner */}
        <mesh geometry={linerBackGeo} material={foilLinerMat} position={[0, 0, 0.048]} receiveShadow />
        {/* Folded pocket flaps with distinct layered depth & bevels */}
        <mesh geometry={sideLeftGeo} material={blackFlapMat} position={[0, 0, 0.056]} rotation={[0, -0.014, 0]} castShadow receiveShadow />
        <mesh geometry={sideRightGeo} material={blackFlapMat} position={[0, 0, 0.06]} rotation={[0, 0.014, 0]} castShadow receiveShadow />
        <mesh geometry={bottomFlapGeo} material={blackOuterMat} position={[0, 0, 0.072]} rotation={[-0.014, 0, 0]} castShadow receiveShadow />
        <mesh geometry={pocketLipGeo} material={silverRoseEdgeMat} />
        <mesh geometry={trimBottomGeo} material={silverRoseEdgeMat} />

        {/* Hinged Top Triangular Flap pivoting cleanly on top pocket seam */}
        <group ref={flapHingeRef} position={[0, 1.17, 0.078]} rotation={[0.02, 0, 0]}>
          <mesh geometry={topFlapGeo} material={blackOuterMat} castShadow receiveShadow />
          <mesh geometry={topLinerGeo} material={foilLinerMat} position={[0, -0.02, -0.002]} />
          <mesh geometry={trimTopGeo} material={silverRoseEdgeMat} />

          {/* Interactive 3D Poured Wax Medallion + Raised Heart Impression + Fissures */}
          <group
            ref={sealGroupRef}
            position={[0, -1.23, 0.045]}
            onClick={(e) => {
              e.stopPropagation()
              if (subStage === 'envelope') onStartOpen?.()
            }}
            onPointerOver={(e) => {
              e.stopPropagation()
              if (subStage === 'envelope') {
                onSealHoveredChange?.(true)
                document.body.style.cursor = 'pointer'
              }
            }}
            onPointerOut={(e) => {
              e.stopPropagation()
              onSealHoveredChange?.(false)
              document.body.style.cursor = 'auto'
            }}
          >
            <mesh>
              <sphereGeometry args={[0.56, 12, 12]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </mesh>
            <mesh geometry={waxMedallionGeo} castShadow receiveShadow>
              <meshPhysicalMaterial
                ref={sealMatRef}
                color="#b8235d"
                emissive="#5c0d30"
                emissiveIntensity={0.16}
                roughness={0.34}
                metalness={0.04}
                clearcoat={0.56}
                clearcoatRoughness={0.2}
                sheen={0.45}
                sheenColor="#ff74b8"
                thickness={0.5}
              />
            </mesh>
            <mesh geometry={waxRingGeo} position={[0, 0, 0.02]} castShadow>
              <meshPhysicalMaterial
                ref={sealRingMatRef}
                color="#d43576"
                emissive="#701540"
                emissiveIntensity={0.22}
                roughness={0.28}
                clearcoat={0.62}
              />
            </mesh>
            <mesh geometry={waxHeartGeo} position={[0, 0.006, 0.032]} castShadow>
              <meshPhysicalMaterial
                ref={sealStampMatRef}
                color="#ff69b4"
                emissive="#9a205a"
                emissiveIntensity={0.28}
                roughness={0.24}
                metalness={0.08}
                clearcoat={0.68}
              />
            </mesh>

            {/* Beat 1 glowing branching cracks */}
            <group ref={crackGroupRef} visible={false}>
              {crackLinesGeo.map((g, idx) => (
                <mesh key={`crack-${idx}`} geometry={g}>
                  <meshBasicMaterial color="#ffb0de" toneMapped={false} />
                </mesh>
              ))}
            </group>
          </group>

          {/* Beat 2 Shattering 14-Piece 3D Wax Fragments */}
          <group ref={shardGroupRef} position={[0, -1.23, 0.05]} visible={false}>
            {waxShards.map((sh, idx) => (
              <mesh
                key={`wax-shard-${idx}`}
                ref={(el) => {
                  shardMeshRefs.current[idx] = el
                }}
                geometry={sh.geo}
                material={shardMat}
                castShadow
              />
            ))}
          </group>
        </group>
      </group>

      {/* Luminous particle trails following shattering wax fragments */}
      {!reducedMotion && starSprite ? (
        <points ref={trailPointsRef} geometry={shardTrailGeo} raycast={() => null} frustumCulled={false}>
          <shaderMaterial
            ref={trailMatRef}
            uniforms={trailUniforms}
            vertexShader={SHARD_TRAIL_VERTEX}
            fragmentShader={SHARD_TRAIL_FRAGMENT}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      ) : null}

      {/* Physical Emerging Black-Velvet Stationery Card with Silver Edge Trim */}
      <group ref={letterPivotRef} visible={false}>
        <group position={[0, 0.99, 0]}>
          <mesh geometry={sheetUpperGeo} material={obsidianSheetMat} castShadow receiveShadow />
          <mesh geometry={sheetTrimUpperGeo} material={silverRoseEdgeMat} />
        </group>
        <group ref={letterBottomFoldRef} position={[0, 0, 0]} rotation={[Math.PI * 0.92, 0, 0]}>
          <group position={[0, -0.99, 0]}>
            <mesh geometry={sheetLowerGeo} material={obsidianSheetMat} castShadow receiveShadow />
            <mesh geometry={sheetTrimLowerGeo} material={silverRoseEdgeMat} />
          </group>
        </group>
      </group>
    </group>
  )
}
