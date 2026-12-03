import { UPGRADE_WOOD_COSTS, type FarmPlot } from "@/lib/types";

export interface FarmSimState {
  level: number;
  seeds: number;
  water: number;
  wood: number;
  food: number;
  energy: number;
  plots: FarmPlot[];
}

export type FarmActionType =
  | "eat"
  | "upgrade"
  | "harvest"
  | "water"
  | "plant"
  | "patrol";

export interface FarmIntent {
  action: FarmActionType;
  targetPlotIndex: number | null; // null = cabin
  thought: string;
}

export function unlockedPlotsForLevel(level: number): number {
  return Math.min(8, Math.max(4, 3 + level));
}

export function decideNextAction(state: FarmSimState): FarmIntent {
  // 1. Eat if low energy and food available
  if (state.energy < 30 && state.food > 0) {
    return {
      action: "eat",
      targetPlotIndex: null,
      thought: "Ăn nông sản +35 NL",
    };
  }

  // 2. Upgrade cabin if enough wood and below max level (LV.5)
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

  // 3. Harvest ready crops
  const readyPlot = state.plots.find((p) => p.unlocked && p.stage === "ready");
  if (readyPlot) {
    return {
      action: "harvest",
      targetPlotIndex: readyPlot.index,
      thought: `Thu hoạch ô #${readyPlot.index + 1}`,
    };
  }

  // 4. Water planted crops if water > 0
  if (state.water > 0) {
    const plantedPlot = state.plots.find(
      (p) => p.unlocked && p.stage === "planted"
    );
    if (plantedPlot) {
      return {
        action: "water",
        targetPlotIndex: plantedPlot.index,
        thought: `Tưới ô #${plantedPlot.index + 1}`,
      };
    }
  }

  // 5. Plant empty unlocked plot if seeds > 0
  if (state.seeds > 0) {
    const emptyPlot = state.plots.find((p) => p.unlocked && p.stage === "empty");
    if (emptyPlot) {
      return {
        action: "plant",
        targetPlotIndex: emptyPlot.index,
        thought: `Gieo hạt ô #${emptyPlot.index + 1}`,
      };
    }
  }

  // 6. Patrol / rest
  return {
    action: "patrol",
    targetPlotIndex: null,
    thought: "Trông coi nông trại...",
  };
}

export function applyFarmIntent(
  state: FarmSimState,
  intent: FarmIntent
): { nextState: FarmSimState; log: string; burstColor?: string } {
  const plots = state.plots.map((p) => ({ ...p }));

  if (intent.action === "eat" && state.food > 0) {
    return {
      nextState: {
        ...state,
        food: state.food - 1,
        energy: Math.min(100, state.energy + 35),
        plots,
      },
      log: "Đại-01 vừa ăn nông sản để hồi 35 năng lượng.",
      burstColor: "#73DACA",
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
        },
        log: `Nông trại nâng cấp lên LV.${nextLevel} (+1 ô đất mới)!`,
        burstColor: "#7AA2F7",
      };
    }
  }

  if (intent.action === "harvest" && intent.targetPlotIndex !== null) {
    const plot = plots[intent.targetPlotIndex];
    if (plot && plot.stage === "ready") {
      plot.stage = "empty";
      plot.growth = 0;
      return {
        nextState: {
          ...state,
          food: state.food + 2,
          energy: Math.max(5, state.energy - 3),
          plots,
        },
        log: `Thu hoạch ô #${plot.index + 1}: +2 Nông sản!`,
        burstColor: "#E0AF68",
      };
    }
  }

  if (
    intent.action === "water" &&
    intent.targetPlotIndex !== null &&
    state.water > 0
  ) {
    const plot = plots[intent.targetPlotIndex];
    if (plot && plot.stage === "planted") {
      plot.stage = "watered";
      plot.growth = Math.max(plot.growth, 10);
      return {
        nextState: {
          ...state,
          water: state.water - 1,
          energy: Math.max(5, state.energy - 2),
          plots,
        },
        log: `Đã tưới nước cho ô #${plot.index + 1}.`,
        burstColor: "#7DCFFF",
      };
    }
  }

  if (
    intent.action === "plant" &&
    intent.targetPlotIndex !== null &&
    state.seeds > 0
  ) {
    const plot = plots[intent.targetPlotIndex];
    if (plot && plot.unlocked && plot.stage === "empty") {
      plot.stage = "planted";
      plot.growth = 0;
      return {
        nextState: {
          ...state,
          seeds: state.seeds - 1,
          energy: Math.max(5, state.energy - 2),
          plots,
        },
        log: `Đã gieo hạt tại ô #${plot.index + 1}.`,
        burstColor: "#73DACA",
      };
    }
  }

  return {
    nextState: { ...state, plots },
    log: "Đại-01 đang tuần tra quanh nông trại.",
  };
}

export function advanceCropGrowth(
  plots: FarmPlot[],
  deltaGrowth: number
): { plots: FarmPlot[]; newlyReady: boolean } {
  let newlyReady = false;
  const next = plots.map((p) => {
    if (!p.unlocked || p.stage !== "watered") return p;
    const nextGrowth = Math.min(100, p.growth + deltaGrowth);
    if (nextGrowth >= 100) {
      newlyReady = true;
      return { ...p, growth: 100, stage: "ready" as const };
    }
    return { ...p, growth: nextGrowth };
  });
  return { plots: next, newlyReady };
}
