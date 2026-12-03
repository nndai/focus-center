import {
  UPGRADE_WOOD_COSTS,
  type CropStageIndex,
  type CropType,
  type FarmAnimal,
  type FarmEgg,
  type FarmPlot,
  type FarmRewardResult,
  type SeedBag,
} from "@/lib/types";

export interface FarmSimState {
  level: number;
  seeds: number;
  feed: number;
  fertilizer: number;
  wood: number;
  food: number;
  energy: number;
  plots: FarmPlot[];
  animals: FarmAnimal[];
  eggs: FarmEgg[];
  seedBag: SeedBag;
  compostProgress: number;
  lastTickAt: string;
}

export interface FarmEnv {
  hour: number;
  minute: number;
  isRaining: boolean;
}

export type FarmActionType =
  | "sleep"
  | "shelter_rain"
  | "eat"
  | "upgrade"
  | "collect_egg"
  | "fertilize"
  | "water"
  | "feed_animals"
  | "plant"
  | "rest_home";

export interface FarmIntent {
  action: FarmActionType;
  targetPlotIndex: number | null;
  targetEggId?: string;
  thought: string;
}

export const SEEDS_PER_PLOT = 10;

export const STAGE_LABELS: Record<CropStageIndex, string> = {
  0: "Mới gieo hạt",
  1: "Mầm",
  2: "Mạ",
  3: "Đang lớn",
  4: "Trưởng thành",
  5: "Ra hoa",
  6: "Đậu quả",
  7: "Chín",
};

export const CROP_CONFIG: Record<
  CropType,
  { label: string; unlockLevel: number; growHours: number; yieldFood: number }
> = {
  wheat: { label: "Lúa vàng", unlockLevel: 1, growHours: 3, yieldFood: 4 },
  carrot: { label: "Cà rốt", unlockLevel: 1, growHours: 4, yieldFood: 5 },
  tomato: { label: "Cà chua", unlockLevel: 2, growHours: 6, yieldFood: 6 },
  strawberry: { label: "Dâu tây", unlockLevel: 3, growHours: 8, yieldFood: 7 },
  sunflower: { label: "Hướng dương", unlockLevel: 4, growHours: 12, yieldFood: 9 },
  pumpkin: { label: "Bí ngô", unlockLevel: 5, growHours: 24, yieldFood: 12 },
};

export const ALL_CROPS: CropType[] = [
  "wheat",
  "carrot",
  "tomato",
  "strawberry",
  "sunflower",
  "pumpkin",
];

export const SLEEP_REMINDERS = [
  "Khuya rồi, ngủ sớm thôi bạn ơi...",
  "Milo ngủ trước đây, bạn nghỉ sớm nhé!",
  "Ngủ ngon nhé, mai lại làm tiếp!",
];

export function getUnlockedCrops(level: number): CropType[] {
  return ALL_CROPS.filter((c) => CROP_CONFIG[c].unlockLevel <= level);
}

export function getCropYield(crop: string): number {
  const cfg = CROP_CONFIG[crop as CropType];
  return cfg ? cfg.yieldFood : 4;
}

export function totalSeedsInBag(bag: SeedBag): number {
  return ALL_CROPS.reduce((sum, c) => sum + (bag[c] ?? 0), 0);
}

export function unlockedPlotsForLevel(level: number): number {
  return Math.min(8, Math.max(4, 3 + level));
}

export function getMaxChickens(level: number): number {
  return Math.min(8, 3 + level); // LV1:4 .. LV5:8
}

export function getMaxDucks(level: number): number {
  return level >= 5 ? 5 : level >= 3 ? 4 : 3; // LV1-2:3, LV3-4:4, LV5:5
}

export function isNightTime(hour: number, minute: number): boolean {
  return hour >= 19 || hour < 5 || (hour === 5 && minute < 30);
}

export function isSleepTime(hour: number, minute: number): boolean {
  return hour >= 23 || hour < 5 || (hour === 5 && minute < 30);
}

export function isDawnEggTime(hour: number): boolean {
  return hour >= 5 && hour < 6;
}

export function isMealTime(hour: number, minute: number): boolean {
  const mins = hour * 60 + minute;
  const lunch = mins >= 11 * 60 + 30 && mins <= 13 * 60;
  const dinner = mins >= 18 * 60 && mins <= 19 * 60 + 30;
  return lunch || dinner;
}

