/**
 * Computes responsive 3D target coordinates and scale for the heart
 * so it frames cleanly beside desktop copy (>= 900px) and sits in the
 * upper-middle canvas region on tablet/mobile (< 900px).
 */
export function getHeartLayout(viewport, size, phase) {
  const isDesktop = size.width >= 900
  const isCompactMobile = size.width < 400 || size.height < 680

  if (isDesktop) {
    const baseScale = Math.min(1.06, Math.max(0.76, viewport.width * 0.115))
    const xOffset = viewport.width * 0.235
    const yOffset = phase === 'entered' ? 0.08 : 0.04
    return {
      position: [xOffset, yOffset, 0],
      scale: baseScale,
    }
  }

  // Mobile and tablet: keep the full heart comfortably visible above the text
  const widthCap = viewport.width * (isCompactMobile ? 0.24 : 0.22)
  const heightCap = viewport.height * (isCompactMobile ? 0.125 : 0.14)
  const baseScale = Math.min(0.88, widthCap, heightCap)
  const yOffset = viewport.height * (size.height < 640 ? 0.215 : 0.205)

  return {
    position: [0, yOffset, 0],
    scale: baseScale,
  }
}

/**
 * Computes central position and scale for the 3D birthday cake so all tiers,
 * stand, and five candles stay clearly visible between the top headline and
 * bottom controls across desktop, tablet, and narrow mobile viewports.
 */
export function getCakeLayout(viewport, size, wishMade, hasSlice = false) {
  const isDesktop = size.width >= 900
  const isShortScreen = size.height < 660

  if (isDesktop) {
    const scale = Math.min(0.95, viewport.width * 0.195, viewport.height * 0.146)
    const xOffset = hasSlice ? -0.18 * scale : 0
    const yOffset = wishMade ? 0.06 : 0.02
    return {
      position: [xOffset, yOffset, 0],
      scale,
    }
  }

  const widthCap = viewport.width * (hasSlice ? 0.232 : 0.255)
  const heightCap = viewport.height * (isShortScreen ? 0.106 : 0.124)
  const scale = Math.min(0.84, widthCap, heightCap)
  const xOffset = hasSlice ? -0.16 * scale : 0
  const yOffset = viewport.height * (isShortScreen ? 0.06 : 0.03)

  return {
    position: [xOffset, yOffset, 0],
    scale,
  }
}

/**
 * Computes responsive spread and card scale for the Day 3 Memory Constellation
 * so cards stay well-spaced on desktop and reachable on narrow mobile screens.
 */
export function getConstellationLayout(size) {
  const isMobile = size.width < 640
  const isTablet = size.width >= 640 && size.width < 1024

  if (isMobile) {
    return {
      spreadX: 0.48,
      spreadY: 0.76,
      spreadZ: 0.82,
      offsetY: -0.16,
      cardScale: 0.74,
      cameraDistance: 14.0,
    }
  }

  if (isTablet) {
    return {
      spreadX: 0.78,
      spreadY: 0.84,
      spreadZ: 0.92,
      offsetY: -0.18,
      cardScale: 0.84,
      cameraDistance: 12.6,
    }
  }

  return {
    spreadX: 1.0,
    spreadY: 0.88,
    spreadZ: 1.0,
    offsetY: -0.18,
    cardScale: 0.92,
    cameraDistance: 11.6,
  }
}

/**
 * Computes coordinated pixel & world dimensions for the Day 4 Love Letter scene
 * so the 3D envelope, unfolded 3D parchment sheet, and HTML reading layer align
 * cleanly across desktop, tablet, and narrow mobile viewports.
 */
export function getLetterLayout(viewport, size) {
  const isDesktop = size.width >= 900
  const isMobile = size.width < 768
  const cameraDist = 7.6
  const fovRad = (40 * Math.PI) / 180
  const worldH = 2 * cameraDist * Math.tan(fovRad * 0.5)
  const worldW = worldH * (size.width / Math.max(1, size.height))
  const pxPerUnit = size.height / worldH

  const sheetPxW = isDesktop
    ? Math.min(620, Math.round(size.width * 0.54))
    : Math.min(440, Math.max(280, size.width - 28))

  const sheetPxH = isDesktop
    ? Math.min(548, Math.max(380, size.height - 208))
    : Math.min(510, Math.max(300, size.height - 224))

  const sheetWorldW = sheetPxW / pxPerUnit
  const sheetWorldH = sheetPxH / pxPerUnit

  const envelopeScale = isDesktop
    ? Math.min(1.06, worldW * 0.14, worldH * 0.22)
    : Math.min(0.84, (worldW * 0.72) / 3.05, worldH * 0.2)

  const sheetOffsetX = isDesktop ? Math.min(0.36, worldW * 0.04) : 0
  // Match .letter-sheet-anchor top clearance padding (~20px desktop / ~24px mobile downward screen shift)
  const sheetOffsetY = (isDesktop ? -20 : -24) / pxPerUnit

  return {
    isDesktop,
    isMobile,
    worldW,
    worldH,
    pxPerUnit,
    sheetPxW,
    sheetPxH,
    sheetWorldW,
    sheetWorldH,
    sheetOffsetX,
    sheetOffsetY,
    sheetShiftPx: Math.round(sheetOffsetX * pxPerUnit),
    envelopeScale,
  }
}
