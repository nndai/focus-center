export type TaskStatus = "todo" | "done";

export interface Task {
  id: string;
  title: string;
  task_date: string; // YYYY-MM-DD
  scheduled_time: string | null; // HH:mm optional
  status: TaskStatus;
  reward_claimed: number; // 0 | 1
  carried_from_id: string | null;
  sort_order: number;
  is_deleted: number; // 0 | 1
  created_at: string;
  completed_at: string | null;
}

export interface DailyNote {
  id: string;
  note_date: string; // YYYY-MM-DD (UNIQUE)
  content: string;
  updated_at: string;
}

export interface YoutubeTrack {
  id: string;
  title: string;
  youtube_url: string;
  video_id: string;
  sort_order: number;
  created_at: string;
}

export interface FocusSession {
  id: string;
  session_date: string; // YYYY-MM-DD
  mode: "focus" | "break";
  duration_sec: number;
  completed: number; // 0 | 1
  started_at: string;
  ended_at: string;
}

export type PlotStage = "empty" | "planted" | "watered" | "ready";

export type CropType =
  | "wheat"
  | "carrot"
  | "tomato"
  | "strawberry"
  | "sunflower"
  | "pumpkin";

export type CropStageIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type SeedBag = Record<CropType, number>;

export interface FarmPlot {
  index: number;
  stage: PlotStage;
  crop: string;
  growth: number; // 0..100
  growthStage: CropStageIndex; // 0..7
  fertilizedCount: number; // 0, 1, or 2 (gates at stage 2 and stage 4)
  unlocked: boolean;
}

export type AnimalKind = "chicken" | "duck";
export type AnimalStage = "chick" | "adult";

export interface FarmAnimal {
  id: string;
  kind: AnimalKind;
  stage: AnimalStage;
  growth: number; // 0..100 (at 100 -> adult)
  energy: number; // 0..100
  eggProgress: number; // legacy/aux
  lastEggDate: string | null; // YYYY-MM-DD
}

export interface FarmEgg {
  id: string;
  kind: AnimalKind;
  x: number;
  y: number;
  hatchProgress: number; // 0..100
  inCoop: boolean;
}

export interface FarmRewardResult {
  seeds?: { crop: CropType; amount: number };
  wood?: number;
  fertilizer?: number;
  feed?: number;
  energy?: number;
  summaryText: string;
}

export interface FarmState {
  id: string;
  name: string;
  level: number;
  seeds: number; // total count or legacy
  water: number; // legacy
  feed: number;
  fertilizer: number;
  wood: number;
  food: number;
  energy: number;
  plots_json: string;
  animals_json: string;
  eggs_json: string;
  seed_bag_json: string;
  compost_progress: number;
  last_tick_at: string;
  updated_at: string;
}

export interface ParsedFarmState
  extends Omit<
    FarmState,
    "plots_json" | "animals_json" | "eggs_json" | "seed_bag_json"
  > {
  plots: FarmPlot[];
  animals: FarmAnimal[];
  eggs: FarmEgg[];
  seedBag: SeedBag;
}

// ~6-month consistent daily task progression (total 200 rare Wood)
export const UPGRADE_WOOD_COSTS = [0, 15, 35, 60, 90] as const;

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  context_epoch: number;
  created_at: string;
}

export interface AuthStatus {
  mode: "owner" | "guest";
  aiConfigured: boolean;
  guestRemainingMessages?: number;
}
