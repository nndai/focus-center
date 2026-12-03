// Linear 24-hour real-time sky, atmosphere, and pixel-art Sun/Moon renderer

export type RGB = [number, number, number];
export type RGBA = [number, number, number, number];

export interface CelestialBody {
  visible: boolean;
  x: number;
  y: number;
  altitude: number;
  alpha: number;
}

export interface SkyAtmosphere {
  hourFloat: number;
  phaseLabel: string;
  top: RGB;
  mid: RGB;
  horizon: RGB;
  hill: RGB;
  cloudLight: RGBA;
  cloudShadow: RGBA;
  tint: RGBA;
  pondBase: RGB;
  pondGlint: RGBA;
  starAlpha: number;
  fireflyAlpha: number;
  warmGlowAlpha: number;
  moonPhase: number; // 0 = New Moon, 0.5 = Full Moon, 1 = New Moon
  sun: CelestialBody;
  moon: CelestialBody;
}

interface SkyKeyframe {
  hour: number;
  top: RGB;
  mid: RGB;
  horizon: RGB;
  hill: RGB;
  cloudLight: RGBA;
  cloudShadow: RGBA;
  tint: RGBA;
  pondBase: RGB;
  pondGlint: RGBA;
  starAlpha: number;
  fireflyAlpha: number;
  warmGlowAlpha: number;
}

