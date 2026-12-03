// High-detail Hi-Bit Pixel Art sprites (5 distinct house architectures, 8-stage dense crops, lantern Milo)

import { ALL_CROPS, CROP_CONFIG } from "@/lib/farm-engine";
import type { CropStageIndex, CropType, FarmEgg } from "@/lib/types";

export type { CropType };
export const CROP_TYPES: CropType[] = ALL_CROPS;
export const CROP_LABELS: Record<CropType, string> = {
  wheat: CROP_CONFIG.wheat.label,
  carrot: CROP_CONFIG.carrot.label,
  tomato: CROP_CONFIG.tomato.label,
  strawberry: CROP_CONFIG.strawberry.label,
  sunflower: CROP_CONFIG.sunflower.label,
  pumpkin: CROP_CONFIG.pumpkin.label,
};

type Palette = Record<string, string>;

function renderPixelGrid(
  grid: string[],
  palette: Palette,
  pixelSize = 1
): HTMLCanvasElement {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const c = document.createElement("canvas");
  c.width = w * pixelSize;
  c.height = h * pixelSize;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y++) {
    const row = grid[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === "." || ch === " ") continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize);
    }
  }
  return c;
}

const FARMER_PALETTE: Palette = {
  X: "#161925",
  H: "#F3CE7A",
  h: "#D9A44E",
  d: "#A67532",
  R: "#D64550",
  r: "#9E2A35",
  S: "#FAD3B0",
  s: "#E0AE84",
  P: "#F29CA3",
  E: "#1B202E",
  W: "#FFFFFF",
  B: "#5C9CE6",
  b: "#3B72B8",
  O: "#2E4A7D",
  o: "#1E3259",
  G: "#F7C948",
  K: "#6B442E",
  k: "#452A1B",
  C: "#7DCFFF",
  c: "#4A90B8",
  L: "#FFE082",
  l: "#FFA94D",
};

const FARMER_IDLE = [
  "........XXXXXXXX........",
  "......XXHHHHHHHHXX......",
  ".....XHHhHHHHHHhHHX.....",
  "....XHHhhhhhhhhhhHHX....",
  "...XRRRRRRRRRRRRRRRRX...",
  ".XXddrrrrrrrrrrrrrrddXX.",
  "XHHhhhhddddddddddhhhhHHX",
  ".XXXXXXdSSSSSSSSdXXXXXX.",
  ".....XXSSSSSSSSSSXX.....",
  ".....XSSWEsSSsEWSSX.....",
  ".....XSSPEsSSsEPSSX.....",
  ".....XXsSSSSSSSSsXX.....",
  "......XXssssssssXX......",
  ".....XXBBXOOOOXBBXX.....",
  "....XBBBBXGOOGXBBBBX....",
  "...XBBbBBXOOOOXBBbBBX...",
  "...XbbXBBXOOOOXBBXbbX...",
  "...XSSXbbXOOOOXbbXSSX...",
  "...XssX..XOOoOX..XssX...",
  "....XX...XOOOOX...XX....",
  ".........XOOoOX.........",
  "........XOOXXOOX........",
  "........XOoXXoOX........",
  "........XOOXXOOX........",
  "........XKKXXKKX........",
  ".......XKKkXXkKKX.......",
  ".......XXXX..XXXX.......",
];

const FARMER_WALK_1 = [
  "........XXXXXXXX........",
  "......XXHHHHHHHHXX......",
  ".....XHHhHHHHHHhHHX.....",
  "....XHHhhhhhhhhhhHHX....",
  "...XRRRRRRRRRRRRRRRRX...",
  ".XXddrrrrrrrrrrrrrrddXX.",
  "XHHhhhhddddddddddhhhhHHX",
  ".XXXXXXdSSSSSSSSdXXXXXX.",
  ".....XXSSSSSSSSSSXX.....",
  ".....XSSWEsSSsEWSSX.....",
  ".....XSSPEsSSsEPSSX.....",
  ".....XXsSSSSSSSSsXX.....",
  "......XXssssssssXX......",
  ".....XXBBXOOOOXBBXX.....",
  "....XBBBBXGOOGXBBBBX....",
  "...XSSbBBXOOOOXBBbBBX...",
  "...XssXBBXOOOOXBBXbbX...",
  "....XX.bbXOOOOXbbXSSX...",
  ".........XOOoOX..XssX...",
  "........XOOOOOOX..XX....",
  ".......XOOoXXOOX........",
  "......XOOX..XOOX........",
  "......XKKX...XoOX.......",
  ".....XKKkX...XOOX.......",
  ".....XXXX....XKKX.......",
  ".............XKKkX......",
  ".............XXXXX......",
];