/**
 * Weighted random reward for completing 1 Task:
 * - Always +2 or +3 seeds (unlocked crop, biased 65% toward preferredCrop if unlocked)
 * - Rare Wood: 25% chance +1
 * - Fertilizer: 35% chance +1
 * - Feed: 40% chance +1
 */
export function rollTaskReward(
  level: number,
  preferredCrop?: CropType,
  rng: () => number = Math.random
): FarmRewardResult {
  const unlocked = getUnlockedCrops(level);
  const chosenCrop =
    preferredCrop && unlocked.includes(preferredCrop) && rng() < 0.65
      ? preferredCrop
      : unlocked[Math.floor(rng() * unlocked.length)];
  const seedAmount = rng() < 0.5 ? 2 : 3;

  const wood = rng() < 0.25 ? 1 : 0;
  const fertilizer = rng() < 0.35 ? 1 : 0;
  const feed = rng() < 0.4 ? 1 : 0;

  const parts: string[] = [`+${seedAmount} Hạt ${CROP_CONFIG[chosenCrop].label}`];
  if (wood > 0) parts.push("+1 Gỗ hiếm");
  if (fertilizer > 0) parts.push("+1 Phân");
  if (feed > 0) parts.push("+1 Cám");

  return {
    seeds: { crop: chosenCrop, amount: seedAmount },
    ...(wood > 0 ? { wood } : {}),
    ...(fertilizer > 0 ? { fertilizer } : {}),
    ...(feed > 0 ? { feed } : {}),
    summaryText: `${parts.join(", ")} cho Milo`,
  };
}

/**
 * Weighted random reward for completing 1 Pomodoro Focus session:
 * - Always +15 Energy & +1 or +2 Feed
 * - Fertilizer: 70% chance +1
 * - Rare Wood: 15% chance +1
 */
export function rollPomodoroReward(
  rng: () => number = Math.random
): FarmRewardResult {
  const feed = rng() < 0.5 ? 1 : 2;
  const fertilizer = rng() < 0.7 ? 1 : 0;
  const wood = rng() < 0.15 ? 1 : 0;

  const parts: string[] = [`+${feed} Cám`, "+15 NL"];
  if (fertilizer > 0) parts.push("+1 Phân");
  if (wood > 0) parts.push("+1 Gỗ hiếm");

  return {
    feed,
    energy: 15,
    ...(fertilizer > 0 ? { fertilizer } : {}),
    ...(wood > 0 ? { wood } : {}),
    summaryText: `${parts.join(", ")} cho Milo`,
  };
}

export function computeGrowthStage(plot: FarmPlot): CropStageIndex {
  if (plot.stage === "ready" || plot.growth >= 100) return 7;
  if (plot.stage === "empty" || plot.stage === "planted") return 0;
  const g = plot.growth;
  if (g < 14) return 0;
  if (g < 26) return 1;
  if (g < 40) return 2;
  if (g < 56) return 3;
  if (g < 70) return 4;
  if (g < 85) return 5;
  return 6;
}

/**
 * Returns true when a watered plot is paused at a fertilizer gate (34% or 68%).
 */
export function getPlotNeedsFertilizer(plot: FarmPlot): boolean {
  if (plot.stage !== "watered") return false;
  if (plot.growth >= 34 && plot.fertilizedCount < 1) return true;
  if (plot.growth >= 68 && plot.fertilizedCount < 2) return true;
  return false;
}

/**
 * Picks an unlocked crop with at least SEEDS_PER_PLOT seeds available, favoring preferredCrop.
 */
export function pickPlantableCrop(
  seedBag: SeedBag,
  level: number,
  preferredCrop?: CropType
): CropType | null {
  const unlocked = getUnlockedCrops(level);
  if (
    preferredCrop &&
    unlocked.includes(preferredCrop) &&
    (seedBag[preferredCrop] ?? 0) >= SEEDS_PER_PLOT
  ) {
    return preferredCrop;
  }
  for (const crop of unlocked) {
    if ((seedBag[crop] ?? 0) >= SEEDS_PER_PLOT) {
      return crop;
    }
  }
  return null;
}

/**
 * Chooses Milo's next autonomous farm action based on time of day, weather, and resources.
 */
