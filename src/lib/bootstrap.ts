import type { DailySlogan } from "@/lib/slogan";
import type { ChatMessage, DailyNote, Task, YoutubeTrack } from "@/lib/types";
import type { WeatherPayload } from "@/lib/weather-cache";

export interface BootstrapChatData {
  messages?: ChatMessage[];
  contextEpoch?: number;
  memoryCount?: number;
  todayDone?: number;
  todayTotal?: number;
  remainingMessages?: number;
}

export interface BootstrapPayload {
  mode: "owner" | "guest";
  today: string;
  ownerName: string;
  weather: { city: string; lat: number; lon: number };
  pomodoro: { focusMinutes: number; breakMinutes: number };
  dayResetHour: number;
  aiConfigured: boolean;
  appRelease: string;
  weatherData: WeatherPayload | null;
  weatherStale: boolean;
  slogan: DailySlogan | null;
  sloganStale: boolean;
  selectedTasks?: Task[];
  weekTasks?: Task[];
  monthTasks?: Task[];
  yesterdayUnfinished?: Task[];
  todayFocusCount?: number;
  youtubeTracks?: YoutubeTrack[];
  dailyNote?: DailyNote;
  chat?: BootstrapChatData;
}

/**
 * Inline <head> script that kicks off GET /api/bootstrap at t=0
 * in parallel with JS bundle download and React hydration.
 */
export const BOOTSTRAP_PRELOAD_SCRIPT = `(function(){try{window.__fcBootstrapPromise=fetch("/api/bootstrap",{credentials:"same-origin"}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});}catch(e){}})();`;

declare global {
  interface Window {
    __fcBootstrapPromise?: Promise<BootstrapPayload | null>;
  }
}