const FARMER_WALK_2 = [
  "........XXXXXXXX........",
  "......XXHHHHHHHHXX......",
  ".....XHHhHHHHHHhHHX.....",
  "....XHHhhhhhhhhhhHHX....",
  "...XRRRRRRRRRRRRRRRRX...",
  ".XXddrrrrrrrrrrrrrrddXX.",
  "XHHhhhhddddddddddhhhhHHX",
  ".XXXXXXdSSSSSSSSdXXXXXX.",
  ".....XXSSSSSSSSSSXX.....",
  ".....XSSWEsSSsEWSSX.....",
  ".....XSSPEsSSsEPSSX.....",
  ".....XXsSSSSSSSSsXX.....",
  "......XXssssssssXX......",
  ".....XXBBXOOOOXBBXX.....",
  "....XBBBBXGOOGXBBBBX....",
  "...XBBbBBXOOOOXBBbSSX...",
  "...XbbXBBXOOOOXBBXssX...",
  "...XSSXbbXOOOOXbb.XX....",
  "...XssX..XOOoOX.........",
  "....XX..XOOOOOOX........",
  "........XOOXXoOOX.......",
  "........XOOX..XOOX......",
  ".......XOoX...XKKX......",
  ".......XOOX...XkKKX.....",
  ".......XKKX....XXXX.....",
  "......XkKKX.............",
  "......XXXXX.............",
];

const FARMER_WATER = [
  "........XXXXXXXX............",
  "......XXHHHHHHHHXX..........",
  ".....XHHhHHHHHHhHHX.........",
  "....XHHhhhhhhhhhhHHX........",
  "...XRRRRRRRRRRRRRRRRX.......",
  ".XXddrrrrrrrrrrrrrrddXX.....",
  "XHHhhhhddddddddddhhhhHHX....",
  ".XXXXXXdSSSSSSSSdXXXXXX.....",
  ".....XXSSSSSSSSSSXX.........",
  ".....XSSWEsSSsEWSSX.........",
  ".....XSSPEsSSsEPSSX.........",
  ".....XXsSSSSSSSSsXX.........",
  "......XXssssssssXX..........",
  ".....XXBBXOOOOXBBXX....XXX..",
  "....XBBBBXGOOGXBBBBX..XCCCX.",
  "...XBBbBBXOOOOXBBbSSXXCcCCX.",
  "...XbbXBBXOOOOXBBXssXCccCCXX",
  "...XSSXbbXOOOOXbbX..XCCCCcCX",
  "...XssX..XOOoOX.....XcccccXX",
  "....XX...XOOOOX......XXXXX..",
  ".........XOOoOX.............",
  "........XOOXXOOX............",
  "........XOoXXoOX............",
  "........XOOXXOOX............",
  "........XKKXXKKX............",
  ".......XKKkXXkKKX...........",
  ".......XXXX..XXXX...........",
];

// 28x28 Milo holding a glowing evening lantern
const FARMER_LANTERN = [
  "........XXXXXXXX............",
  "......XXHHHHHHHHXX..........",
  ".....XHHhHHHHHHhHHX.........",
  "....XHHhhhhhhhhhhHHX........",
  "...XRRRRRRRRRRRRRRRRX.......",
  ".XXddrrrrrrrrrrrrrrddXX.....",
  "XHHhhhhddddddddddhhhhHHX....",
  ".XXXXXXdSSSSSSSSdXXXXXX.....",
  ".....XXSSSSSSSSSSXX.........",
  ".....XSSWEsSSsEWSSX.........",
  ".....XSSPEsSSsEPSSX.........",
  ".....XXsSSSSSSSSsXX.........",
  "......XXssssssssXX..........",
  ".....XXBBXOOOOXBBXX.........",
  "....XBBBBXGOOGXBBBBX........",
  "...XBBbBBXOOOOXBBbSSX..XXX..",
  "...XbbXBBXOOOOXBBXssXX.XFX..",
  "...XSSXbbXOOOOXbbX..X.XLLLX.",
  "...XssX..XOOoOX.......XLlLX.",
  "....XX...XOOOOX.......XLLLX.",
  ".........XOOoOX........XXX..",
  "........XOOXXOOX............",
  "........XOoXXoOX............",
  "........XOOXXOOX............",
  "........XKKXXKKX............",
  ".......XKKkXXkKKX...........",
  ".......XXXX..XXXX...........",
];

const TREE_PALETTE: Palette = {
  X: "#17261E",
  H: "#6BCB77",
  L: "#4EA85B",
  l: "#357D44",
  d: "#225431",
  T: "#825539",
  t: "#5E3B25",
  k: "#3E2617",
};