export function decideNextAction(
  state: FarmSimState,
  env: FarmEnv = { hour: 10, minute: 0, isRaining: false },
  preferredCrop?: CropType
): FarmIntent {
  // 1. Sleep time (23:00 - 05:30)
  if (isSleepTime(env.hour, env.minute)) {
    return { action: "sleep", targetPlotIndex: null, thought: "Zzz..." };
  }

  // 2. Raining: Milo shelters inside cabin
  if (env.isRaining) {
    return {
      action: "shelter_rain",
      targetPlotIndex: null,
      thought: "Trú mưa trong nhà...",
    };
  }

  // 3. Eat inside cabin when hungry or during mealtime
  if (
    state.food > 0 &&
    (state.energy < 30 ||
      (isMealTime(env.hour, env.minute) && state.energy < 82))
  ) {
    return {
      action: "eat",
      targetPlotIndex: null,
      thought: "Ăn cơm trong nhà...",
    };
  }

  // 4. Upgrade house when enough rare Wood
  if (state.level < 5) {
    const cost = UPGRADE_WOOD_COSTS[state.level] ?? 999;
    if (state.wood >= cost) {
      return {
        action: "upgrade",
        targetPlotIndex: null,
        thought: `Nâng cấp LV.${state.level + 1}!`,
      };
    }
  }

  // 5. Collect overflow egg in coop if flock is full
  const chickenCount = state.animals.filter((a) => a.kind === "chicken").length;
  const duckCount = state.animals.filter((a) => a.kind === "duck").length;
  const collectableEgg = state.eggs.find(
    (egg) =>
      (egg.kind === "chicken" && chickenCount >= getMaxChickens(state.level)) ||
      (egg.kind === "duck" && duckCount >= getMaxDucks(state.level))
  );
  if (collectableEgg) {
    return {
      action: "collect_egg",
      targetPlotIndex: null,
      targetEggId: collectableEgg.id,
      thought: "Nhặt trứng trong chuồng!",
    };
  }

  // NOTE: Milo NEVER auto-harvests ripe crops! Only manual user click harvests.

  // 6. Fertilize plots waiting at fertilizer gate #1 or #2
  if (state.fertilizer > 0) {
    const needsFert = state.plots.find((p) => p.unlocked && getPlotNeedsFertilizer(p));
    if (needsFert) {
      return {
        action: "fertilize",
        targetPlotIndex: needsFert.index,
        thought: `Bón phân ô #${needsFert.index + 1}`,
      };
    }
  }

  // 7. Water planted crops (Milo scoops water from the pond)
  const plantedPlot = state.plots.find(
    (p) => p.unlocked && p.stage === "planted"
  );
  if (plantedPlot) {
    return {
      action: "water",
      targetPlotIndex: plantedPlot.index,
      thought: `Múc nước tưới ô #${plantedPlot.index + 1}`,
    };
  }

  // 8. Feed animals when feed > 0 and any animal has energy < 75
  if (state.feed > 0 && state.animals.some((a) => a.energy < 75)) {
    return {
      action: "feed_animals",
      targetPlotIndex: null,
      thought: "Cho gà vịt ăn cám",
    };
  }

  // 9. Plant empty unlocked plot ONLY if >= 10 seeds of an unlocked crop
  const plantableCrop = pickPlantableCrop(
    state.seedBag,
    state.level,
    preferredCrop
  );
  if (plantableCrop) {
    const emptyPlot = state.plots.find(
      (p) => p.unlocked && p.stage === "empty"
    );
    if (emptyPlot) {
      return {
        action: "plant",
        targetPlotIndex: emptyPlot.index,
        thought: `Gieo ${CROP_CONFIG[plantableCrop].label} ô #${emptyPlot.index + 1}`,
      };
    }
  }

  // 10. Rest peacefully inside cabin
  return {
    action: "rest_home",
    targetPlotIndex: null,
    thought: "Nghỉ ngơi trong nhà...",
  };
}

/**
 * Applies a completed Milo intent immutably to the farm simulation state.
 */
