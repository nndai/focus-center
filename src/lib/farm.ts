import { queryOne, runMutation } from "@/lib/db";
import {
  createInitialFarmAnimals,
  createInitialFarmEggs,
  createInitialFarmPlots,
  createInitialSeedBag,
} from "@/lib/db/schema";
import {
  computeGrowthStage,
  rollPomodoroReward,
  rollTaskReward,
  totalSeedsInBag,
} from "@/lib/farm-engine";
import {
  UPGRADE_WOOD_COSTS,
  type CropType,
  type FarmAnimal,
  type FarmEgg,
  type FarmPlot,
  type FarmRewardResult,
  type FarmState,
  type ParsedFarmState,
  type SeedBag,
} from "@/lib/types";

export { UPGRADE_WOOD_COSTS };
export type { ParsedFarmState };

/**
 * Parses and normalizes a raw SQLite `farm_state` row into a typed `ParsedFarmState`.
 */
export function parseFarmRow(row: FarmState): ParsedFarmState {
  let plots: FarmPlot[];
  try {
    const rawPlots = JSON.parse(row.plots_json) as Partial<FarmPlot>[];
    if (!Array.isArray(rawPlots) || rawPlots.length === 0) {
      plots = createInitialFarmPlots();
    } else {
      plots = rawPlots.map((p, idx) => {
        const base: FarmPlot = {
          index: p.index ?? idx,
          stage: p.stage ?? "empty",
          crop: p.crop ?? "wheat",
          growth: p.growth ?? 0,
          growthStage: p.growthStage ?? 0,
          fertilizedCount:
            p.fertilizedCount ??
            ((p.growth ?? 0) >= 68 ? 2 : (p.growth ?? 0) >= 34 ? 1 : 0),
          unlocked: p.unlocked ?? idx < 4,
        };
        base.growthStage = p.growthStage ?? computeGrowthStage(base);
        return base;
      });
    }
  } catch {
    plots = createInitialFarmPlots();
  }

  let animals: FarmAnimal[];
  try {
    const rawAnimals = JSON.parse(row.animals_json || "[]") as Partial<FarmAnimal>[];
    if (!Array.isArray(rawAnimals) || rawAnimals.length === 0) {
      animals = createInitialFarmAnimals();
    } else {
      animals = rawAnimals.map((a, idx) => ({
        id: a.id ?? `animal-${idx}`,
        kind: a.kind ?? "chicken",
        stage: a.stage ?? "adult",
        growth: a.growth ?? 100,
        energy: a.energy ?? 75,
        eggProgress: a.eggProgress ?? 0,
        lastEggDate: a.lastEggDate ?? null,
      }));
    }
  } catch {
    animals = createInitialFarmAnimals();
  }

  let eggs: FarmEgg[];
  try {
    const rawEggs = JSON.parse(row.eggs_json || "[]") as Partial<FarmEgg>[];
    if (!Array.isArray(rawEggs)) eggs = [];
    else {
      eggs = rawEggs.map((e, idx) => ({
        id: e.id ?? `egg-${idx}`,
        kind: e.kind ?? "chicken",
        x: e.x ?? 138,
        y: e.y ?? 50,
        hatchProgress: e.hatchProgress ?? 0,
        inCoop: e.inCoop ?? true,
      }));
    }
  } catch {
    eggs = [];
  }

  let seedBag: SeedBag;
  try {
    const parsedBag = JSON.parse(row.seed_bag_json || "{}") as Partial<SeedBag>;
    const defaults = createInitialSeedBag();
    seedBag = {
      wheat: parsedBag.wheat ?? defaults.wheat,
      carrot: parsedBag.carrot ?? defaults.carrot,
      tomato: parsedBag.tomato ?? defaults.tomato,
      strawberry: parsedBag.strawberry ?? defaults.strawberry,
      sunflower: parsedBag.sunflower ?? defaults.sunflower,
      pumpkin: parsedBag.pumpkin ?? defaults.pumpkin,
    };
  } catch {
    seedBag = createInitialSeedBag();
  }

  return {
    id: row.id,
    name: "Milo",
    level: row.level,
    seeds: totalSeedsInBag(seedBag),
    water: row.water ?? 0,
    feed: row.feed ?? 3,
    fertilizer: row.fertilizer ?? 2,
    wood: row.wood,
    food: row.food,
    energy: row.energy,
    plots,
    animals,
    eggs,
    seedBag,
    compost_progress: row.compost_progress ?? 0,
    last_tick_at: row.last_tick_at || row.updated_at,
    updated_at: row.updated_at,
  };
}

/**
 * Loads the persisted farm state from SQLite, seeding the default row if missing.
 */
