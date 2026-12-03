import { describe, expect, it } from "vitest";
import { createInitialFarmPlots } from "@/lib/db/schema";
import {
  advanceCropGrowth,
  applyFarmIntent,
  decideNextAction,
  type FarmSimState,
} from "@/lib/farm-engine";

function makeState(overrides: Partial<FarmSimState> = {}): FarmSimState {
  return {
    level: 1,
    seeds: 2,
    water: 2,
    wood: 1,
    food: 1,
    energy: 80,
    plots: createInitialFarmPlots(),
    ...overrides,
  };
}

describe("Mini-Farm Engine (Đại-01)", () => {
  it("prioritizes eating when energy < 30 and food > 0", () => {
    const state = makeState({ energy: 20, food: 2, wood: 10 });
    const intent = decideNextAction(state);
    expect(intent.action).toBe("eat");
    const { nextState } = applyFarmIntent(state, intent);
    expect(nextState.food).toBe(1);
    expect(nextState.energy).toBe(55);
  });

  it("prioritizes upgrading house and unlocking next plot when wood is sufficient", () => {
    const state = makeState({ level: 1, wood: 4, energy: 80 });
    const intent = decideNextAction(state);
    expect(intent.action).toBe("upgrade");
    const { nextState } = applyFarmIntent(state, intent);
    expect(nextState.level).toBe(2);
    expect(nextState.wood).toBe(0);
    expect(nextState.plots[4].unlocked).toBe(true);
    expect(nextState.plots[5].unlocked).toBe(false);
  });

  it("harvests ready crops for +2 food", () => {
    const plots = createInitialFarmPlots();
    plots[0].stage = "ready";
    plots[0].growth = 100;
    const state = makeState({ plots, food: 0 });
    const intent = decideNextAction(state);
    expect(intent.action).toBe("harvest");
    expect(intent.targetPlotIndex).toBe(0);
    const { nextState } = applyFarmIntent(state, intent);
    expect(nextState.food).toBe(2);
    expect(nextState.plots[0].stage).toBe("empty");
  });

  it("plants empty plot then waters planted plot", () => {
    const plots = createInitialFarmPlots();
    plots[0].stage = "empty";
    plots[0].growth = 0;

    const state1 = makeState({ plots, seeds: 1, water: 1 });
    const intent1 = decideNextAction(state1);
    expect(intent1.action).toBe("plant");
    const { nextState: state2 } = applyFarmIntent(state1, intent1);
    expect(state2.seeds).toBe(0);
    expect(state2.plots[0].stage).toBe("planted");

    const intent2 = decideNextAction(state2);
    expect(intent2.action).toBe("water");
    const { nextState: state3 } = applyFarmIntent(state2, intent2);
    expect(state3.water).toBe(0);
    expect(state3.plots[0].stage).toBe("watered");
  });

  it("advances watered crop growth to ready at 100%", () => {
    const plots = createInitialFarmPlots();
    plots[0].stage = "watered";
    plots[0].growth = 90;
    const res = advanceCropGrowth(plots, 15);
    expect(res.newlyReady).toBe(true);
    expect(res.plots[0].stage).toBe("ready");
    expect(res.plots[0].growth).toBe(100);
  });
});