const TREE_GRID = [
  "..........XXXXXXXX..........",
  ".......XXXHHHHHHHHXXX.......",
  ".....XXHHHLHHHHHLHHHHXX.....",
  "....XHHLLLLHLLLLHHLLLLHX....",
  "...XHLLLHHLLLLLLLLHLLLLHX...",
  "..XHHLLLHLLLLllLLLLLLHLLHX..",
  "..XLLLLLLLLLllllLLLLLLLLLX..",
  ".XHLLllLLLLLllllLLLLllLLLHX.",
  ".XLLllllLLLLLllLLLLllllLLLX.",
  ".XLLllllllLLLLLLLLllllllLLX.",
  ".XlllLLLLllLLLLLLllLLLLlllX.",
  ".XllLLLLLlllLLLLlllLLLLLllX.",
  "..XlllllllLLllllLLlllllllX..",
  "..XddllllllLllllLllllllddX..",
  "...XdddlllllllllllllldddX...",
  "....XXddddlllllllllddddXX...",
  "......XXXddddddddddXXX......",
  ".........XXXddddXXX.........",
  "..........XXkTTtXX..........",
  "...........XkTTtX...........",
  "...........XkTTtX...........",
  "...........XkTTtX...........",
  "...........XkTTtX...........",
  "...........XkTTtX...........",
  "..........XXkTTtXX..........",
  ".........XkTTtTTtkX.........",
  "........XXkkkttkkkXX........",
  "........XXXXXXXXXXXX........",
];

const CHICKEN_PALETTE: Palette = {
  X: "#1B202E",
  W: "#F8FAFC",
  w: "#CBD5E1",
  R: "#F7768E",
  Y: "#F7C948",
};

const CHICKEN_1 = [
  "....XX......",
  "...XRRX.....",
  "..XWWWWX....",
  ".XXWXWWX....",
  "XYYWWWWXXX..",
  ".XXWWWWWWWX.",
  "..XWWwwWWWX.",
  "...XwwwwWX..",
  "....XXXXX...",
  "....XY.XY...",
];

const CHICKEN_2 = [
  "....XX......",
  "...XRRX.....",
  "..XWWWWX....",
  ".XXWXWWX....",
  "XYYWWWWXXX..",
  ".XXWWWWWWWX.",
  "..XWWwwWWWX.",
  "...XwwwwWX..",
  "....XXXXX...",
  "...XY...XY..",
];

const DUCK_PALETTE: Palette = {
  X: "#1B202E",
  W: "#F8FAFC",
  w: "#CBD5E1",
  Y: "#F7C948",
  y: "#D9A44E",
  O: "#FF9E64",
  G: "#357D44",
};

const CHICK_GRID = [
  "..XXX..",
  ".XYYYX.",
  "XYXYOOX",
  ".XYYyX.",
  "..XXX..",
  "..X.X..",
];

const DUCK_GRID = [
  ".....XXXX...",
  "....XGGGGX..",
  "...XGGXGOOX.",
  "....XWWWWX..",
  "..XXXWWWWXX.",
  ".XWWWWwWWWWX",
  ".XwwWWWWwwX.",
  "..XXXXXXXX..",
];

const DUCKLING_GRID = [
  "...XXX..",
  "..XYYOX.",
  ".XYYYYX.",
  ".XyyYYX.",
  "..XXXX..",
];

const EGG_GRID = [
  "..XXX..",
  ".XWWWX.",
  "XWWwWWX",
  "XWwwwWX",
  ".XwwwX.",
  "..XXX..",
];

const HEART_GRID = [
  "..XXX...XXX..",
  ".XRRRX.XRRRX.",
  "XRRRRRXRRRRRX",
  "XRRWWRRRRRRRX",
  "XRRWRRRRRRRRX",
  ".XRRRRRRRRRX.",
  "..XRRRRRRRX..",
  "...XRRRRRX...",
  "....XRRRX....",
  ".....XRX.....",
  "......X......",
];

export interface FarmSpriteSheet {
  farmerIdle: HTMLCanvasElement;
  farmerWalk1: HTMLCanvasElement;
  farmerWalk2: HTMLCanvasElement;
  farmerWater: HTMLCanvasElement;
  farmerLantern: HTMLCanvasElement;
  tree: HTMLCanvasElement;
  chicken1: HTMLCanvasElement;
  chicken2: HTMLCanvasElement;
  chick: HTMLCanvasElement;
  duck: HTMLCanvasElement;
  duckling: HTMLCanvasElement;
  egg: HTMLCanvasElement;
  heart: HTMLCanvasElement;
}

let cachedSheet: FarmSpriteSheet | null = null;

/**
 * Builds and caches offscreen pixel-art sprites for Milo, animals, trees, and icons.
 */