export async function getFarmState(): Promise<ParsedFarmState> {
  const row = await queryOne<FarmState>(
    "SELECT * FROM farm_state WHERE id = 'main'"
  );
  if (!row) {
    const now = new Date().toISOString();
    const plots = createInitialFarmPlots();
    const animals = createInitialFarmAnimals();
    const eggs = createInitialFarmEggs();
    const seedBag = createInitialSeedBag();
    await runMutation(
      `INSERT INTO farm_state (id, name, level, seeds, water, feed, fertilizer, wood, food, energy, plots_json, animals_json, eggs_json, seed_bag_json, compost_progress, last_tick_at, updated_at)
       VALUES ('main', 'Milo', 1, ?, 0, 3, 2, 2, 2, 80, ?, ?, ?, ?, 0, ?, ?)`,
      [
        totalSeedsInBag(seedBag),
        JSON.stringify(plots),
        JSON.stringify(animals),
        JSON.stringify(eggs),
        JSON.stringify(seedBag),
        now,
        now,
      ]
    );
    return getFarmState();
  }
  return parseFarmRow(row);
}

/**
 * Grants weighted random farm rewards (seeds, fertilizer, feed, or rare wood) for completing a task.
 */
export async function awardTaskCompletion(
  preferredCrop?: CropType
): Promise<{ farm: ParsedFarmState; reward: FarmRewardResult }> {
  const current = await getFarmState();
  const reward = rollTaskReward(current.level, preferredCrop);
  const nextBag: SeedBag = { ...current.seedBag };
  if (reward.seeds) {
    nextBag[reward.seeds.crop] =
      (nextBag[reward.seeds.crop] ?? 0) + reward.seeds.amount;
  }
  const now = new Date().toISOString();
  await runMutation(
    `UPDATE farm_state
     SET seeds = ?, seed_bag_json = ?, wood = ?, fertilizer = ?, feed = ?, updated_at = ?
     WHERE id = 'main'`,
    [
      totalSeedsInBag(nextBag),
      JSON.stringify(nextBag),
      current.wood + (reward.wood ?? 0),
      current.fertilizer + (reward.fertilizer ?? 0),
      current.feed + (reward.feed ?? 0),
      now,
    ]
  );
  return { farm: await getFarmState(), reward };
}

/**
 * Grants weighted random farm rewards and restores Milo's energy after a Pomodoro focus session.
 */
export async function awardPomodoroCompletion(): Promise<{
  farm: ParsedFarmState;
  reward: FarmRewardResult;
}> {
  const current = await getFarmState();
  const reward = rollPomodoroReward();
  const now = new Date().toISOString();
  const nextEnergy = Math.min(100, current.energy + (reward.energy ?? 15));
  await runMutation(
    `UPDATE farm_state
     SET feed = ?, fertilizer = ?, wood = ?, energy = ?, updated_at = ?
     WHERE id = 'main'`,
    [
      current.feed + (reward.feed ?? 1),
      current.fertilizer + (reward.fertilizer ?? 0),
      current.wood + (reward.wood ?? 0),
      nextEnergy,
      now,
    ]
  );
  return { farm: await getFarmState(), reward };
}

/**
 * Persists a partial farm simulation snapshot back into SQLite.
 */
export async function updateFarmState(patch: {
  level?: number;
  seeds?: number;
  feed?: number;
  fertilizer?: number;
  wood?: number;
  food?: number;
  energy?: number;
  plots?: FarmPlot[];
  animals?: FarmAnimal[];
  eggs?: FarmEgg[];
  seedBag?: SeedBag;
  compostProgress?: number;
  lastTickAt?: string;
}): Promise<ParsedFarmState> {
  const current = await getFarmState();
  const now = new Date().toISOString();
  const nextLevel = patch.level ?? current.level;
  const nextSeedBag = patch.seedBag ?? current.seedBag;
  const nextSeeds = totalSeedsInBag(nextSeedBag);
  const nextFeed = patch.feed ?? current.feed;
  const nextFertilizer = patch.fertilizer ?? current.fertilizer;
  const nextWood = patch.wood ?? current.wood;
  const nextFood = patch.food ?? current.food;
  const nextEnergy = Math.max(0, Math.min(100, patch.energy ?? current.energy));
  const nextCompost = patch.compostProgress ?? current.compost_progress;
  const nextLastTick = patch.lastTickAt ?? now;

  await runMutation(
    `UPDATE farm_state
     SET name = 'Milo', level = ?, seeds = ?, feed = ?, fertilizer = ?, wood = ?, food = ?, energy = ?,
         plots_json = ?, animals_json = ?, eggs_json = ?, seed_bag_json = ?,
         compost_progress = ?, last_tick_at = ?, updated_at = ?
     WHERE id = 'main'`,
    [
      nextLevel,
      nextSeeds,
      nextFeed,
      nextFertilizer,
      nextWood,
      nextFood,
      nextEnergy,
      JSON.stringify(patch.plots ?? current.plots),
      JSON.stringify(patch.animals ?? current.animals),
      JSON.stringify(patch.eggs ?? current.eggs),
      JSON.stringify(nextSeedBag),
      nextCompost,
      nextLastTick,
      now,
    ]
  );
  return getFarmState();
}
