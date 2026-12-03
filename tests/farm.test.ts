import { describe, expect, it } from "vitest";
import {
  createInitialFarmAnimals,
  createInitialFarmPlots,
  createInitialSeedBag,
} from "@/lib/db/schema";
import {
  advanceFarmRealtime,
  applyFarmIntent,
  buildCorridorPath,
  computeGrowthStage,
  decideNextAction,
  getPlotNeedsFertilizer,
  getUnlockedCrops,
  isMealTime,
  isSleepTime,
  rollPomodoroReward,
  rollTaskReward,
  SEEDS_PER_PLOT,
  type FarmSimState,
} from "@/lib/farm-engine";
import { UPGRADE_WOOD_COSTS } from "@/lib/types";

function makeState(overrides: Partial<FarmSimState> = {}): FarmSimState {
  return {
    level: 1,
    seeds: 14,
    feed: 2,
    fertilizer: 2,
    wood: 1,
    food: 1,
    energy: 80,
    plots: createInitialFarmPlots(),
    animals: createInitialFarmAnimals(),
    eggs: [],
    seedBag: createInitialSeedBag(),
    compostProgress: 0,
    lastTickAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("Milo Real-Time Farm Engine (V3)", () => {
  it("uses 6-month wood upgrade costs and weighted random rewards", () => {
    expect(UPGRADE_WOOD_COSTS).toEqual([0, 15, 35, 60, 90]);

    // Deterministic RNG returning 0.1 (hits rare wood 25%, fert 35%, feed 40%)
    const luckyTask = rollTaskReward(1, "wheat", () => 0.1);
    expect(luckyTask.seeds?.crop).toBe("wheat");
    expect(luckyTask.seeds?.amount).toBe(2);
    expect(luckyTask.wood).toBe(1);
    expect(luckyTask.fertilizer).toBe(1);
    expect(luckyTask.feed).toBe(1);

    // Deterministic RNG returning 0.9 (misses optional drops, still gives seeds)
    const baseTask = rollTaskReward(1, "wheat", () => 0.9);
    expect(baseTask.seeds?.amount).toBe(3);
    expect(baseTask.wood).toBeUndefined();

    const pomo = rollPomodoroReward(() => 0.1);
    expect(pomo.energy).toBe(15);
    expect(pomo.feed).toBe(1);
    expect(pomo.fertilizer).toBe(1);
    expect(pomo.wood).toBe(1);
  });

  it("requires 10 seeds of the same crop to plant 1 dense bed", () => {
    const bagLow = { ...createInitialSeedBag(), wheat: 9, carrot: 5 };
    const stateLow = makeState({ seedBag: bagLow, feed: 0 });
    expect(decideNextAction(stateLow).action).toBe("rest_home");

    const bagEnough = { ...createInitialSeedBag(), wheat: SEEDS_PER_PLOT };
    const stateEnough = makeState({ seedBag: bagEnough, feed: 0 });
    const intent = decideNextAction(stateEnough);
    expect(intent.action).toBe("plant");
    const { nextState } = applyFarmIntent(stateEnough, intent, "wheat");
    expect(nextState.seedBag.wheat).toBe(0);
    expect(nextState.plots[1].stage).toBe("planted");
    expect(nextState.plots[1].crop).toBe("wheat");
  });

  it("enforces 8 growth stages and pauses at 2 fertilizer gates until Milo fertilizes", () => {
    const plots = createInitialFarmPlots();
    plots[0] = {
      index: 0,
      stage: "watered",
      crop: "wheat", // 3h total => 33.33%/h
      growth: 10,
      growthStage: 0,
      fertilizedCount: 0,
      unlocked: true,
    };
    const state = makeState({ plots, fertilizer: 2, feed: 0 });

    // Advance 2 hours -> should pause at Fertilizer Gate #1 (34%)
    const step1 = advanceFarmRealtime(
      state,
      2 * 3600 * 1000,
      { hour: 10, minute: 0, isRaining: false },
      "2026-12-03"
    );
    expect(step1.nextState.plots[0].growth).toBe(34);
    expect(getPlotNeedsFertilizer(step1.nextState.plots[0])).toBe(true);
    expect(computeGrowthStage(step1.nextState.plots[0])).toBe(2);

    // Milo fertilizes Gate #1
    const fertIntent = decideNextAction(step1.nextState);
    expect(fertIntent.action).toBe("fertilize");
    const { nextState: afterFert1 } = applyFarmIntent(
      step1.nextState,
      fertIntent
    );
    expect(afterFert1.plots[0].fertilizedCount).toBe(1);
    expect(afterFert1.fertilizer).toBe(1);

    // Advance 2 more hours -> pauses at Gate #2 (68%)
    const step2 = advanceFarmRealtime(
      afterFert1,
      2 * 3600 * 1000,
      { hour: 12, minute: 0, isRaining: false },
      "2026-12-03"
    );
    expect(step2.nextState.plots[0].growth).toBe(68);
    expect(getPlotNeedsFertilizer(step2.nextState.plots[0])).toBe(true);

    // Fertilize Gate #2 and finish growing to Stage 7 (ready)
    const { nextState: afterFert2 } = applyFarmIntent(
      step2.nextState,
      decideNextAction(step2.nextState)
    );
    const step3 = advanceFarmRealtime(
      afterFert2,
      2 * 3600 * 1000,
      { hour: 14, minute: 0, isRaining: false },
      "2026-12-03"
    );
    expect(step3.nextState.plots[0].stage).toBe("ready");
    expect(step3.nextState.plots[0].growthStage).toBe(7);

    // Manual harvest only: Milo NEVER auto-harvests!
    const afterRipeIntent = decideNextAction(step3.nextState, {
      hour: 14,
      minute: 0,
      isRaining: false,
    });
    expect(afterRipeIntent.action).not.toBe("harvest");
  });

  it("handles real-time animal energy, dawn coop-only egg laying, and daily limits", () => {
    const state = makeState({
      animals: [
        {
          id: "c1",
          kind: "chicken",
          stage: "adult",
          growth: 100,
          energy: 80,
          eggProgress: 0,
          lastEggDate: null,
        },
      ],
      eggs: [],
    });

    // At 05:15 dawn with energy >= 70 -> lays 1 egg in coop and deducts 40 energy
    const dawnRes = advanceFarmRealtime(
      state,
      1800 * 1000,
      { hour: 5, minute: 15, isRaining: false },
      "2026-12-03"
    );
    expect(dawnRes.laidEgg).toBe(true);
    expect(dawnRes.nextState.eggs).toHaveLength(1);
    expect(dawnRes.nextState.eggs[0].inCoop).toBe(true);
    expect(dawnRes.nextState.animals[0].lastEggDate).toBe("2026-12-03");
    expect(dawnRes.nextState.animals[0].energy).toBeLessThanOrEqual(40);

    // Same day again even if energy boosted -> will NOT lay a 2nd egg same day
    dawnRes.nextState.animals[0].energy = 90;
    const sameDayRes = advanceFarmRealtime(
      dawnRes.nextState,
      1800 * 1000,
      { hour: 5, minute: 45, isRaining: false },
      "2026-12-03"
    );
    expect(sameDayRes.laidEgg).toBe(false);
    expect(sameDayRes.nextState.eggs).toHaveLength(1);
  });

  it("routes Milo around plot corridors without crossing over plots", () => {
    const path = buildCorridorPath({ x: 68, y: 132 }, { x: 504, y: 120 });
    expect(path.length).toBeGreaterThanOrEqual(2);
    for (const wp of path) {
      const insidePlot =
        wp.x > 162 && wp.x < 476 && wp.y > 62 && wp.y < 160 && Math.abs(wp.y - 111) > 2;
      expect(insidePlot).toBe(false);
    }
  });

  it("respects sleep, mealtime, rain shelter, and progressive crop unlocks", () => {
    expect(isSleepTime(23, 0)).toBe(true);
    expect(isMealTime(12, 0)).toBe(true);
    expect(getUnlockedCrops(1)).toEqual(["wheat", "carrot"]);
    expect(getUnlockedCrops(5)).toHaveLength(6);

    const state = makeState({ wood: 50 });
    expect(
      decideNextAction(state, { hour: 23, minute: 10, isRaining: false }).action
    ).toBe("sleep");
    expect(
      decideNextAction(state, { hour: 15, minute: 0, isRaining: true }).action
    ).toBe("shelter_rain");
  });
});