export function getFarmSpriteSheet(): FarmSpriteSheet {
  if (cachedSheet) return cachedSheet;
  cachedSheet = {
    farmerIdle: renderPixelGrid(FARMER_IDLE, FARMER_PALETTE, 1),
    farmerWalk1: renderPixelGrid(FARMER_WALK_1, FARMER_PALETTE, 1),
    farmerWalk2: renderPixelGrid(FARMER_WALK_2, FARMER_PALETTE, 1),
    farmerWater: renderPixelGrid(FARMER_WATER, FARMER_PALETTE, 1),
    farmerLantern: renderPixelGrid(
      FARMER_LANTERN,
      { ...FARMER_PALETTE, F: "#825539" },
      1
    ),
    tree: renderPixelGrid(TREE_GRID, TREE_PALETTE, 1),
    chicken1: renderPixelGrid(CHICKEN_1, CHICKEN_PALETTE, 1),
    chicken2: renderPixelGrid(CHICKEN_2, CHICKEN_PALETTE, 1),
    chick: renderPixelGrid(CHICK_GRID, DUCK_PALETTE, 1),
    duck: renderPixelGrid(DUCK_GRID, DUCK_PALETTE, 1),
    duckling: renderPixelGrid(DUCKLING_GRID, DUCK_PALETTE, 1),
    egg: renderPixelGrid(
      EGG_GRID,
      { X: "#4A3B32", W: "#FFF8EB", w: "#E6D5B8" },
      1
    ),
    heart: renderPixelGrid(
      HEART_GRID,
      { X: "#4A1525", R: "#F7768E", W: "#FFD6DF" },
      1
    ),
  };
  return cachedSheet;
}

// 8 dense plant positions (2 rows x 4 clusters) inside each 64x34 plot
const DENSE_OFFSETS = [
  { ox: -21, oy: -5 },
  { ox: -7, oy: -6 },
  { ox: 7, oy: -5 },
  { ox: 21, oy: -6 },
  { ox: -20, oy: 6 },
  { ox: -6, oy: 7 },
  { ox: 8, oy: 6 },
  { ox: 22, oy: 7 },
];

/**
 * Draws dense 8-plant clusters across all 8 distinct growth stages (0..7)
 * with subtle animation and species-specific flowering/fruiting.
 */