const SKY_KEYFRAMES: SkyKeyframe[] = [
  {
    hour: 0.0,
    top: [10, 16, 40],
    mid: [17, 27, 62],
    horizon: [26, 40, 82],
    hill: [16, 26, 52],
    cloudLight: [56, 72, 118, 0.35],
    cloudShadow: [32, 44, 82, 0.45],
    tint: [11, 18, 44, 0.36],
    pondBase: [24, 62, 102],
    pondGlint: [185, 215, 255, 0.38],
    starAlpha: 1.0,
    fireflyAlpha: 1.0,
    warmGlowAlpha: 0,
  },
  {
    hour: 4.25,
    top: [14, 21, 50],
    mid: [24, 34, 72],
    horizon: [46, 50, 96],
    hill: [22, 30, 58],
    cloudLight: [72, 82, 128, 0.38],
    cloudShadow: [42, 50, 88, 0.45],
    tint: [15, 22, 52, 0.31],
    pondBase: [28, 68, 108],
    pondGlint: [180, 204, 248, 0.34],
    starAlpha: 0.88,
    fireflyAlpha: 0.78,
    warmGlowAlpha: 0.08,
  },
  {
    hour: 5.15,
    top: [38, 46, 96],
    mid: [98, 74, 122],
    horizon: [218, 132, 130],
    hill: [46, 42, 74],
    cloudLight: [232, 164, 158, 0.62],
    cloudShadow: [136, 98, 138, 0.56],
    tint: [128, 84, 124, 0.16],
    pondBase: [46, 86, 128],
    pondGlint: [245, 182, 168, 0.45],
    starAlpha: 0.42,
    fireflyAlpha: 0.22,
    warmGlowAlpha: 0.65,
  },
  {
    hour: 5.85,
    top: [66, 100, 158],
    mid: [176, 136, 148],
    horizon: [255, 188, 116],
    hill: [66, 76, 90],
    cloudLight: [255, 214, 168, 0.78],
    cloudShadow: [188, 138, 138, 0.64],
    tint: [255, 168, 96, 0.12],
    pondBase: [52, 104, 142],
    pondGlint: [255, 214, 144, 0.54],
    starAlpha: 0.04,
    fireflyAlpha: 0,
    warmGlowAlpha: 0.95,
  },
  {
    hour: 6.75,
    top: [62, 138, 200],
    mid: [112, 178, 224],
    horizon: [218, 234, 220],
    hill: [54, 98, 86],
    cloudLight: [252, 246, 232, 0.8],
    cloudShadow: [188, 212, 226, 0.68],
    tint: [255, 226, 170, 0.05],
    pondBase: [44, 114, 156],
    pondGlint: [176, 230, 255, 0.48],
    starAlpha: 0,
    fireflyAlpha: 0,
    warmGlowAlpha: 0.32,
  },
  {
    hour: 9.5,
    top: [48, 124, 192],
    mid: [86, 162, 218],
    horizon: [156, 210, 236],
    hill: [46, 94, 78],
    cloudLight: [246, 251, 255, 0.82],
    cloudShadow: [186, 214, 236, 0.68],
    tint: [255, 255, 255, 0],
    pondBase: [42, 111, 151],
    pondGlint: [125, 207, 255, 0.46],
    starAlpha: 0,
    fireflyAlpha: 0,
    warmGlowAlpha: 0,
  },
  {
    hour: 12.5,
    top: [44, 116, 186],
    mid: [82, 158, 216],
    horizon: [148, 206, 236],
    hill: [44, 92, 74],
    cloudLight: [250, 253, 255, 0.84],
    cloudShadow: [190, 216, 238, 0.68],
    tint: [255, 250, 235, 0.02],
    pondBase: [42, 113, 155],
    pondGlint: [160, 224, 255, 0.5],
    starAlpha: 0,
    fireflyAlpha: 0,
    warmGlowAlpha: 0,
  },
  {
    hour: 15.5,
    top: [54, 120, 184],
    mid: [98, 158, 208],
    horizon: [192, 210, 218],
    hill: [48, 88, 72],
    cloudLight: [252, 244, 228, 0.8],
    cloudShadow: [192, 204, 218, 0.68],
    tint: [255, 212, 146, 0.04],
    pondBase: [44, 108, 148],
    pondGlint: [182, 218, 240, 0.46],
    starAlpha: 0,
    fireflyAlpha: 0,
    warmGlowAlpha: 0.12,
  },
  {
    hour: 17.0,
    top: [68, 92, 148],
    mid: [164, 122, 132],
    horizon: [250, 170, 96],
    hill: [62, 66, 74],
    cloudLight: [255, 206, 146, 0.78],
    cloudShadow: [176, 118, 124, 0.66],
    tint: [255, 152, 76, 0.11],
    pondBase: [54, 96, 132],
    pondGlint: [255, 198, 126, 0.52],
    starAlpha: 0,
    fireflyAlpha: 0,
    warmGlowAlpha: 0.78,
  },
  {
    hour: 18.0,
    top: [52, 46, 98],
    mid: [152, 74, 108],
    horizon: [248, 120, 76],
    hill: [46, 36, 60],
    cloudLight: [252, 162, 124, 0.72],
    cloudShadow: [132, 70, 96, 0.64],
    tint: [245, 110, 72, 0.16],
    pondBase: [48, 76, 118],
    pondGlint: [255, 154, 106, 0.52],
    starAlpha: 0.16,
    fireflyAlpha: 0.1,
    warmGlowAlpha: 1.0,
  },
  {
    hour: 18.85,
    top: [26, 30, 72],
    mid: [64, 46, 96],
    horizon: [148, 72, 106],
    hill: [26, 26, 54],
    cloudLight: [146, 96, 134, 0.54],
    cloudShadow: [74, 52, 92, 0.54],
    tint: [48, 34, 78, 0.26],
    pondBase: [32, 64, 104],
    pondGlint: [212, 148, 178, 0.42],
    starAlpha: 0.65,
    fireflyAlpha: 0.55,
    warmGlowAlpha: 0.45,
  },
  {
    hour: 19.75,
    top: [12, 18, 44],
    mid: [20, 30, 66],
    horizon: [32, 46, 88],
    hill: [18, 28, 54],
    cloudLight: [64, 78, 124, 0.38],
    cloudShadow: [36, 48, 86, 0.48],
    tint: [12, 19, 44, 0.35],
    pondBase: [26, 62, 102],
    pondGlint: [180, 212, 255, 0.38],
    starAlpha: 0.98,
    fireflyAlpha: 0.95,
    warmGlowAlpha: 0,
  },
  {
    hour: 24.0,
    top: [10, 16, 40],
    mid: [17, 27, 62],
    horizon: [26, 40, 82],
    hill: [16, 26, 52],
    cloudLight: [56, 72, 118, 0.35],
    cloudShadow: [32, 44, 82, 0.45],
    tint: [11, 18, 44, 0.36],
    pondBase: [24, 62, 102],
    pondGlint: [185, 215, 255, 0.38],
    starAlpha: 1.0,
    fireflyAlpha: 1.0,
    warmGlowAlpha: 0,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function lerpRgba(a: RGBA, b: RGBA, t: number): RGBA {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
    Number(lerp(a[3], b[3], t).toFixed(3)),
  ];
}

export function rgbCss(c: RGB): string {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export function rgbaCss(c: RGBA, alphaScale = 1): string {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, Math.min(1, c[3] * alphaScale))})`;
}

/**
 * Returns the Vietnamese time-of-day phase label for a 24h float hour.
 */
export function getTimePhaseLabel(hourFloat: number): string {
  const h = ((hourFloat % 24) + 24) % 24;
  if (h < 4.5) return "Đêm khuya";
  if (h < 5.5) return "Rạng sáng";
  if (h < 6.5) return "Bình minh";
  if (h < 8.5) return "Sáng sớm";
  if (h < 11.5) return "Buổi sáng";
  if (h < 14.0) return "Giữa trưa";
  if (h < 16.5) return "Buổi chiều";
  if (h < 17.6) return "Chiều tà";
  if (h < 18.6) return "Hoàng hôn";
  if (h < 19.5) return "Chạng vạng";
  return "Ban đêm";
}

const SYNODIC_MONTH_DAYS = 29.530588853;
const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

/**
 * Returns real-time lunar phase in [0, 1):
 * 0 = New Moon (Trăng non), 0.25 = First Quarter, 0.5 = Full Moon (Trăng tròn), 0.75 = Last Quarter.
 */
export function getMoonPhase(now: Date = new Date()): number {
  const days = (now.getTime() - REF_NEW_MOON_MS) / 86_400_000;
  const cycle = ((days % SYNODIC_MONTH_DAYS) + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS;
  return cycle / SYNODIC_MONTH_DAYS;
}

export function getMoonPhaseLabel(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.04 || p >= 0.96) return "Trăng non";
  if (p < 0.22) return "Trăng lưỡi liềm";
  if (p < 0.28) return "Trăng bán nguyệt";
  if (p < 0.46) return "Trăng khuyết đầu tháng";
  if (p < 0.54) return "Trăng tròn";
  if (p < 0.72) return "Trăng khuyết cuối tháng";
  if (p < 0.78) return "Trăng bán nguyệt";
  return "Trăng lưỡi liềm";
}

/**
 * Computes linearly interpolated sky colors, sun/moon arcs, and lunar phase for the given hour.
 */
export function getSkyAtmosphere(
  hourFloat: number,
  isRaining: boolean,
  width = 660,
  skyHeight = 30,
  now: Date = new Date()
): SkyAtmosphere {
  const h = ((hourFloat % 24) + 24) % 24;

  let k0 = SKY_KEYFRAMES[0];
  let k1 = SKY_KEYFRAMES[SKY_KEYFRAMES.length - 1];
  for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
    if (h >= SKY_KEYFRAMES[i].hour && h <= SKY_KEYFRAMES[i + 1].hour) {
      k0 = SKY_KEYFRAMES[i];
      k1 = SKY_KEYFRAMES[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, k1.hour - k0.hour);
  const t = Math.max(0, Math.min(1, (h - k0.hour) / span));

  let top = lerpRgb(k0.top, k1.top, t);
  let mid = lerpRgb(k0.mid, k1.mid, t);
  let horizon = lerpRgb(k0.horizon, k1.horizon, t);
  let hill = lerpRgb(k0.hill, k1.hill, t);
  let cloudLight = lerpRgba(k0.cloudLight, k1.cloudLight, t);
  let cloudShadow = lerpRgba(k0.cloudShadow, k1.cloudShadow, t);
  const tint = lerpRgba(k0.tint, k1.tint, t);
  let pondBase = lerpRgb(k0.pondBase, k1.pondBase, t);
  let pondGlint = lerpRgba(k0.pondGlint, k1.pondGlint, t);
  let starAlpha = lerp(k0.starAlpha, k1.starAlpha, t);
  let fireflyAlpha = lerp(k0.fireflyAlpha, k1.fireflyAlpha, t);
  let warmGlowAlpha = lerp(k0.warmGlowAlpha, k1.warmGlowAlpha, t);

  if (isRaining) {
    const nightWeight = starAlpha;
    const rainTop = lerpRgb([54, 72, 92], [18, 25, 42], nightWeight);
    const rainMid = lerpRgb([72, 92, 114], [24, 34, 56], nightWeight);
    const rainHorizon = lerpRgb([96, 116, 136], [32, 44, 68], nightWeight);
    const rainHill = lerpRgb([46, 62, 74], [18, 26, 44], nightWeight);
    top = lerpRgb(top, rainTop, 0.52);
    mid = lerpRgb(mid, rainMid, 0.52);
    horizon = lerpRgb(horizon, rainHorizon, 0.52);
    hill = lerpRgb(hill, rainHill, 0.52);
    cloudLight = lerpRgba(cloudLight, [142, 158, 178, 0.72], 0.6);
    cloudShadow = lerpRgba(cloudShadow, [78, 92, 112, 0.78], 0.6);
    pondBase = lerpRgb(pondBase, [38, 76, 102], 0.45);
    pondGlint = lerpRgba(pondGlint, [130, 168, 196, 0.3], 0.6);
    starAlpha *= 0.15;
    fireflyAlpha *= 0.15;
    warmGlowAlpha *= 0.35;
  }

  // Sun arc: 5.3 -> 18.6 (13.3 hours)
  let sun: CelestialBody = {
    visible: false,
    x: 0,
    y: skyHeight + 10,
    altitude: 0,
    alpha: 0,
  };
  if (h >= 5.3 && h <= 18.6) {
    const sunP = (h - 5.3) / 13.3;
    const sunAlt = Math.sin(sunP * Math.PI);
    sun = {
      visible: true,
      x: 48 + sunP * (width - 96),
      y: skyHeight + 1 - sunAlt * (skyHeight - 8),
      altitude: sunAlt,
      alpha: Math.min(1, sunAlt * 4) * (isRaining ? 0.3 : 1),
    };
  }

  // Moon arc: 18.3 -> 24/0 -> 5.7 (11.4 hours)
  const moonSpan = 11.4;
  const nightElapsed =
    h >= 18.3 ? h - 18.3 : h < 5.7 ? h + (24 - 18.3) : -1;
  let moon: CelestialBody = {
    visible: false,
    x: 0,
    y: skyHeight + 10,
    altitude: 0,
    alpha: 0,
  };
  if (nightElapsed >= 0 && nightElapsed <= moonSpan) {
    const moonP = nightElapsed / moonSpan;
    const moonAlt = Math.sin(moonP * Math.PI);
    moon = {
      visible: true,
      x: 54 + moonP * (width - 108),
      y: skyHeight + 1 - moonAlt * (skyHeight - 9),
      altitude: moonAlt,
      alpha: Math.min(1, moonAlt * 3.8) * (isRaining ? 0.35 : 1),
    };
  }

  return {
    hourFloat: h,
    phaseLabel: getTimePhaseLabel(h),
    top,
    mid,
    horizon,
    hill,
    cloudLight,
    cloudShadow,
    tint,
    pondBase,
    pondGlint,
    starAlpha,
    fireflyAlpha,
    warmGlowAlpha,
    moonPhase: getMoonPhase(now),
    sun,
    moon,
  };
}

const MOON_CRATERS = new Set(["-2,-1", "1,2", "-1,2", "2,-2", "0,-3"]);

function drawPixelSun(
  ctx: CanvasRenderingContext2D,
  sun: CelestialBody,
  t: number
) {
  if (!sun.visible || sun.alpha <= 0.02) return;
  const sx = Math.round(sun.x);
  const sy = Math.round(sun.y);
  const alt = sun.altitude;

  ctx.save();
  ctx.globalAlpha = sun.alpha;

  // Outer atmospheric halo
  const haloColor = lerpRgb([255, 130, 72], [255, 234, 148], alt);
  const outer = ctx.createRadialGradient(sx, sy, 2, sx, sy, 32);
  outer.addColorStop(0, `rgba(${haloColor[0]}, ${haloColor[1]}, ${haloColor[2]}, 0.42)`);
  outer.addColorStop(0.45, `rgba(${haloColor[0]}, ${haloColor[1]}, ${haloColor[2]}, 0.16)`);
  outer.addColorStop(1, `rgba(${haloColor[0]}, ${haloColor[1]}, ${haloColor[2]}, 0)`);
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(sx, sy, 32, 0, Math.PI * 2);
  ctx.fill();

  // Inner corona
  const corona = ctx.createRadialGradient(sx, sy, 1, sx, sy, 13);
  corona.addColorStop(0, "rgba(255, 252, 224, 0.72)");
  corona.addColorStop(0.55, `rgba(${haloColor[0]}, ${haloColor[1]}, ${haloColor[2]}, 0.34)`);
  corona.addColorStop(1, `rgba(${haloColor[0]}, ${haloColor[1]}, ${haloColor[2]}, 0)`);
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(sx, sy, 13, 0, Math.PI * 2);
  ctx.fill();

  // 8 shimmering pixel rays
  const rim = lerpRgb([255, 146, 74], [255, 212, 102], alt);
  const body = lerpRgb([255, 204, 116], [255, 240, 166], alt);
  const shimmer = Math.sin(t * 2.4) > 0 ? 1 : 0;

  ctx.fillStyle = `rgba(${body[0]}, ${body[1]}, ${body[2]}, 0.85)`;
  // Cardinal 2px ticks
  ctx.fillRect(sx, sy - 6 - shimmer, 1, 2);
  ctx.fillRect(sx, sy + 5 + shimmer, 1, 2);
  ctx.fillRect(sx - 6 - shimmer, sy, 2, 1);
  ctx.fillRect(sx + 5 + shimmer, sy, 2, 1);
  // Diagonal 1px ticks
  const dOff = 4 + (1 - shimmer);
  ctx.fillRect(sx - dOff, sy - dOff, 1, 1);
  ctx.fillRect(sx + dOff, sy - dOff, 1, 1);
  ctx.fillRect(sx - dOff, sy + dOff, 1, 1);
  ctx.fillRect(sx + dOff, sy + dOff, 1, 1);

  // Crisp 9x9 pixel-rounded sun disc
  ctx.fillStyle = rgbCss(rim);
  ctx.fillRect(sx - 2, sy - 4, 5, 9);
  ctx.fillRect(sx - 4, sy - 2, 9, 5);
  ctx.fillRect(sx - 3, sy - 3, 7, 7);

  ctx.fillStyle = rgbCss(body);
  ctx.fillRect(sx - 2, sy - 3, 5, 7);
  ctx.fillRect(sx - 3, sy - 2, 7, 5);

  ctx.fillStyle = "#FFFDF0";
  ctx.fillRect(sx - 1, sy - 1, 3, 3);

  ctx.restore();
}

/**
 * Renders the 11x11 pixel-art Moon shaded by real-time lunar phase.
 */
function drawPixelMoon(
  ctx: CanvasRenderingContext2D,
  moon: CelestialBody,
  moonPhase: number,
  starAlpha: number,
  t: number
) {
  if (!moon.visible || moon.alpha <= 0.02) return;
  const mx = Math.round(moon.x);
  const my = Math.round(moon.y);
  const theta = moonPhase * Math.PI * 2;
  const sx = Math.sin(theta);
  const sz = -Math.cos(theta);
  const illumination = (1 - Math.cos(theta)) / 2; // 0 (new) -> 1 (full)
  const glowScale = 0.35 + illumination * 0.65;

  ctx.save();
  ctx.globalAlpha = moon.alpha;

  // Silvery-blue outer atmospheric halo (scales with lunar illumination)
  const outer = ctx.createRadialGradient(mx, my, 2, mx, my, 30);
  outer.addColorStop(0, `rgba(190, 218, 255, ${0.3 * glowScale})`);
  outer.addColorStop(0.5, `rgba(125, 168, 240, ${0.1 * glowScale})`);
  outer.addColorStop(1, "rgba(125, 168, 240, 0)");
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(mx, my, 30, 0, Math.PI * 2);
  ctx.fill();

  // Soft pearl inner glow
  const inner = ctx.createRadialGradient(mx, my, 1, mx, my, 11);
  inner.addColorStop(0, `rgba(255, 252, 232, ${0.44 * glowScale})`);
  inner.addColorStop(0.6, `rgba(210, 228, 255, ${0.15 * glowScale})`);
  inner.addColorStop(1, "rgba(210, 228, 255, 0)");
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(mx, my, 11, 0, Math.PI * 2);
  ctx.fill();

  // Dynamic 11x11 pixel-art moon sphere with real-time waxing/full/waning phase
  const r = 5.1;
  for (let dy = -5; dy <= 5; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      const dist2 = dx * dx + dy * dy;
      if (dist2 > 26.5) continue;
      const nx = dx / r;
      const ny = dy / r;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const illum = nx * sx + nz * sz;

      if (illum <= -0.05) {
        ctx.fillStyle = "rgba(96, 128, 184, 0.25)";
      } else if (illum < 0.18) {
        ctx.fillStyle = "#D9C79E";
      } else if (MOON_CRATERS.has(`${dx},${dy}`)) {
        ctx.fillStyle = "#C9B78E";
      } else if (illum > 0.72 || dist2 >= 18) {
        ctx.fillStyle = "#FFFDF2";
      } else {
        ctx.fillStyle = "#F5E8C4";
      }
      ctx.fillRect(mx + dx, my + dy, 1, 1);
    }
  }

  // Companion sparkle stars near moon
  if (starAlpha > 0.4) {
    const pulse = Math.sin(t * 2.6) > 0 ? 0.9 : 0.45;
    ctx.fillStyle = `rgba(255, 250, 224, ${pulse})`;
    ctx.fillRect(mx - 10, my - 4, 1, 1);
    ctx.fillRect(mx + 9, my + 2, 1, 1);
  }

  ctx.restore();
}

/**
 * Draws the 24h sky strip (gradient, horizon bloom, stars, Sun, Moon, hills, and clouds).
 */
export function drawFarmSky(
  ctx: CanvasRenderingContext2D,
  width: number,
  skyHeight: number,
  sky: SkyAtmosphere,
  isRaining: boolean,
  t: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, skyHeight);
  ctx.clip();

  // 1. 3-stop vertical sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, skyHeight);
  grad.addColorStop(0, rgbCss(sky.top));
  grad.addColorStop(0.58, rgbCss(sky.mid));
  grad.addColorStop(1, rgbCss(sky.horizon));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, skyHeight);

  // 2. Sunrise / Sunset horizon bloom
  if (sky.warmGlowAlpha > 0.02 && sky.sun.visible) {
    ctx.save();
    ctx.translate(sky.sun.x, skyHeight);
    ctx.scale(2.4, 1);
    const bloom = ctx.createRadialGradient(0, 0, 2, 0, 0, 62);
    bloom.addColorStop(0, `rgba(255, 192, 118, ${0.42 * sky.warmGlowAlpha})`);
    bloom.addColorStop(0.45, `rgba(255, 134, 96, ${0.2 * sky.warmGlowAlpha})`);
    bloom.addColorStop(1, "rgba(255, 134, 96, 0)");
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Twinkling multi-size stars
  if (sky.starAlpha > 0.02) {
    for (let i = 0; i < 26; i++) {
      const sx = (i * 41 + 17) % width;
      const sy = 2 + ((i * 13) % 21);
      const twinkle = 0.55 + (Math.sin(t * 2.2 + i * 1.3) + 1) * 0.22;
      const a = Math.min(1, sky.starAlpha * twinkle);
      ctx.fillStyle =
        i % 3 === 0
          ? `rgba(205, 228, 255, ${a})`
          : `rgba(255, 248, 224, ${a})`;
      if (i % 5 === 0) {
        // 3px cross sparkle
        ctx.fillRect(sx, sy - 1, 1, 3);
        ctx.fillRect(sx - 1, sy, 3, 1);
      } else {
        ctx.fillRect(sx, sy, 1, 1);
      }
    }
  }

  // 4 & 5. Pixel-art Sun & Moon
  drawPixelSun(ctx, sky.sun, t);
  drawPixelMoon(ctx, sky.moon, sky.moonPhase, sky.starAlpha, t);

  // 6. Soft pixel rolling hills silhouette along y = 22..30
  ctx.fillStyle = rgbCss(sky.hill);
  for (let hx = 0; hx < width; hx += 4) {
    const wave =
      Math.sin(hx * 0.018) * 2.8 +
      Math.cos(hx * 0.043 + 1.2) * 1.7 +
      Math.sin(hx * 0.008) * 1.4;
    const hillTop = Math.round(24 - wave);
    ctx.fillRect(hx, hillTop, 4, skyHeight - hillTop);
  }
  // Thin 1px backlit rim highlight along ridge when sun or moon is visible
  const activeBody = sky.sun.visible
    ? sky.sun
    : sky.moon.visible
    ? sky.moon
    : null;
  if (activeBody && activeBody.alpha > 0.08 && !isRaining) {
    ctx.fillStyle = sky.sun.visible
      ? `rgba(255, 214, 152, ${0.28 * activeBody.alpha})`
      : `rgba(182, 212, 255, ${0.22 * activeBody.alpha})`;
    for (let hx = 0; hx < width; hx += 4) {
      if (Math.abs(hx - activeBody.x) > 150) continue;
      const wave =
        Math.sin(hx * 0.018) * 2.8 +
        Math.cos(hx * 0.043 + 1.2) * 1.7 +
        Math.sin(hx * 0.008) * 1.4;
      const hillTop = Math.round(24 - wave);
      ctx.fillRect(hx, hillTop, 4, 1);
    }
  }

  // 7. 2-tone drifting pixel clouds
  for (let i = 0; i < 5; i++) {
    const speed = 5 + (i % 2) * 2.5;
    const cx = Math.round(((i * 155 + t * speed) % (width + 80)) - 44);
    const cy = 6 + (i % 3) * 5;
    const cw = 26 + (i % 2) * 8;

    ctx.fillStyle = rgbaCss(sky.cloudShadow);
    ctx.fillRect(cx, cy + 2, cw, 4);
    ctx.fillRect(cx + 4, cy, cw - 8, 3);

    ctx.fillStyle = rgbaCss(sky.cloudLight);
    ctx.fillRect(cx + 2, cy + 1, cw - 4, 2);
    ctx.fillRect(cx + 6, cy - 2, cw - 14, 3);
  }

  ctx.restore();
}

/**
 * Applies the global atmospheric tint and renders night fireflies.
 */
export function drawSkyAtmosphereOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sky: SkyAtmosphere,
  isRaining: boolean,
  t: number,
  fireflies: Array<{ baseX: number; baseY: number; phase: number }>
) {
  if (sky.tint[3] > 0.005) {
    ctx.fillStyle = rgbaCss(sky.tint);
    ctx.fillRect(0, 0, width, height);
  }

  if (sky.fireflyAlpha > 0.02 && !isRaining) {
    for (const ff of fireflies) {
      const fx = Math.round(ff.baseX + Math.sin(t * 1.4 + ff.phase) * 18);
      const fy = Math.round(ff.baseY + Math.cos(t * 1.8 + ff.phase) * 10);
      const pulse = 0.4 + (Math.sin(t * 3.5 + ff.phase) + 1) * 0.3;
      const alpha = pulse * sky.fireflyAlpha;
      ctx.fillStyle = `rgba(185, 242, 124, ${alpha * 0.32})`;
      ctx.fillRect(fx - 1, fy - 1, 4, 4);
      ctx.fillStyle = `rgba(220, 255, 160, ${alpha})`;
      ctx.fillRect(fx, fy, 2, 2);
    }
  }
}
