import { queryOne, runMutation } from "@/lib/db";
import { createInitialFarmPlots } from "@/lib/db/schema";
import type { FarmPlot, FarmState } from "@/lib/types";

export const UPGRADE_WOOD_COSTS = [0, 4, 8, 14, 22] as const;

export interface ParsedFarmState extends Omit<FarmState, "plots_json"> {
  plots: FarmPlot[];
}

export function parseFarmRow(row: FarmState): ParsedFarmState {
  let plots: FarmPlot[];
  try {
    plots = JSON.parse(row.plots_json) as FarmPlot[];
    if (!Array.isArray(plots) || plots.length === 0) {
      plots = createInitialFarmPlots();
    }
  } catch {
    plots = createInitialFarmPlots();
  }
  return {
    id: row.id,
    name: row.name,
    level: row.level,
    seeds: row.seeds,
    water: row.water,
    wood: row.wood,
    food: row.food,
    energy: row.energy,
    plots,
    updated_at: row.updated_at,
  };
}

export async function getFarmState(): Promise<ParsedFarmState> {
  const row = await queryOne<FarmState>(
    "SELECT * FROM farm_state WHERE id = 'main'"
  );
  if (!row) {
    const now = new Date().toISOString();
    const plots = createInitialFarmPlots();
    await runMutation(
      `INSERT INTO farm_state (id, name, level, seeds, water, wood, food, energy, plots_json, updated_at)
       VALUES ('main', 'Đại-01', 1, 3, 3, 2, 2, 80, ?, ?)`,
      [JSON.stringify(plots), now]
    );
    return {
      id: "main",
      name: "Đại-01",
      level: 1,
      seeds: 3,
      water: 3,
      wood: 2,
      food: 2,
      energy: 80,
      plots,
      updated_at: now,
    };
  }
  return parseFarmRow(row);
}

export async function awardTaskCompletion(): Promise<ParsedFarmState> {
  const current = await getFarmState();
  const now = new Date().toISOString();
  await runMutation(
    `UPDATE farm_state SET seeds = ?, wood = ?, updated_at = ? WHERE id = 'main'`,
    [current.seeds + 1, current.wood + 1, now]
  );
  return getFarmState();
}

export async function awardPomodoroCompletion(): Promise<ParsedFarmState> {
  const current = await getFarmState();
  const now = new Date().toISOString();
  const nextEnergy = Math.min(100, current.energy + 15);
  await runMutation(
    `UPDATE farm_state SET water = ?, energy = ?, updated_at = ? WHERE id = 'main'`,
    [current.water + 1, nextEnergy, now]
  );
  return getFarmState();
}

export async function updateFarmState(patch: {
  level?: number;
  seeds?: number;
  water?: number;
  wood?: number;
  food?: number;
  energy?: number;
  plots?: FarmPlot[];
}): Promise<ParsedFarmState> {
  const current = await getFarmState();
  const now = new Date().toISOString();
  const nextLevel = patch.level ?? current.level;
  const nextSeeds = patch.seeds ?? current.seeds;
  const nextWater = patch.water ?? current.water;
  const nextWood = patch.wood ?? current.wood;
  const nextFood = patch.food ?? current.food;
  const nextEnergy = Math.max(0, Math.min(100, patch.energy ?? current.energy));
  const nextPlotsJson = patch.plots
    ? JSON.stringify(patch.plots)
    : JSON.stringify(current.plots);

  await runMutation(
    `UPDATE farm_state
     SET level = ?, seeds = ?, water = ?, wood = ?, food = ?, energy = ?, plots_json = ?, updated_at = ?
     WHERE id = 'main'`,
    [
      nextLevel,
      nextSeeds,
      nextWater,
      nextWood,
      nextFood,
      nextEnergy,
      nextPlotsJson,
      now,
    ]
  );
  return getFarmState();
}