export function drawPixelCrop(
  ctx: CanvasRenderingContext2D,
  crop: string,
  stage: "empty" | "planted" | "watered" | "ready",
  growthStage: CropStageIndex,
  x: number,
  y: number,
  t: number
) {
  if (stage === "empty") return;

  const effStage: CropStageIndex =
    stage === "ready" ? 7 : stage === "planted" ? 0 : growthStage;

  for (let i = 0; i < DENSE_OFFSETS.length; i++) {
    const off = DENSE_OFFSETS[i];
    const cx = Math.round(x + off.ox);
    const cy = Math.round(y + off.oy);
    const sway = Math.round(Math.sin(t * 2.5 + i * 0.7) * (effStage >= 2 ? 1 : 0));

    // Stage 0: Newly planted seed mounds
    if (effStage === 0) {
      ctx.fillStyle = "#3B2316";
      ctx.fillRect(cx - 2, cy, 4, 2);
      ctx.fillStyle = "#D9A44E";
      ctx.fillRect(cx - 1, cy - 1, 2, 1);
      continue;
    }

    // Stage 1: Tiny 2-leaf sprout (Mầm)
    if (effStage === 1) {
      ctx.fillStyle = "#357D44";
      ctx.fillRect(cx, cy - 2, 1, 3);
      ctx.fillStyle = "#8CE08A";
      ctx.fillRect(cx - 2, cy - 3, 2, 1);
      ctx.fillRect(cx + 1, cy - 3, 2, 1);
      continue;
    }

    // Stage 2: Young seedling / Mạ
    if (effStage === 2) {
      ctx.fillStyle = "#2E7D44";
      ctx.fillRect(cx, cy - 4, 1, 5);
      ctx.fillStyle = "#6BCB77";
      ctx.fillRect(cx - 2 + sway, cy - 5, 2, 2);
      ctx.fillRect(cx + 1 + sway, cy - 4, 2, 2);
      continue;
    }

    // Stage 3: Growing taller (Lớn hơn một tí)
    if (effStage === 3) {
      ctx.fillStyle = "#225431";
      ctx.fillRect(cx - 1, cy - 6, 2, 7);
      ctx.fillStyle = "#4EA85B";
      ctx.fillRect(cx - 3 + sway, cy - 6, 6, 3);
      ctx.fillStyle = "#8CE08A";
      ctx.fillRect(cx - 2 + sway, cy - 7, 4, 2);
      continue;
    }

    // Stage 4: Mature bushy foliage (Trưởng thành)
    if (effStage === 4) {
      ctx.fillStyle = "#1E4D2B";
      ctx.fillRect(cx - 3, cy - 7, 6, 8);
      ctx.fillStyle = "#357D44";
      ctx.fillRect(cx - 3 + sway, cy - 8, 6, 6);
      ctx.fillStyle = "#6BCB77";
      ctx.fillRect(cx - 2 + sway, cy - 9, 4, 3);
      continue;
    }

    // Stage 5: Flowering (Ra hoa)
    if (effStage === 5) {
      ctx.fillStyle = "#225431";
      ctx.fillRect(cx - 3, cy - 8, 6, 8);
      ctx.fillStyle = "#4EA85B";
      ctx.fillRect(cx - 3 + sway, cy - 9, 6, 6);
      // Crop-specific blossom
      const flowerCol =
        crop === "strawberry"
          ? "#F8FAFC"
          : crop === "wheat"
          ? "#C6E59B"
          : "#FFE082";
      ctx.fillStyle = flowerCol;
      ctx.fillRect(cx - 2 + sway, cy - 10, 2, 2);
      ctx.fillRect(cx + 1 + sway, cy - 8, 2, 2);
      continue;
    }

    // Stage 6: Green young fruit / ear (Đậu quả)
    if (effStage === 6) {
      ctx.fillStyle = "#1E4D2B";
      ctx.fillRect(cx - 3, cy - 8, 6, 9);
      ctx.fillStyle = "#4EA85B";
      ctx.fillRect(cx - 3 + sway, cy - 9, 6, 6);
      ctx.fillStyle = crop === "wheat" ? "#B5D96D" : "#9AE66E";
      ctx.fillRect(cx - 2 + sway, cy - 5, 3, 3);
      ctx.fillRect(cx + 1 + sway, cy - 7, 2, 3);
      continue;
    }

    // Stage 7: Ripe & Ready to Harvest (Chín rực rỡ!)
    if (crop === "carrot") {
      ctx.fillStyle = "#357D44";
      ctx.fillRect(cx - 2 + sway, cy - 8, 4, 4);
      ctx.fillStyle = "#6BCB77";
      ctx.fillRect(cx - 1 + sway, cy - 10, 2, 3);
      ctx.fillStyle = "#FF9E64";
      ctx.fillRect(cx - 2, cy - 4, 4, 5);
      ctx.fillStyle = "#E07B39";
      ctx.fillRect(cx - 1, cy + 1, 2, 1);
    } else if (crop === "tomato") {
      ctx.fillStyle = "#225431";
      ctx.fillRect(cx - 3, cy - 8, 6, 9);
      ctx.fillStyle = "#4EA85B";
      ctx.fillRect(cx - 3 + sway, cy - 9, 6, 5);
      ctx.fillStyle = "#F0475B";
      ctx.fillRect(cx - 3, cy - 5, 3, 3);
      ctx.fillRect(cx + 1, cy - 3, 3, 3);
      ctx.fillStyle = "#FFD6DF";
      ctx.fillRect(cx - 2, cy - 4, 1, 1);
    } else if (crop === "strawberry") {
      ctx.fillStyle = "#225431";
      ctx.fillRect(cx - 3, cy - 7, 6, 8);
      ctx.fillStyle = "#4EA85B";
      ctx.fillRect(cx - 3 + sway, cy - 8, 6, 4);
      ctx.fillStyle = "#F7768E";
      ctx.fillRect(cx - 2, cy - 4, 3, 3);
      ctx.fillRect(cx + 1, cy - 3, 2, 3);
      ctx.fillStyle = "#FFF3C4";
      ctx.fillRect(cx - 1, cy - 3, 1, 1);
    } else if (crop === "sunflower") {
      ctx.fillStyle = "#225431";
      ctx.fillRect(cx - 1, cy - 5, 2, 7);
      ctx.fillStyle = "#F7C948";
      ctx.fillRect(cx - 3 + sway, cy - 11, 6, 6);
      ctx.fillStyle = "#4A2E1E";
      ctx.fillRect(cx - 1 + sway, cy - 9, 2, 2);
    } else if (crop === "pumpkin") {
      ctx.fillStyle = "#357D44";
      ctx.fillRect(cx, cy - 8, 1, 3);
      ctx.fillStyle = "#E87A24";
      ctx.fillRect(cx - 3, cy - 5, 7, 6);
      ctx.fillStyle = "#FF9E44";
      ctx.fillRect(cx - 2, cy - 5, 4, 5);
    } else {
      // Golden wheat
      ctx.fillStyle = "#9C7A3C";
      ctx.fillRect(cx, cy - 4, 1, 6);
      ctx.fillStyle = "#E0AF68";
      ctx.fillRect(cx - 2 + sway, cy - 9, 4, 6);
      ctx.fillStyle = "#FFE89E";
      ctx.fillRect(cx - 1 + sway, cy - 10, 2, 4);
    }
  }
}

/**
 * 5 Completely Distinct Pixel-Art Architectural House Styles (LV.1 -> LV.5)
 */