export function applyFarmIntent(
  state: FarmSimState,
  intent: FarmIntent,
  preferredCrop?: CropType
): {
  nextState: FarmSimState;
  log: string;
  burstColor?: string;
  yieldText?: string;
} {
  const plots = state.plots.map((p) => ({ ...p }));
  const animals = state.animals.map((a) => ({ ...a }));
  const eggs = state.eggs.map((e) => ({ ...e }));
  const seedBag: SeedBag = { ...state.seedBag };

  if (intent.action === "eat" && state.food > 0) {
    return {
      nextState: {
        ...state,
        food: state.food - 1,
        energy: Math.min(100, state.energy + 35),
        plots,
        animals,
        eggs,
        seedBag,
      },
      log: "Milo đang ăn cơm ấm cúng trong nhà (+35 NL).",
      burstColor: "#73DACA",
      yieldText: "+35 NL",
    };
  }

  if (intent.action === "upgrade" && state.level < 5) {
    const cost = UPGRADE_WOOD_COSTS[state.level] ?? 999;
    if (state.wood >= cost) {
      const nextLevel = state.level + 1;
      const unlockedLimit = unlockedPlotsForLevel(nextLevel);
      const nextPlots = plots.map((p) => ({
        ...p,
        unlocked: p.index < unlockedLimit,
      }));
      return {
        nextState: {
          ...state,
          level: nextLevel,
          wood: state.wood - cost,
          plots: nextPlots,
          animals,
          eggs,
          seedBag,
        },
        log: `Nhà Milo nâng cấp lên LV.${nextLevel}!`,
        burstColor: "#7AA2F7",
        yieldText: `LV.${nextLevel}!`,
      };
    }
  }

  if (intent.action === "collect_egg" && intent.targetEggId) {
    const nextEggs = eggs.filter((e) => e.id !== intent.targetEggId);
    return {
      nextState: {
        ...state,
        food: state.food + 2,
        plots,
        animals,
        eggs: nextEggs,
        seedBag,
      },
      log: "Milo vừa nhặt trứng trong chuồng (+2 Nông sản).",
      burstColor: "#FFE082",
      yieldText: "+2 Trứng",
    };
  }

  if (
    intent.action === "fertilize" &&
    intent.targetPlotIndex !== null &&
    state.fertilizer > 0
  ) {
    const plot = plots[intent.targetPlotIndex];
    if (plot && getPlotNeedsFertilizer(plot)) {
      plot.fertilizedCount = Math.min(2, plot.fertilizedCount + 1);
      return {
        nextState: {
          ...state,
          fertilizer: state.fertilizer - 1,
          energy: Math.max(5, state.energy - 2),
          plots,
          animals,
          eggs,
          seedBag,
        },
        log: `Milo đã bón phân cho ô #${plot.index + 1}.`,
        burstColor: "#8CE08A",
        yieldText: "Bón phân!",
      };
    }
  }

  if (intent.action === "water" && intent.targetPlotIndex !== null) {
    const plot = plots[intent.targetPlotIndex];
    if (plot && plot.stage === "planted") {
      plot.stage = "watered";
      plot.growth = Math.max(plot.growth, 4);
      plot.growthStage = computeGrowthStage(plot);
      return {
        nextState: {
          ...state,
          energy: Math.max(5, state.energy - 2),
          plots,
          animals,
          eggs,
          seedBag,
        },
        log: `Milo đã múc nước hồ tưới cho ô #${plot.index + 1}.`,
        burstColor: "#7DCFFF",
      };
    }
  }

  if (intent.action === "feed_animals" && state.feed > 0) {
    const boosted = animals.map((a) => ({
      ...a,
      energy: Math.min(100, a.energy + 35),
      ...(a.stage === "chick" ? { growth: Math.min(100, a.growth + 8) } : {}),
    }));
    return {
      nextState: {
        ...state,
        feed: state.feed - 1,
        energy: Math.max(5, state.energy - 2),
        plots,
        animals: boosted,
        eggs,
        seedBag,
      },
      log: "Milo rải cám cho đàn gà vịt (+35 NL cho đàn).",
      burstColor: "#FFE082",
      yieldText: "Rải cám!",
    };
  }

  if (intent.action === "plant" && intent.targetPlotIndex !== null) {
    const plot = plots[intent.targetPlotIndex];
    const chosen = pickPlantableCrop(seedBag, state.level, preferredCrop);
    if (plot && plot.unlocked && plot.stage === "empty" && chosen) {
      seedBag[chosen] = Math.max(0, (seedBag[chosen] ?? 0) - SEEDS_PER_PLOT);
      plot.stage = "planted";
      plot.crop = chosen;
      plot.growth = 0;
      plot.growthStage = 0;
      plot.fertilizedCount = 0;
      return {
        nextState: {
          ...state,
          seeds: totalSeedsInBag(seedBag),
          energy: Math.max(5, state.energy - 2),
          plots,
          animals,
          eggs,
          seedBag,
        },
        log: `Milo gieo 10 hạt ${CROP_CONFIG[chosen].label} tại ô #${plot.index + 1}.`,
        burstColor: "#73DACA",
      };
    }
  }

  return {
    nextState: { ...state, plots, animals, eggs, seedBag },
    log: "Milo đang nghỉ ngơi trong nhà.",
  };
}