export function drawPixelCabin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  level: number,
  isNight: boolean,
  smokePhase: number,
  sleeping: boolean
) {
  const winGlow = sleeping
    ? "#3B4A6B"
    : isNight
    ? "#FFD166"
    : "#9AD4F5";
  const winHi = sleeping ? "#52638A" : isNight ? "#FFF3B0" : "#D6F0FF";

  // --- LV.1: Lều tranh mái rơm mộc mạc ---
  if (level <= 1) {
    const w = 48;
    const h = 28;
    const left = Math.round(cx - w / 2);
    const top = Math.round(cy - h / 2);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(left - 2, top + h - 1, w + 4, 5);

    // Bamboo/mud walls
    ctx.fillStyle = "#3B281B";
    ctx.fillRect(left - 1, top - 1, w + 2, h + 2);
    ctx.fillStyle = "#8C6D46";
    ctx.fillRect(left, top, w, h);
    ctx.fillStyle = "#6E5233";
    for (let x = left + 4; x < left + w - 2; x += 5) {
      ctx.fillRect(x, top, 1, h);
    }

    // Thick rounded golden straw roof
    for (let s = 0; s < 14; s++) {
      const rw = w + 12 - s * 3;
      if (rw < 8) break;
      const rx = Math.round(cx - rw / 2);
      const ry = top + 2 - s;
      ctx.fillStyle = s % 2 === 0 ? "#D9A44E" : "#B5833B";
      ctx.fillRect(rx, ry, rw, 1);
    }
    // Straw fringe
    ctx.fillStyle = "#8C6229";
    for (let x = left - 4; x < left + w + 4; x += 3) {
      ctx.fillRect(x, top + 3, 2, 2);
    }

    // Rustic curtain doorway + small window
    ctx.fillStyle = "#3E2617";
    ctx.fillRect(Math.round(cx - 5), top + h - 15, 10, 15);
    ctx.fillStyle = "#5C3D2E";
    ctx.fillRect(Math.round(cx - 4), top + h - 14, 8, 13);

    ctx.fillStyle = "#3E2617";
    ctx.fillRect(left + 5, top + 9, 8, 8);
    ctx.fillStyle = winGlow;
    ctx.fillRect(left + 6, top + 10, 6, 6);
    return;
  }

  // --- LV.2: Nhà gỗ nhỏ mái ngói nâu đỏ ---
  if (level === 2) {
    const w = 54;
    const h = 34;
    const left = Math.round(cx - w / 2);
    const top = Math.round(cy - h / 2);
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.fillRect(left - 2, top + h - 1, w + 4, 5);

    // Chimney + smoke
    drawChimney(ctx, left + w - 12, top - 15, smokePhase, sleeping);

    ctx.fillStyle = "#2B1A12";
    ctx.fillRect(left - 1, top - 1, w + 2, h + 2);
    ctx.fillStyle = "#8C5E3C";
    ctx.fillRect(left, top, w, h);
    ctx.fillStyle = "#734B2F";
    for (let ly = top + 5; ly < top + h - 2; ly += 5) {
      ctx.fillRect(left, ly, w, 1);
    }

    for (let s = 0; s < 14; s++) {
      const rw = w + 12 - s * 3;
      if (rw < 8) break;
      const rx = Math.round(cx - rw / 2);
      const ry = top + 2 - s;
      ctx.fillStyle = s % 2 === 0 ? "#B04E48" : "#873733";
      ctx.fillRect(rx, ry, rw, 1);
    }

    drawDoorAndWindow(ctx, cx, left, top, w, h, winGlow, winHi, false);
    return;
  }

  // --- LV.3: Nhà gỗ 2 gian mái đỏ có hiên & bồn hoa ---
  if (level === 3) {
    const w = 62;
    const h = 36;
    const left = Math.round(cx - w / 2);
    const top = Math.round(cy - h / 2);
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(left - 3, top + h - 1, w + 6, 5);

    drawChimney(ctx, left + w - 13, top - 16, smokePhase, sleeping);

    // Side annex wing
    ctx.fillStyle = "#2B1A12";
    ctx.fillRect(left - 1, top - 1, w + 2, h + 2);
    ctx.fillStyle = "#9C6B43";
    ctx.fillRect(left, top, w, h);
    ctx.fillStyle = "#7A5236";
    for (let ly = top + 5; ly < top + h - 3; ly += 5) {
      ctx.fillRect(left, ly, w, 1);
    }
    // Stone base
    ctx.fillStyle = "#566075";
    ctx.fillRect(left, top + h - 4, w, 4);

    for (let s = 0; s < 16; s++) {
      const rw = w + 12 - s * 3;
      if (rw < 8) break;
      const rx = Math.round(cx - rw / 2);
      const ry = top + 2 - s;
      ctx.fillStyle = s % 2 === 0 ? "#C85A53" : "#9C3F3A";
      ctx.fillRect(rx, ry, rw, 1);
    }

    drawDoorAndWindow(ctx, cx, left, top, w, h, winGlow, winHi, true);
    // Flower box
    ctx.fillStyle = "#4EA85B";
    ctx.fillRect(left + 4, top + 21, 12, 2);
    ctx.fillStyle = "#F7768E";
    ctx.fillRect(left + 6, top + 20, 2, 2);
    ctx.fillRect(left + 11, top + 20, 2, 2);
    return;
  }

  // --- LV.4: Nhà gạch ngói xanh ngọc + đèn lồng sân vườn ---
  if (level === 4) {
    const w = 66;
    const h = 38;
    const left = Math.round(cx - w / 2);
    const top = Math.round(cy - h / 2);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(left - 3, top + h - 1, w + 6, 5);

    drawChimney(ctx, left + w - 14, top - 17, smokePhase, sleeping);

    // Brick walls
    ctx.fillStyle = "#2B1A12";
    ctx.fillRect(left - 1, top - 1, w + 2, h + 2);
    ctx.fillStyle = "#A85C4C";
    ctx.fillRect(left, top, w, h);
    ctx.fillStyle = "#8C4739";
    for (let by = top + 3; by < top + h - 5; by += 4) {
      for (let bx = left + ((by % 8 === 0) ? 2 : 5); bx < left + w - 4; bx += 7) {
        ctx.fillRect(bx, by, 4, 2);
      }
    }
    ctx.fillStyle = "#6E7B94";
    ctx.fillRect(left, top + h - 5, w, 5);

    // Teal slate roof
    for (let s = 0; s < 17; s++) {
      const rw = w + 14 - s * 3;
      if (rw < 8) break;
      const rx = Math.round(cx - rw / 2);
      const ry = top + 2 - s;
      ctx.fillStyle = s % 2 === 0 ? "#4E9A8E" : "#356E66";
      ctx.fillRect(rx, ry, rw, 1);
    }

    drawDoorAndWindow(ctx, cx, left, top, w, h, winGlow, winHi, true);
    // Garden lantern post
    const lx = left + w + 5;
    const ly = top + h - 18;
    ctx.fillStyle = "#3E2617";
    ctx.fillRect(lx, ly, 2, 18);
    ctx.fillStyle = isNight ? "#FFE082" : "#E0AF68";
    ctx.fillRect(lx - 1, ly - 2, 4, 4);
    if (isNight) {
      ctx.fillStyle = "rgba(255, 224, 130, 0.2)";
      ctx.beginPath();
      ctx.arc(lx + 1, ly, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // --- LV.5: Biệt thự nông trại 2 tầng có gác mái & chong chóng vàng xoay ---
  const w = 72;
  const h = 44;
  const left = Math.round(cx - w / 2);
  const top = Math.round(cy - h / 2) - 4;
  ctx.fillStyle = "rgba(0,0,0,0.36)";
  ctx.fillRect(left - 3, top + h - 1, w + 6, 5);

  drawChimney(ctx, left + w - 13, top - 16, smokePhase, sleeping);

  // Cream/timber 2-story villa walls
  ctx.fillStyle = "#2B1A12";
  ctx.fillRect(left - 1, top - 1, w + 2, h + 2);
  ctx.fillStyle = "#E6D5B8";
  ctx.fillRect(left, top, w, h);
  // Timber beams
  ctx.fillStyle = "#6E4730";
  ctx.fillRect(left, top + 18, w, 3);
  ctx.fillRect(left + 2, top, 3, h);
  ctx.fillRect(left + w - 5, top, 3, h);
  // Stone courtyard base
  ctx.fillStyle = "#6E7B94";
  ctx.fillRect(left, top + h - 5, w, 5);

  // Grand emerald-teal roof
  for (let s = 0; s < 17; s++) {
    const rw = w + 14 - s * 3;
    if (rw < 8) break;
    const rx = Math.round(cx - rw / 2);
    const ry = top + 2 - s;
    ctx.fillStyle = s % 2 === 0 ? "#5BB5A6" : "#3E8C80";
    ctx.fillRect(rx, ry, rw, 1);
  }

  // 2nd floor dormer window + flower balcony
  ctx.fillStyle = "#3E2617";
  ctx.fillRect(Math.round(cx - 7), top + 4, 14, 11);
  ctx.fillStyle = winGlow;
  ctx.fillRect(Math.round(cx - 5), top + 6, 10, 7);
  ctx.fillStyle = "#4EA85B";
  ctx.fillRect(Math.round(cx - 8), top + 15, 16, 2);
  ctx.fillStyle = "#F7768E";
  ctx.fillRect(Math.round(cx - 6), top + 14, 2, 2);
  ctx.fillRect(Math.round(cx + 4), top + 14, 2, 2);

  // Ground floor door & twin windows
  drawDoorAndWindow(ctx, cx, left, top + 4, w, h - 4, winGlow, winHi, true);

  // Spinning golden windmill / weathervane on roof peak!
  const vx = Math.round(cx);
  const vy = top - 16;
  ctx.fillStyle = "#F7C948";
  ctx.fillRect(vx, vy - 7, 1, 7);
  const spin = Math.floor(smokePhase * 3) % 2 === 0;
  if (spin) {
    ctx.fillRect(vx - 5, vy - 7, 11, 1);
    ctx.fillRect(vx, vy - 12, 1, 11);
  } else {
    ctx.fillRect(vx - 3, vy - 10, 2, 2);
    ctx.fillRect(vx + 2, vy - 10, 2, 2);
    ctx.fillRect(vx - 3, vy - 5, 2, 2);
    ctx.fillRect(vx + 2, vy - 5, 2, 2);
  }
}

function drawChimney(
  ctx: CanvasRenderingContext2D,
  chimX: number,
  chimY: number,
  smokePhase: number,
  sleeping: boolean
) {
  ctx.fillStyle = "#2E262B";
  ctx.fillRect(chimX - 1, chimY - 1, 10, 17);
  ctx.fillStyle = "#6B5B63";
  ctx.fillRect(chimX, chimY, 8, 15);
  ctx.fillStyle = "#8B7982";
  ctx.fillRect(chimX, chimY, 8, 2);
  if (!sleeping) {
    for (let i = 0; i < 4; i++) {
      const p = (smokePhase * 0.35 + i * 0.25) % 1;
      const sx = chimX + 2 + Math.sin(p * 5 + i) * 3;
      const sy = chimY - 3 - p * 18;
      const sz = Math.round(2 + p * 3);
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - p) * 0.35})`;
      ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
    }
  }
}

function drawDoorAndWindow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  left: number,
  top: number,
  w: number,
  h: number,
  winGlow: string,
  winHi: string,
  twoWindows: boolean
) {
  const doorX = Math.round(cx - 6);
  const doorY = top + h - 17;
  ctx.fillStyle = "#2B1A12";
  ctx.fillRect(doorX - 1, doorY - 1, 14, 18);
  ctx.fillStyle = "#5C3A24";
  ctx.fillRect(doorX, doorY, 12, 16);
  ctx.fillStyle = "#F7C948";
  ctx.fillRect(doorX + 9, doorY + 8, 2, 2);

  const winPositions = twoWindows ? [left + 5, left + w - 16] : [left + 5];
  for (const wx of winPositions) {
    const wy = top + 9;
    ctx.fillStyle = "#2B1A12";
    ctx.fillRect(wx - 1, wy - 1, 12, 12);
    ctx.fillStyle = winGlow;
    ctx.fillRect(wx, wy, 10, 10);
    ctx.fillStyle = winHi;
    ctx.fillRect(wx + 1, wy + 1, 3, 3);
    ctx.fillStyle = "#4A2E1B";
    ctx.fillRect(wx + 4, wy, 1, 10);
    ctx.fillRect(wx, wy + 4, 10, 1);
  }
}

/**
 * Draws the chicken coop along the back fence along with any uncollected eggs inside.
 */
export function drawChickenCoop(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isNight: boolean,
  coopEggs: FarmEgg[],
  eggSprite: HTMLCanvasElement
) {
  const w = 42;
  const h = 24;
  const left = Math.round(cx - w / 2);
  const top = Math.round(cy - h / 2);

  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.fillRect(left - 2, top + h - 1, w + 4, 4);

  ctx.fillStyle = "#2B1A12";
  ctx.fillRect(left - 1, top - 1, w + 2, h + 2);
  ctx.fillStyle = "#9C6B43";
  ctx.fillRect(left, top, w, h);
  ctx.fillStyle = "#7A5236";
  for (let lx = left + 5; lx < left + w - 2; lx += 6) {
    ctx.fillRect(lx, top, 1, h);
  }

  for (let s = 0; s < 8; s++) {
    const rw = w + 8 - s * 3;
    const rx = Math.round(cx - rw / 2);
    const ry = top + 1 - s;
    ctx.fillStyle = s % 2 === 0 ? "#C9963B" : "#A67532";
    ctx.fillRect(rx, ry, rw, 1);
  }

  // Dark coop entrance + ramp
  ctx.fillStyle = isNight ? "#161925" : "#2B1A12";
  ctx.fillRect(left + 5, top + h - 11, 10, 11);
  ctx.fillStyle = "#E0AF68";
  ctx.fillRect(left + 6, top + h - 3, 8, 2);
  ctx.fillStyle = "#B5834B";
  ctx.fillRect(left + 6, top + h, 8, 4);

  // Side straw nesting box (Eggs laid inside coop appear right here!)
  const nestX = left + w - 16;
  const nestY = top + h - 10;
  ctx.fillStyle = "#7A5236";
  ctx.fillRect(nestX, nestY, 13, 9);
  ctx.fillStyle = "#F3CE7A";
  ctx.fillRect(nestX + 1, nestY + 4, 11, 4);

  for (let i = 0; i < Math.min(3, coopEggs.length); i++) {
    ctx.drawImage(eggSprite, nestX + 1 + i * 4, nestY + 1);
  }
}