/**
 * Pure Real-Time Simulation Step (handles offline catch-up up to 48 hours).
 */
export function advanceFarmRealtime(
  state: FarmSimState,
  elapsedMs: number,
  env: FarmEnv,
  todayStr: string
): {
  nextState: FarmSimState;
  changed: boolean;
  hatched: Array<{ kind: "chicken" | "duck"; x: number; y: number }>;
  laidEgg: boolean;
} {
  const clampedMs = Math.max(0, Math.min(elapsedMs, 48 * 3600 * 1000));
  const elapsedHours = clampedMs / 3600000;
  if (elapsedHours <= 0) {
    return { nextState: state, changed: false, hatched: [], laidEgg: false };
  }

  let changed = false;
  let laidEgg = false;
  const hatched: Array<{ kind: "chicken" | "duck"; x: number; y: number }> = [];

  // 1. Advance watered plots in real-time, stopping at Fertilizer Gates (#1: 34%, #2: 68%)
  const rainMult = env.isRaining ? 1.25 : 1;
  const plots = state.plots.map((p) => {
    if (!p.unlocked || p.stage !== "watered") return p;
    const cfg = CROP_CONFIG[p.crop as CropType] ?? CROP_CONFIG.wheat;
    const ratePerHour = (100 / cfg.growHours) * rainMult;
    let nextGrowth = p.growth + ratePerHour * elapsedHours;

    if (p.fertilizedCount < 1 && nextGrowth > 34) {
      nextGrowth = 34;
    } else if (p.fertilizedCount < 2 && nextGrowth > 68) {
      nextGrowth = 68;
    }

    nextGrowth = Math.min(100, nextGrowth);
    const nextStage: FarmPlot["stage"] = nextGrowth >= 100 ? "ready" : "watered";
    const updated: FarmPlot = {
      ...p,
      growth: nextGrowth,
      stage: nextStage,
      growthStage: 0,
    };
    updated.growthStage = computeGrowthStage(updated);
    if (
      Math.abs(updated.growth - p.growth) > 0.001 ||
      updated.stage !== p.stage ||
      updated.growthStage !== p.growthStage
    ) {
      changed = true;
    }
    return updated;
  });

  // 2. Advance animal energy, chick growth, and dawn coop-only egg laying
  const isNight = isNightTime(env.hour, env.minute);
  const canForage = !isNight && !env.isRaining;
  const animals = state.animals.map((a) => ({ ...a }));
  const eggs = state.eggs.map((e) => ({ ...e }));

  for (const a of animals) {
    // Base metabolism -2/h; daytime outdoor foraging +1.5/h (very slow, can't build egg surplus)
    const netEnergyDelta = (-2 + (canForage ? 1.5 : 0)) * elapsedHours;
    const prevEnergy = a.energy;
    a.energy = Math.max(5, Math.min(100, a.energy + netEnergyDelta));
    if (Math.abs(a.energy - prevEnergy) > 0.01) changed = true;

    if (a.stage === "chick") {
      // Chicks mature in ~24 real-time hours
      a.growth = Math.min(100, a.growth + (100 / 24) * elapsedHours);
      if (a.growth >= 100) {
        a.stage = "adult";
        changed = true;
      }
    } else if (
      isDawnEggTime(env.hour) &&
      a.energy >= 70 &&
      a.lastEggDate !== todayStr &&
      eggs.length < 6
    ) {
      // Lay 1 egg/day/adult INSIDE the coop/nest at dawn!
      a.energy = Math.max(5, a.energy - 40);
      a.lastEggDate = todayStr;
      laidEgg = true;
      changed = true;
      eggs.push({
        id: `egg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: a.kind,
        x: a.kind === "chicken" ? 132 + (eggs.length % 3) * 7 : 150 + (eggs.length % 2) * 6,
        y: a.kind === "chicken" ? 48 : 54,
        hatchProgress: 0,
        inCoop: true,
      });
    }
  }

  // 3. Coop Composting: well-fed animals (energy >= 50) produce +1 Fertilizer per ~4h
  let compostProgress = state.compostProgress ?? 0;
  let fertilizer = state.fertilizer ?? 0;
  const wellFedCount = animals.filter((a) => a.energy >= 50).length;
  if (wellFedCount > 0) {
    compostProgress += wellFedCount * 12.5 * elapsedHours; // 2 animals => +25/h => +1 fert/4h
    if (compostProgress >= 100) {
      const gained = Math.floor(compostProgress / 100);
      compostProgress %= 100;
      fertilizer += gained;
      changed = true;
    }
  }

  // 4. Advance egg hatching inside coop (6 real-time hours) when flock < capacity
  let curChickens = animals.filter((a) => a.kind === "chicken").length;
  let curDucks = animals.filter((a) => a.kind === "duck").length;
  const maxChickens = getMaxChickens(state.level);
  const maxDucks = getMaxDucks(state.level);

  for (let i = eggs.length - 1; i >= 0; i--) {
    const egg = eggs[i];
    const hasRoom =
      egg.kind === "chicken" ? curChickens < maxChickens : curDucks < maxDucks;
    if (!hasRoom) continue;

    egg.hatchProgress = Math.min(100, egg.hatchProgress + (100 / 6) * elapsedHours);
    if (egg.hatchProgress >= 100) {
      eggs.splice(i, 1);
      animals.push({
        id: `${egg.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: egg.kind,
        stage: "chick",
        growth: 0,
        energy: 75,
        eggProgress: 0,
        lastEggDate: null,
      });
      if (egg.kind === "chicken") curChickens += 1;
      else curDucks += 1;
      hatched.push({ kind: egg.kind, x: 138, y: 66 });
      changed = true;
    }
  }

  return {
    nextState: {
      ...state,
      plots,
      animals,
      eggs,
      fertilizer,
      compostProgress,
      lastTickAt: new Date().toISOString(),
    },
    changed,
    hatched,
    laidEgg,
  };
}

/**
 * Corridor waypoint pathfinder so Milo NEVER walks over any farm plot!
 * Plot field occupies x=[170..472], y=[66..156] with a center aisle at y=111.
 */
export interface Waypoint {
  x: number;
  y: number;
}

const LEFT_LANE_X = 152;
const RIGHT_LANE_X = 486;
const TOP_LANE_Y = 58;
const MID_AISLE_Y = 111;
const BOT_LANE_Y = 164;

function isInsidePlotField(pt: Waypoint): boolean {
  return pt.x > 162 && pt.x < 476 && pt.y > 62 && pt.y < 160;
}

function nearestRowCorridor(y: number): number {
  const candidates = [TOP_LANE_Y, MID_AISLE_Y, BOT_LANE_Y];
  return candidates.reduce((best, cur) =>
    Math.abs(cur - y) < Math.abs(best - y) ? cur : best
  );
}

/**
 * Computes corridor waypoints between two farm coordinates while routing around planted plots.
 */
export function buildCorridorPath(from: Waypoint, to: Waypoint): Waypoint[] {
  const path: Waypoint[] = [];
  const startInField = isInsidePlotField(from);
  const endInField = isInsidePlotField(to);

  if (!startInField && !endInField) {
    // Check if straight line crosses the plot field horizontally
    const crossesX =
      (from.x <= 162 && to.x >= 476) || (from.x >= 476 && to.x <= 162);
    const midY = (from.y + to.y) / 2;
    if (crossesX && midY > 62 && midY < 160) {
      const laneY = nearestRowCorridor(midY);
      path.push({ x: from.x, y: laneY }, { x: to.x, y: laneY });
    }
    path.push(to);
    return path;
  }

  // Exit start plot to its nearest horizontal aisle
  let cur = from;
  if (startInField) {
    const exitY = nearestRowCorridor(from.y);
    cur = { x: from.x, y: exitY };
    path.push(cur);
  }

  // Move horizontally along the aisle if destination is in field
  if (endInField) {
    const destAisleY = nearestRowCorridor(to.y);
    if (Math.abs(cur.y - destAisleY) > 4) {
      // Switch aisles via left or right vertical corridor
      const laneX =
        Math.abs(cur.x - LEFT_LANE_X) <= Math.abs(cur.x - RIGHT_LANE_X)
          ? LEFT_LANE_X
          : RIGHT_LANE_X;
      path.push({ x: laneX, y: cur.y }, { x: laneX, y: destAisleY });
    }
    path.push({ x: to.x, y: destAisleY }, to);
    return path;
  }

  // Start was in field, end is outside field
  const exitSideX =
    to.x <= 162
      ? LEFT_LANE_X
      : to.x >= 476
      ? RIGHT_LANE_X
      : cur.x;
  if (Math.abs(cur.x - exitSideX) > 4) {
    path.push({ x: exitSideX, y: cur.y });
  }
  path.push(to);
  return path;
}
