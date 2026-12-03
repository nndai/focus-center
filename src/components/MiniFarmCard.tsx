"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Cloud,
  CloudRain,
  Egg,
  FlaskConical,
  Moon,
  Pause,
  Play,
  Sprout,
  Sun,
  Trees,
  Wheat,
  Zap,
} from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { getTodayDateStr, getVnTimeParts } from "@/lib/date";
import {
  advanceFarmRealtime,
  ALL_CROPS,
  applyFarmIntent,
  buildCorridorPath,
  CROP_CONFIG,
  decideNextAction,
  getCropYield,
  getMaxChickens,
  getMaxDucks,
  getPlotNeedsFertilizer,
  isNightTime,
  isSleepTime,
  SEEDS_PER_PLOT,
  SLEEP_REMINDERS,
  STAGE_LABELS,
  totalSeedsInBag,
  type FarmIntent,
  type FarmSimState,
  type Waypoint,
} from "@/lib/farm-engine";
import {
  CROP_LABELS,
  drawChickenCoop,
  drawPixelCabin,
  drawPixelCrop,
  getFarmSpriteSheet,
  type CropType,
} from "@/lib/farm-sprites";
import {
  drawFarmSky,
  drawSkyAtmosphereOverlay,
  getSkyAtmosphere,
  rgbaCss,
  rgbCss,
} from "@/lib/farm-sky";
import { UPGRADE_WOOD_COSTS, type SeedBag } from "@/lib/types";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface FloatingIcon {
  x: number;
  y: number;
  life: number;
  text?: string;
  heart?: boolean;
}

interface AnimalVisual {
  id: string;
  kind: "chicken" | "duck";
  x: number;
  y: number;
  facingLeft: boolean;
  walkPhase: number;
  pecking: number;
  isStray: boolean;
  strayTimer: number;
  strayTargetX: number;
  strayTargetY: number;
  insideCoop: boolean;
}

const LOGICAL_W = 660;
const LOGICAL_H = 184;

const COOP_POS = { x: 138, y: 46 };
const CABIN_POS = { x: 68, y: 112 };
const CABIN_DOOR = { x: 68, y: 132 };
const POND_POS = { x: 574, y: 120 };
const POND_SHORE = { x: 504, y: 120 };

const PLOT_W = 64;
const PLOT_H = 34;
const PLOT_POSITIONS = [
  { x: 204, y: 84 },
  { x: 282, y: 84 },
  { x: 360, y: 84 },
  { x: 438, y: 84 },
  { x: 204, y: 136 },
  { x: 282, y: 136 },
  { x: 360, y: 136 },
  { x: 438, y: 136 },
];

const FLOWERS = [
  { x: 24, y: 154, c: "#F7768E" },
  { x: 126, y: 156, c: "#FFE082" },
  { x: 156, y: 74, c: "#7DCFFF" },
  { x: 492, y: 58, c: "#F7768E" },
  { x: 514, y: 162, c: "#FFE082" },
  { x: 628, y: 70, c: "#7DCFFF" },
];

const FIREFLIES = Array.from({ length: 10 }, (_, i) => ({
  baseX: 40 + i * 62,
  baseY: 46 + ((i * 37) % 115),
  phase: i * 1.1,
}));

const RAINDROPS = Array.from({ length: 32 }, (_, i) => ({
  x: (i * 47) % LOGICAL_W,
  y: (i * 29) % LOGICAL_H,
  speed: 3.6 + (i % 3) * 0.8,
}));

/**
 * Interactive 2D pixel-art farm card featuring Milo AI, 24h linear sky, real-time crops, and animals.
 */
export function MiniFarmCard() {
  const { farmState, farmToast, saveFarmSnapshot } = useFocus();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<FarmSimState | null>(null);
  const npcPosRef = useRef({ x: CABIN_DOOR.x + 28, y: CABIN_DOOR.y, inside: false });
  const animalVisualsRef = useRef<Map<string, AnimalVisual>>(new Map());
  const floatingRef = useRef<FloatingIcon[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const hoveredPlotRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const pausedRef = useRef(false);
  const speedRef = useRef<1 | 2>(1);
  const preferredCropRef = useRef<CropType>("wheat");
  const weatherCodeRef = useRef<number>(2);
  const strollRequestRef = useRef(false);

  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [seedBagOpen, setSeedBagOpen] = useState(false);
  const [preferredCrop, setPreferredCrop] = useState<CropType>("wheat");
  const [weatherCode, setWeatherCode] = useState(2);
  const lastClockRef = useRef("");
  const [clockInfo, setClockInfo] = useState({ label: "", isNight: false });

  const lastOverlayKeyRef = useRef("");
  const [overlay, setOverlay] = useState<{
    houseBubble: string;
    houseIsNight: boolean;
    miloThought: string;
    miloX: number;
    miloY: number;
    hoverInfo: string;
  }>({
    houseBubble: "",
    houseIsNight: false,
    miloThought: "",
    miloX: 0,
    miloY: 0,
    hoverInfo: "",
  });

  const [hud, setHud] = useState({
    level: 1,
    seeds: 14,
    fertilizer: 2,
    feed: 3,
    wood: 2,
    food: 2,
    energy: 80,
    chickens: 1,
    ducks: 1,
    seedBag: {
      wheat: 10,
      carrot: 4,
      tomato: 0,
      strawberry: 0,
      sunflower: 0,
      pumpkin: 0,
    } as SeedBag,
  });

  function syncHudFromSim(sim: FarmSimState) {
    setHud({
      level: sim.level,
      seeds: totalSeedsInBag(sim.seedBag),
      fertilizer: sim.fertilizer,
      feed: sim.feed,
      wood: sim.wood,
      food: sim.food,
      energy: Math.round(sim.energy),
      chickens: sim.animals.filter((a) => a.kind === "chicken").length,
      ducks: sim.animals.filter((a) => a.kind === "duck").length,
      seedBag: { ...sim.seedBag },
    });
  }

  // Real-time weather polling every 15 minutes
  useEffect(() => {
    let active = true;
    const fetchWeather = () => {
      fetch("/api/weather")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!active || !d?.current) return;
          const code = d.current.weatherCode ?? 2;
          weatherCodeRef.current = code;
          setWeatherCode(code);
        })
        .catch(() => {});
    };
    fetchWeather();
    const timer = setInterval(fetchWeather, 15 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Sync external farm rewards & perform initial offline real-time catch-up
  useEffect(() => {
    if (!farmState) return;
    const vn = getVnTimeParts();
    const isRaining = weatherCodeRef.current >= 51;

    if (!simRef.current) {
      const base: FarmSimState = {
        level: farmState.level,
        seeds: totalSeedsInBag(farmState.seedBag),
        feed: farmState.feed,
        fertilizer: farmState.fertilizer,
        wood: farmState.wood,
        food: farmState.food,
        energy: farmState.energy,
        plots: farmState.plots.map((p) => ({ ...p })),
        animals: farmState.animals.map((a) => ({ ...a })),
        eggs: farmState.eggs.map((e) => ({ ...e })),
        seedBag: { ...farmState.seedBag },
        compostProgress: farmState.compost_progress,
        lastTickAt: farmState.last_tick_at || new Date().toISOString(),
      };
      const lastMs = Date.parse(base.lastTickAt);
      const elapsedMs = Number.isFinite(lastMs) ? Math.max(0, Date.now() - lastMs) : 0;
      const caught = advanceFarmRealtime(
        base,
        elapsedMs,
        { hour: vn.hour, minute: vn.minute, isRaining },
        getTodayDateStr()
      );
      simRef.current = caught.nextState;
      if (caught.changed) dirtyRef.current = true;
    } else {
      const sim = simRef.current;
      // Merge upward external rewards from Tasks & Pomodoro
      for (const c of ALL_CROPS) {
        sim.seedBag[c] = Math.max(sim.seedBag[c] ?? 0, farmState.seedBag[c] ?? 0);
      }
      sim.seeds = totalSeedsInBag(sim.seedBag);
      sim.feed = Math.max(sim.feed, farmState.feed);
      sim.fertilizer = Math.max(sim.fertilizer, farmState.fertilizer);
      sim.wood = Math.max(sim.wood, farmState.wood);
      sim.energy = Math.max(sim.energy, farmState.energy);
    }
    syncHudFromSim(simRef.current);
  }, [farmState]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    preferredCropRef.current = preferredCrop;
  }, [preferredCrop]);

  function getLogicalCoords(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }

  function handleCanvasMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const pt = getLogicalCoords(e);
    if (!pt) return;
    let found: number | null = null;
    for (let i = 0; i < PLOT_POSITIONS.length; i++) {
      const p = PLOT_POSITIONS[i];
      if (
        pt.x >= p.x - PLOT_W / 2 &&
        pt.x <= p.x + PLOT_W / 2 &&
        pt.y >= p.y - PLOT_H / 2 &&
        pt.y <= p.y + PLOT_H / 2
      ) {
        found = i;
        break;
      }
    }
    hoveredPlotRef.current = found;
  }

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const pt = getLogicalCoords(e);
    const sim = simRef.current;
    if (!pt || !sim) return;

    // 1. Click Milo -> heart, or Click Cabin while Milo is indoors -> stroll around farm
    const npc = npcPosRef.current;
    if (!npc.inside && Math.hypot(pt.x - npc.x, pt.y - (npc.y - 12)) < 22) {
      floatingRef.current.push({
        x: npc.x - 6,
        y: npc.y - 34,
        life: 36,
        heart: true,
      });
      return;
    }

    if (
      npc.inside &&
      Math.abs(pt.x - CABIN_POS.x) < 36 &&
      Math.abs(pt.y - CABIN_POS.y) < 30
    ) {
      const vn = getVnTimeParts();
      const sleepNow = isSleepTime(vn.hour, vn.minute);
      const isRaining = weatherCodeRef.current >= 51;
      if (sleepNow) {
        floatingRef.current.push({
          x: CABIN_POS.x,
          y: CABIN_POS.y - 30,
          life: 40,
          text: "Milo đang ngủ...",
        });
      } else if (isRaining) {
        floatingRef.current.push({
          x: CABIN_POS.x,
          y: CABIN_POS.y - 30,
          life: 40,
          text: "Đang mưa to lắm...",
        });
      } else {
        strollRequestRef.current = true;
      }
      return;
    }

    // 2. Click Chicken / Duck -> cute reaction
    for (const av of animalVisualsRef.current.values()) {
      if (av.insideCoop) continue;
      if (Math.hypot(pt.x - av.x, pt.y - (av.y - 4)) < 14) {
        floatingRef.current.push({
          x: av.x,
          y: av.y - 14,
          life: 28,
          text: av.kind === "chicken" ? "Cục tác!" : "Quạc quạc!",
        });
        return;
      }
    }

    // 3. MANUAL HARVEST ONLY: Click a ready plot -> harvest (+yieldFood)!
    for (let i = 0; i < PLOT_POSITIONS.length; i++) {
      const pos = PLOT_POSITIONS[i];
      if (
        pt.x >= pos.x - PLOT_W / 2 &&
        pt.x <= pos.x + PLOT_W / 2 &&
        pt.y >= pos.y - PLOT_H / 2 &&
        pt.y <= pos.y + PLOT_H / 2
      ) {
        const plot = sim.plots[i];
        if (plot && plot.unlocked && plot.stage === "ready") {
          const amount = getCropYield(plot.crop);
          plot.stage = "empty";
          plot.growth = 0;
          plot.growthStage = 0;
          plot.fertilizedCount = 0;
          sim.food += amount;
          dirtyRef.current = true;
          floatingRef.current.push({
            x: pos.x,
            y: pos.y - 14,
            life: 36,
            text: `+${amount} Nông sản`,
          });
          for (let k = 0; k < 12; k++) {
            particlesRef.current.push({
              x: pos.x,
              y: pos.y,
              vx: (Math.random() - 0.5) * 2.5,
              vy: (Math.random() - 1.2) * 2.2,
              life: 24,
              color: "#FFE082",
            });
          }
          syncHudFromSim(sim);
          saveFarmSnapshot(sim);
        }
        break;
      }
    }
  }

  // Main 2D Real-Time Game Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sprites = getFarmSpriteSheet();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = LOGICAL_W * dpr;
    canvas.height = LOGICAL_H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const npc = {
      x: CABIN_DOOR.x + 28,
      y: CABIN_DOOR.y,
      facingLeft: false,
      animPhase: 0,
      workTimer: 24,
      thought: "",
      houseBubble: "",
      insideHouse: false,
      hasScoopedWater: false,
      intent: null as FarmIntent | null,
      waypoints: [] as Waypoint[],
      state: "idle" as
        | "idle"
        | "walking"
        | "scooping"
        | "acting"
        | "indoors"
        | "strolling",
    };

    const chickenFlock = {
      goalX: 146,
      goalY: 162,
      waitTimer: 90,
    };

    let tickCount = 0;

    function syncAnimalVisuals(sim: FarmSimState) {
      const map = animalVisualsRef.current;
      const validIds = new Set(sim.animals.map((a) => a.id));
      for (const id of map.keys()) {
        if (!validIds.has(id)) map.delete(id);
      }
      for (const a of sim.animals) {
        if (!map.has(a.id)) {
          const isChicken = a.kind === "chicken";
          map.set(a.id, {
            id: a.id,
            kind: a.kind,
            x: isChicken
              ? COOP_POS.x + (Math.random() - 0.5) * 24
              : POND_POS.x + (Math.random() - 0.5) * 32,
            y: isChicken
              ? COOP_POS.y + 18 + Math.random() * 10
              : POND_POS.y + (Math.random() - 0.5) * 14,
            facingLeft: false,
            walkPhase: Math.random() * 6,
            pecking: 0,
            isStray: false,
            strayTimer: 0,
            strayTargetX: 300,
            strayTargetY: 162,
            insideCoop: false,
          });
        }
      }
    }

    function sendMiloTo(dest: Waypoint) {
      npc.waypoints = buildCorridorPath({ x: npc.x, y: npc.y }, dest);
      npc.state = "walking";
    }

    function step() {
      const sim = simRef.current;
      if (!sim || pausedRef.current) return;

      syncAnimalVisuals(sim);
      const vn = getVnTimeParts();
      const isRaining = weatherCodeRef.current >= 51;
      const env = { hour: vn.hour, minute: vn.minute, isRaining };
      const nightNow = isNightTime(vn.hour, vn.minute);
      const sleepNow = isSleepTime(vn.hour, vn.minute);

      const mult = speedRef.current;
      for (let s = 0; s < mult; s++) {
        tickCount++;
        npc.animPhase += 0.16;

        // Raindrops
        if (isRaining) {
          for (const drop of RAINDROPS) {
            drop.x -= drop.speed * 0.35;
            drop.y += drop.speed;
            if (drop.y > LOGICAL_H) {
              drop.y = 0;
              drop.x = Math.random() * (LOGICAL_W + 60);
            }
          }
        }

        // --- MILO REAL-TIME AI ---
        if (npc.state === "indoors") {
          if (strollRequestRef.current) {
            strollRequestRef.current = false;
            if (!sleepNow && !isRaining) {
              npc.insideHouse = false;
              npc.houseBubble = "";
              npc.x = CABIN_DOOR.x;
              npc.y = CABIN_DOOR.y + 4;
              npc.intent = null;
              npc.thought = "Đi thăm nông trại...";
              const stop1: Waypoint = { x: 320, y: 111 };
              const stop2: Waypoint = POND_SHORE;
              const stop3: Waypoint = { x: COOP_POS.x + 12, y: COOP_POS.y + 22 };
              const stop4: Waypoint = { x: CABIN_DOOR.x + 24, y: CABIN_DOOR.y + 4 };
              npc.waypoints = [
                ...buildCorridorPath(CABIN_DOOR, stop1),
                ...buildCorridorPath(stop1, stop2),
                ...buildCorridorPath(stop2, stop3),
                ...buildCorridorPath(stop3, stop4),
              ];
              npc.state = "strolling";
              continue;
            }
          }
          npc.workTimer -= 1;
          if (sleepNow) {
            const msgIdx = Math.floor(tickCount / 220) % SLEEP_REMINDERS.length;
            npc.houseBubble = SLEEP_REMINDERS[msgIdx];
            if (tickCount % 55 === 0) {
              floatingRef.current.push({
                x: CABIN_POS.x + 12,
                y: CABIN_POS.y - 30,
                life: 32,
                text: "Zzz",
              });
            }
          } else if (isRaining) {
            npc.houseBubble = "Trời mưa, vào nhà trú thôi...";
          } else if (npc.intent?.action === "eat") {
            npc.houseBubble = "Đang ăn cơm trong nhà...";
          } else {
            npc.houseBubble = "Nghỉ ngơi trong nhà";
          }

          if (npc.workTimer <= 0) {
            if (npc.intent?.action === "eat") {
              const res = applyFarmIntent(sim, npc.intent);
              simRef.current = res.nextState;
              dirtyRef.current = true;
              syncHudFromSim(res.nextState);
              npc.intent = null;
            }
            const nextIntent = decideNextAction(
              simRef.current!,
              env,
              preferredCropRef.current
            );
            if (
              ["sleep", "shelter_rain", "rest_home", "eat"].includes(
                nextIntent.action
              )
            ) {
              npc.intent = nextIntent;
              npc.workTimer = nextIntent.action === "eat" ? 75 : 55;
            } else {
              npc.insideHouse = false;
              npc.houseBubble = "";
              npc.x = CABIN_DOOR.x;
              npc.y = CABIN_DOOR.y + 4;
              npc.state = "idle";
              npc.workTimer = 8;
            }
          }
        } else if (npc.state === "idle") {
          npc.workTimer -= 1;
          if (npc.workTimer <= 0) {
            const intent = decideNextAction(
              sim,
              env,
              preferredCropRef.current
            );
            npc.intent = intent;
            npc.hasScoopedWater = false;
            npc.thought = intent.thought;

            if (
              ["sleep", "shelter_rain", "eat", "rest_home", "upgrade"].includes(
                intent.action
              )
            ) {
              sendMiloTo(CABIN_DOOR);
            } else if (intent.action === "water") {
              npc.thought = "Ra hồ múc nước...";
              sendMiloTo(POND_SHORE);
            } else if (intent.action === "feed_animals") {
              sendMiloTo({ x: COOP_POS.x + 8, y: COOP_POS.y + 22 });
            } else if (intent.action === "collect_egg") {
              sendMiloTo({ x: COOP_POS.x + 12, y: COOP_POS.y + 18 });
            } else if (intent.targetPlotIndex !== null) {
              const pos = PLOT_POSITIONS[intent.targetPlotIndex];
              // Stand cleanly at the aisle edge beside the plot (y + 22 or y - 22)
              const standY = intent.targetPlotIndex < 4 ? pos.y + 26 : pos.y + 26;
              sendMiloTo({ x: pos.x, y: Math.min(166, standY) });
            }
          }
        } else if (npc.state === "walking") {
          const target = npc.waypoints[0];
          if (!target) {
            npc.state = "idle";
            npc.workTimer = 10;
          } else {
            const dx = target.x - npc.x;
            const dy = target.y - npc.y;
            if (Math.abs(dx) > 0.8) npc.facingLeft = dx < 0;
            const dist = Math.hypot(dx, dy);
            if (dist < 4) {
              npc.x = target.x;
              npc.y = target.y;
              npc.waypoints.shift();
              if (npc.waypoints.length === 0) {
                if (
                  npc.intent &&
                  ["sleep", "shelter_rain", "eat", "rest_home"].includes(
                    npc.intent.action
                  )
                ) {
                  npc.insideHouse = true;
                  npc.thought = "";
                  npc.state = "indoors";
                  npc.workTimer = npc.intent.action === "eat" ? 80 : 65;
                } else if (
                  npc.intent?.action === "water" &&
                  !npc.hasScoopedWater &&
                  npc.intent.targetPlotIndex !== null
                ) {
                  npc.state = "scooping";
                  npc.workTimer = 18;
                } else {
                  npc.state = "acting";
                  npc.workTimer = 24;
                }
              }
            } else {
              const moveSpeed = isRaining ? 2.5 : 1.85;
              npc.x += (dx / dist) * moveSpeed;
              npc.y += (dy / dist) * moveSpeed;
            }
          }
        } else if (npc.state === "strolling") {
          const target = npc.waypoints[0];
          if (!target) {
            npc.state = "idle";
            npc.thought = "";
            npc.workTimer = 30;
          } else {
            const dx = target.x - npc.x;
            const dy = target.y - npc.y;
            if (Math.abs(dx) > 0.8) npc.facingLeft = dx < 0;
            const dist = Math.hypot(dx, dy);
            if (dist < 4) {
              npc.x = target.x;
              npc.y = target.y;
              npc.waypoints.shift();
              if (npc.waypoints.length === 0) {
                npc.state = "idle";
                npc.thought = "";
                npc.workTimer = 30;
              }
            } else {
              const strollSpeed = 1.55;
              npc.x += (dx / dist) * strollSpeed;
              npc.y += (dy / dist) * strollSpeed;
            }
          }
        } else if (npc.state === "scooping") {
          npc.workTimer -= 1;
          if (npc.workTimer % 6 === 0) {
            particlesRef.current.push({
              x: POND_SHORE.x + 10,
              y: POND_SHORE.y - 4,
              vx: (Math.random() - 0.5) * 1.2,
              vy: -1.4,
              life: 14,
              color: "#7DCFFF",
            });
          }
          if (
            npc.workTimer <= 0 &&
            npc.intent?.targetPlotIndex !== null &&
            npc.intent
          ) {
            npc.hasScoopedWater = true;
            const pos = PLOT_POSITIONS[npc.intent.targetPlotIndex];
            npc.thought = `Tưới ô #${npc.intent.targetPlotIndex + 1}`;
            sendMiloTo({ x: pos.x, y: Math.min(166, pos.y + 26) });
          }
        } else if (npc.state === "acting") {
          npc.workTimer -= 1;
          if (npc.intent?.action === "water" && npc.workTimer % 5 === 0) {
            particlesRef.current.push({
              x: npc.x + (npc.facingLeft ? -12 : 12),
              y: npc.y - 8,
              vx: (Math.random() - 0.5) * 0.8,
              vy: 1.3,
              life: 14,
              color: "#7DCFFF",
            });
          }
          if (npc.workTimer <= 0) {
            if (npc.intent) {
              const res = applyFarmIntent(
                sim,
                npc.intent,
                preferredCropRef.current
              );
              simRef.current = res.nextState;
              dirtyRef.current = true;
              if (res.burstColor) {
                for (let i = 0; i < 10; i++) {
                  particlesRef.current.push({
                    x: npc.x,
                    y: npc.y - 10,
                    vx: (Math.random() - 0.5) * 2.4,
                    vy: (Math.random() - 1.2) * 2.1,
                    life: 24,
                    color: res.burstColor,
                  });
                }
              }
              if (res.yieldText) {
                floatingRef.current.push({
                  x: npc.x,
                  y: npc.y - 24,
                  life: 32,
                  text: res.yieldText,
                });
              }
              syncHudFromSim(res.nextState);
            }
            npc.intent = null;
            npc.state = "idle";
            npc.workTimer = 18;
          }
        }

        npcPosRef.current = { x: npc.x, y: npc.y, inside: npc.insideHouse };

        // --- CHICKEN FLOCK AI (Sleep in coop at night/rain, graze in flock by day) ---
        const chickensSleepOrShelter = nightNow || isRaining;
        if (!chickensSleepOrShelter) {
          chickenFlock.waitTimer -= 1;
          if (chickenFlock.waitTimer <= 0) {
            chickenFlock.waitTimer = 150 + Math.floor(Math.random() * 110);
            const zones = [
              { x: 144, y: 68 },
              { x: 138, y: 162 },
              { x: 256, y: 168 },
              { x: 386, y: 168 },
              { x: 486, y: 158 },
            ];
            const z = zones[Math.floor(Math.random() * zones.length)];
            chickenFlock.goalX = z.x + (Math.random() - 0.5) * 22;
            chickenFlock.goalY = z.y + (Math.random() - 0.5) * 8;
          }
        }

        const chickenVisuals = Array.from(
          animalVisualsRef.current.values()
        ).filter((a) => a.kind === "chicken");
        const currentStrays = chickenVisuals.filter((c) => c.isStray).length;

        chickenVisuals.forEach((cv, idx) => {
          if (chickensSleepOrShelter) {
            const dx = COOP_POS.x - cv.x;
            const dy = COOP_POS.y + 6 - cv.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 6) {
              cv.insideCoop = true;
            } else {
              cv.insideCoop = false;
              cv.facingLeft = dx < 0;
              cv.x += (dx / dist) * 0.9;
              cv.y += (dy / dist) * 0.9;
              cv.walkPhase += 0.16;
            }
            return;
          }

          cv.insideCoop = false;
          if (cv.isStray) {
            cv.strayTimer -= 1;
            if (cv.strayTimer <= 0) cv.isStray = false;
          } else if (
            chickenVisuals.length >= 2 &&
            currentStrays < Math.min(2, chickenVisuals.length - 1) &&
            tickCount % 190 === (idx * 37) % 190 &&
            Math.random() < 0.35
          ) {
            cv.isStray = true;
            cv.strayTimer = 150 + Math.floor(Math.random() * 100);
            cv.strayTargetX = 165 + Math.random() * 310;
            cv.strayTargetY = 160 + Math.random() * 14;
          }

          const angle = (idx * 2.39996) % (Math.PI * 2);
          const tx = cv.isStray
            ? cv.strayTargetX
            : chickenFlock.goalX + Math.cos(angle) * 15;
          const ty = cv.isStray
            ? cv.strayTargetY
            : chickenFlock.goalY + Math.sin(angle) * 7;

          const dx = tx - cv.x;
          const dy = ty - cv.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 4) {
            cv.facingLeft = dx < 0;
            const spd = cv.isStray ? 0.52 : 0.45;
            cv.x += (dx / dist) * spd;
            cv.y += (dy / dist) * spd;
            cv.walkPhase += 0.12;
            cv.pecking = 0;
          } else {
            cv.pecking = (cv.pecking + 1) % 60;
          }
        });

        // --- DUCK FLOCK (Sleep on sheltered bank at night, swim in formation by day) ---
        const duckAnimals = sim.animals.filter((a) => a.kind === "duck");
        const duckVisuals = duckAnimals
          .map((a) => ({ data: a, vis: animalVisualsRef.current.get(a.id)! }))
          .filter((x) => Boolean(x.vis));

        const leadDuck =
          duckVisuals.find((d) => d.data.stage === "adult") ?? duckVisuals[0];
        const tSec = tickCount * 0.03;

        duckVisuals.forEach((d, idx) => {
          const v = d.vis;
          let tx: number;
          let ty: number;
          if (nightNow) {
            // Sleep peacefully huddled on sheltered pond bank
            tx = POND_POS.x - 36 + (idx % 3) * 11;
            ty = POND_POS.y + 22 + Math.floor(idx / 3) * 7;
          } else if (d === leadDuck) {
            tx = POND_POS.x - 4 + Math.sin(tSec * 0.55) * 26;
            ty = POND_POS.y + Math.cos(tSec * 0.85) * 11;
          } else if (d.data.stage === "chick" && leadDuck) {
            const trail = (idx + 1) * 11;
            tx = leadDuck.vis.x + (leadDuck.vis.facingLeft ? trail : -trail);
            ty = leadDuck.vis.y + Math.sin(tSec * 2 + idx) * 3;
          } else {
            tx = POND_POS.x + Math.cos(tSec * 0.45 + idx * 2) * 26;
            ty = POND_POS.y + Math.sin(tSec * 0.7 + idx * 2) * 11;
          }

          if (!nightNow) {
            const pdx = tx - POND_POS.x;
            const pdy = ty - POND_POS.y;
            const norm = (pdx * pdx) / (44 * 44) + (pdy * pdy) / (20 * 20);
            if (norm > 1) {
              const scale = 1 / Math.sqrt(norm);
              tx = POND_POS.x + pdx * scale;
              ty = POND_POS.y + pdy * scale;
            }
          }

          const dx = tx - v.x;
          const dy = ty - v.y;
          if (Math.abs(dx) > 0.4) v.facingLeft = dx < 0;
          v.x += dx * 0.04;
          v.y += dy * 0.04;
        });

        // Particles & Floating text
        const parts = particlesRef.current;
        for (let i = parts.length - 1; i >= 0; i--) {
          parts[i].x += parts[i].vx;
          parts[i].y += parts[i].vy;
          parts[i].life -= 1;
          if (parts[i].life <= 0) parts.splice(i, 1);
        }
        const floats = floatingRef.current;
        for (let i = floats.length - 1; i >= 0; i--) {
          floats[i].y -= 0.4;
          floats[i].life -= 1;
          if (floats[i].life <= 0) floats.splice(i, 1);
        }
      }
    }

    function draw() {
      const sim = simRef.current;
      if (!ctx) return;

      const vn = getVnTimeParts();
      const hourFloat = vn.hour + vn.minute / 60 + vn.second / 3600;
      const isNight = isNightTime(vn.hour, vn.minute);
      const isRaining = weatherCodeRef.current >= 51;
      const sky = getSkyAtmosphere(hourFloat, isRaining, LOGICAL_W, 30);
      const t = tickCount * 0.03;

      const hh = String(vn.hour).padStart(2, "0");
      const mm = String(vn.minute).padStart(2, "0");
      const nextClockLabel = `${hh}:${mm} • ${sky.phaseLabel}`;
      const clockKey = `${nextClockLabel}|${isNight ? 1 : 0}`;
      if (clockKey !== lastClockRef.current) {
        lastClockRef.current = clockKey;
        setClockInfo({ label: nextClockLabel, isNight });
      }

      // 1. Linear 24h Sky, Sun/Moon Arcs, Stars, Hills & Drifting Clouds
      drawFarmSky(ctx, LOGICAL_W, 30, sky, isRaining, t);

      // 2. Pixel Meadow
      for (let gy = 30; gy < LOGICAL_H; gy += 16) {
        for (let gx = 0; gx < LOGICAL_W; gx += 16) {
          const alt = ((gx / 16 + gy / 16) | 0) % 2 === 0;
          ctx.fillStyle = alt ? "#2D5A3C" : "#295237";
          ctx.fillRect(gx, gy, 16, 16);
          if ((gx * 7 + gy * 13) % 11 === 0) {
            ctx.fillStyle = "#3B704B";
            ctx.fillRect(gx + 4, gy + 6, 2, 3);
            ctx.fillRect(gx + 7, gy + 5, 2, 4);
          }
        }
      }

      // Wooden Fence along meadow top
      for (let fx = 6; fx < LOGICAL_W; fx += 14) {
        ctx.fillStyle = "#6E4B32";
        ctx.fillRect(fx, 24, 4, 12);
        ctx.fillStyle = "#8C6244";
        ctx.fillRect(fx, 24, 4, 2);
      }
      ctx.fillStyle = "#7D563A";
      ctx.fillRect(0, 29, LOGICAL_W, 3);

      // Chicken Coop behind Milo's house, right along the fence (with eggs tucked inside!)
      drawChickenCoop(
        ctx,
        COOP_POS.x,
        COOP_POS.y,
        isNight,
        sim?.eggs ?? [],
        sprites.egg
      );

      // Stone stepping path
      for (const st of [
        { x: 108, y: 126, w: 12, h: 7 },
        { x: 128, y: 120, w: 14, h: 7 },
        { x: 148, y: 114, w: 12, h: 7 },
      ]) {
        ctx.fillStyle = "#566075";
        ctx.fillRect(st.x, st.y, st.w, st.h);
        ctx.fillStyle = "#6E7B94";
        ctx.fillRect(st.x + 1, st.y + 1, st.w - 3, 2);
      }

      // Wildflowers
      for (const fl of FLOWERS) {
        ctx.fillStyle = "#4EA85B";
        ctx.fillRect(fl.x, fl.y + 2, 2, 3);
        ctx.fillStyle = fl.c;
        ctx.fillRect(fl.x - 1, fl.y, 4, 3);
      }

      // Pond
      const px = POND_POS.x;
      const py = POND_POS.y;
      ctx.fillStyle = "#5E4B36";
      ctx.beginPath();
      ctx.ellipse(px, py, 58, 32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgbCss(sky.pondBase);
      ctx.beginPath();
      ctx.ellipse(px, py, 53, 27, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgbaCss(sky.pondGlint);
      const waveOff = Math.round(Math.sin(t * 2) * 4);
      ctx.fillRect(px - 24 + waveOff, py - 9, 16, 2);
      ctx.fillRect(px + 4 - waveOff, py + 7, 18, 2);
      if (sky.sun.visible || sky.moon.visible) {
        ctx.fillRect(px - 6 + Math.round(Math.cos(t * 1.6) * 3), py - 2, 10, 2);
      }
      ctx.fillStyle = "#4EA85B";
      ctx.fillRect(px + 20, py - 12, 10, 8);
      ctx.fillStyle = "#F7768E";
      ctx.fillRect(px + 23, py - 13, 4, 4);

      // 3. Z-INDEX LAYER 1: Chickens & Ducks (strictly lower z-index than crops & trees!)
      const sortedAnimals = [...(sim?.animals ?? [])].sort((a, b) => {
        const va = animalVisualsRef.current.get(a.id)?.y ?? 0;
        const vb = animalVisualsRef.current.get(b.id)?.y ?? 0;
        return va - vb;
      });
      for (const a of sortedAnimals) {
        const v = animalVisualsRef.current.get(a.id);
        if (!v || v.insideCoop) continue;
        ctx.save();
        ctx.translate(Math.round(v.x), Math.round(v.y));
        if (a.kind === "duck") {
          if (v.facingLeft) ctx.scale(-1, 1);
          const dSprite = a.stage === "chick" ? sprites.duckling : sprites.duck;
          ctx.drawImage(dSprite, -Math.round(dSprite.width / 2), -6);
        } else {
          if (!v.facingLeft) ctx.scale(-1, 1);
          const cSprite =
            a.stage === "chick"
              ? sprites.chick
              : Math.floor(v.walkPhase) % 2 === 0
              ? sprites.chicken1
              : sprites.chicken2;
          const peckY = v.pecking > 42 ? 1 : 0;
          ctx.drawImage(
            cSprite,
            -Math.round(cSprite.width / 2),
            -cSprite.height + peckY
          );
        }
        ctx.restore();
      }

      // 4. Z-INDEX LAYER 2: 8 Tilled Farm Plots & Dense 8-Stage Crops (above chickens!)
      const plots = sim?.plots ?? [];
      plots.forEach((plot, idx) => {
        const pos = PLOT_POSITIONS[idx];
        if (!pos) return;
        const left = Math.round(pos.x - PLOT_W / 2);
        const top = Math.round(pos.y - PLOT_H / 2);

        if (!plot.unlocked) {
          ctx.fillStyle = "rgba(24, 42, 31, 0.72)";
          ctx.fillRect(left, top, PLOT_W, PLOT_H);
          ctx.strokeStyle = "#3D5E47";
          ctx.lineWidth = 1;
          ctx.strokeRect(left + 0.5, top + 0.5, PLOT_W - 1, PLOT_H - 1);
          ctx.fillStyle = "#6E8F78";
          ctx.font = '500 9px "Geist Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText("KHÓA", pos.x, pos.y + 3);
          return;
        }

        ctx.fillStyle = "#4A2E1E";
        ctx.fillRect(left - 1, top - 1, PLOT_W + 2, PLOT_H + 2);
        ctx.fillStyle = plot.stage === "watered" ? "#4F3120" : "#6E4730";
        ctx.fillRect(left + 1, top + 1, PLOT_W - 2, PLOT_H - 2);
        ctx.fillStyle = plot.stage === "watered" ? "#3B2316" : "#593824";
        for (let fy = top + 6; fy < top + PLOT_H - 3; fy += 7) {
          ctx.fillRect(left + 4, fy, PLOT_W - 8, 2);
        }

        drawPixelCrop(
          ctx,
          plot.crop,
          plot.stage,
          plot.growthStage,
          pos.x,
          pos.y,
          t
        );

        // Subtle badge if waiting for fertilizer at Gate #1 or #2
        if (
          plot.stage === "watered" &&
          ((plot.growth >= 34 && plot.fertilizedCount < 1) ||
            (plot.growth >= 68 && plot.fertilizedCount < 2))
        ) {
          ctx.fillStyle = "rgba(224, 175, 104, 0.9)";
          ctx.fillRect(left + PLOT_W - 11, top + 2, 9, 9);
          ctx.fillStyle = "#161925";
          ctx.font = '700 8px "Geist Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText("P", left + PLOT_W - 6.5, top + 9.5);
        }

        if (plot.stage === "ready") {
          const glow = 0.5 + Math.sin(t * 4 + idx) * 0.35;
          ctx.strokeStyle = `rgba(255, 224, 130, ${glow})`;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(left, top, PLOT_W, PLOT_H);
        } else if (hoveredPlotRef.current === idx) {
          ctx.strokeStyle = "rgba(125, 207, 255, 0.85)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(left, top, PLOT_W, PLOT_H);
        }
      });

      // 5. Z-INDEX LAYER 3: Milo's House (5 Distinct Architectural Styles) & Trees
      ctx.drawImage(sprites.tree, 4, 30);
      ctx.drawImage(sprites.tree, 502, 28);
      ctx.drawImage(sprites.tree, 616, 32);

      drawPixelCabin(
        ctx,
        CABIN_POS.x,
        CABIN_POS.y,
        sim?.level ?? 1,
        isNight,
        t,
        isSleepTime(vn.hour, vn.minute)
      );

      // 6. Milo Outdoors (with glowing evening lantern at night!)
      if (!npc.insideHouse) {
        if (isNight) {
          const lx = npc.x + (npc.facingLeft ? -10 : 10);
          const ly = npc.y - 8;
          const halo = ctx.createRadialGradient(lx, ly, 2, lx, ly, 36);
          halo.addColorStop(0, "rgba(255, 224, 130, 0.42)");
          halo.addColorStop(0.5, "rgba(255, 169, 77, 0.14)");
          halo.addColorStop(1, "rgba(255, 169, 77, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(lx, ly, 36, 0, Math.PI * 2);
          ctx.fill();
        }

        const sprite = isNight
          ? sprites.farmerLantern
          : (npc.state === "acting" && npc.intent?.action === "water") ||
            npc.state === "scooping"
          ? sprites.farmerWater
          : npc.state === "walking" || npc.state === "strolling"
          ? Math.floor(npc.animPhase) % 2 === 0
            ? sprites.farmerWalk1
            : sprites.farmerWalk2
          : sprites.farmerIdle;

        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
        ctx.beginPath();
        ctx.ellipse(npc.x, npc.y + 3, 9, 3, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(Math.round(npc.x), Math.round(npc.y - 25));
        if (npc.facingLeft) ctx.scale(-1, 1);
        ctx.drawImage(sprite, -12, 0);
        ctx.restore();
      }

      // 7. Particles & Floating Icons
      for (const p of particlesRef.current) {
        ctx.globalAlpha = Math.max(0, p.life / 26);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 3);
      }
      ctx.globalAlpha = 1;

      for (const f of floatingRef.current) {
        ctx.globalAlpha = Math.min(1, f.life / 18);
        if (f.heart) {
          ctx.drawImage(sprites.heart, Math.round(f.x), Math.round(f.y));
        } else if (f.text) {
          ctx.font = '700 10px "Geist Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillStyle = "#FFE082";
          ctx.fillText(f.text, Math.round(f.x), Math.round(f.y));
        }
      }
      ctx.globalAlpha = 1;

      // 9. Rain & Night Lighting + Fireflies
      if (isRaining) {
        ctx.strokeStyle = "rgba(125, 207, 255, 0.38)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const drop of RAINDROPS) {
          ctx.moveTo(drop.x, drop.y);
          ctx.lineTo(drop.x - 2, drop.y + 6);
        }
        ctx.stroke();
      }

      drawSkyAtmosphereOverlay(
        ctx,
        LOGICAL_W,
        LOGICAL_H,
        sky,
        isRaining,
        t,
        FIREFLIES
      );

      // 9. Sync crisp HTML text overlays (house bubble, Milo thought, plot hover)
      const hIdx = hoveredPlotRef.current;
      let hoverInfo = "";
      if (hIdx !== null && plots[hIdx]) {
        const hp = plots[hIdx];
        const cropName =
          CROP_LABELS[hp.crop as CropType] ?? CROP_CONFIG.wheat.label;
        const stageName = STAGE_LABELS[hp.growthStage ?? 0];
        hoverInfo = !hp.unlocked
          ? `Ô #${hIdx + 1} • Mở khóa ở LV.${hIdx - 2}`
          : hp.stage === "ready"
          ? `Ô #${hIdx + 1} • ${cropName} chín! (Click thu hoạch)`
          : hp.stage === "watered"
          ? `Ô #${hIdx + 1} • ${cropName} (${stageName} • ${Math.round(hp.growth)}%)`
          : hp.stage === "planted"
          ? `Ô #${hIdx + 1} • ${cropName} (${stageName}) • Chờ Milo tưới`
          : `Ô #${hIdx + 1} • Đất trống (Cần 10 hạt cùng loại)`;
      }

      const houseBubble = npc.insideHouse ? npc.houseBubble : "";
      const miloThought = !npc.insideHouse ? npc.thought : "";
      const miloX = Math.round(npc.x);
      const miloY = Math.round(npc.y);
      const key = `${houseBubble}|${isNight ? 1 : 0}|${miloThought}|${miloThought ? miloX : 0}|${miloThought ? miloY : 0}|${hoverInfo}`;
      if (key !== lastOverlayKeyRef.current) {
        lastOverlayKeyRef.current = key;
        setOverlay({
          houseBubble,
          houseIsNight: isNight,
          miloThought,
          miloX,
          miloY,
          hoverInfo,
        });
      }
    }

    const frameTimer = setInterval(() => {
      step();
      draw();
    }, 33);

    // Real-time ecological tick every 15s + persist to DB
    const realtimeTimer = setInterval(() => {
      const sim = simRef.current;
      if (!sim || pausedRef.current) return;
      const vn = getVnTimeParts();
      const lastMs = Date.parse(sim.lastTickAt);
      const elapsedMs = Number.isFinite(lastMs)
        ? Math.max(0, Date.now() - lastMs)
        : 15000;
      const res = advanceFarmRealtime(
        sim,
        elapsedMs,
        {
          hour: vn.hour,
          minute: vn.minute,
          isRaining: weatherCodeRef.current >= 51,
        },
        getTodayDateStr()
      );
      simRef.current = res.nextState;
      if (res.changed) {
        dirtyRef.current = true;
        syncHudFromSim(res.nextState);
        for (const h of res.hatched) {
          floatingRef.current.push({
            x: h.x,
            y: h.y - 10,
            life: 40,
            text: h.kind === "chicken" ? "Nở gà con!" : "Nở vịt con!",
          });
        }
      }
      if (dirtyRef.current && simRef.current) {
        dirtyRef.current = false;
        saveFarmSnapshot(simRef.current);
      }
    }, 15000);

    return () => {
      clearInterval(frameTimer);
      clearInterval(realtimeTimer);
    };
  }, [saveFarmSnapshot]);

  const nextUpgradeCost =
    hud.level < 5 ? UPGRADE_WOOD_COSTS[hud.level] : null;
  const isRaining = weatherCode >= 51;
  const weatherLabel = isRaining
    ? "Mưa"
    : weatherCode <= 1
    ? clockInfo.isNight
      ? "Quang mây"
      : "Nắng"
    : "Nhiều mây";

  return (
    <section className="md:col-span-2 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-4 flex flex-col gap-2.5 relative">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sprout className="w-4 h-4 text-success" />
          <h2 className="font-mono text-[11px] uppercase text-dark-outline">
            NÔNG TRẠI • MILO
          </h2>
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-dark-primary/15 text-dark-primary tabular-nums">
            LV.{hud.level}
          </span>
          <span className="font-mono text-[10px] text-dark-outline tabular-nums">
            {hud.chickens}/{getMaxChickens(hud.level)} Gà • {hud.ducks}/
            {getMaxDucks(hud.level)} Vịt
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {farmToast && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-success/15 text-success animate-pulse">
              {farmToast}
            </span>
          )}
          <span
            title="Thời tiết & ngày đêm đồng bộ 100% thời gian thực"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-dark-surface-container border border-dark-outline-variant font-mono text-[10px] text-dark-on-surface-variant"
          >
            {isRaining ? (
              <CloudRain className="w-3 h-3 text-dark-tertiary" />
            ) : clockInfo.isNight ? (
              <Moon className="w-3 h-3 text-amber-200" />
            ) : weatherCode <= 1 ? (
              <Sun className="w-3 h-3 text-amber-300" />
            ) : (
              <Cloud className="w-3 h-3 text-dark-secondary" />
            )}
            <span>
              {clockInfo.label ? `${clockInfo.label} • ` : ""}
              {weatherLabel}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
            className="px-2 py-0.5 rounded bg-dark-surface-container border border-dark-outline-variant font-mono text-[11px] text-dark-on-surface hover:border-dark-primary hover:text-dark-primary"
          >
            {speed}x
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Tiếp tục nông trại" : "Tạm dừng nông trại"}
            className="w-6 h-6 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-on-surface hover:border-dark-primary hover:text-dark-primary"
          >
            {paused ? (
              <Play className="w-3 h-3" />
            ) : (
              <Pause className="w-3 h-3" />
            )}
          </button>
        </div>
      </header>

      {/* Sleek Redesigned Resource HUD */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 font-mono text-[11px] relative">
        <button
          type="button"
          onClick={() => setSeedBagOpen((v) => !v)}
          title="Bấm để xem túi 6 loại hạt giống (cần 10 hạt/luống)"
          className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-1 transition-colors ${
            seedBagOpen
              ? "bg-dark-surface-container-high border-success text-success"
              : "bg-dark-surface-container/90 border-dark-outline-variant hover:border-success/60"
          }`}
        >
          <span className="inline-flex items-center gap-1 text-dark-outline text-[10px]">
            <Sprout className="w-3 h-3 text-success" />
            <span>Hạt</span>
          </span>
          <span className="text-success font-semibold tabular-nums">
            {hud.seeds}
          </span>
        </button>

        <div
          title="Phân bón (từ Pomodoro & ủ phân chuồng gà)"
          className="flex items-center justify-between gap-1.5 rounded-md bg-dark-surface-container/90 border border-dark-outline-variant px-2 py-1"
        >
          <span className="inline-flex items-center gap-1 text-dark-outline text-[10px]">
            <FlaskConical className="w-3 h-3 text-emerald-400" />
            <span>Phân</span>
          </span>
          <span className="text-emerald-300 font-semibold tabular-nums">
            {hud.fertilizer}
          </span>
        </div>

        <div
          title="Cám chăn nuôi cho gà & vịt (từ Pomodoro)"
          className="flex items-center justify-between gap-1.5 rounded-md bg-dark-surface-container/90 border border-dark-outline-variant px-2 py-1"
        >
          <span className="inline-flex items-center gap-1 text-dark-outline text-[10px]">
            <Wheat className="w-3 h-3 text-dark-tertiary" />
            <span>Cám</span>
          </span>
          <span className="text-dark-tertiary font-semibold tabular-nums">
            {hud.feed}
          </span>
        </div>

        <div
          title={
            nextUpgradeCost !== null
              ? `Gỗ hiếm để nâng cấp nhà LV.${hud.level + 1}: ${hud.wood}/${nextUpgradeCost}`
              : "Nhà đã đạt cấp tối đa LV.5"
          }
          className="flex items-center justify-between gap-1.5 rounded-md bg-dark-surface-container/90 border border-dark-outline-variant px-2 py-1"
        >
          <span className="inline-flex items-center gap-1 text-dark-outline text-[10px]">
            <Trees className="w-3 h-3 text-dark-primary" />
            <span>Gỗ</span>
          </span>
          <span className="text-dark-primary font-semibold tabular-nums">
            {hud.wood}
            {nextUpgradeCost !== null && (
              <span className="text-dark-outline font-normal text-[9px]">
                /{nextUpgradeCost}
              </span>
            )}
          </span>
        </div>

        <div
          title="Nông sản & Trứng (để Milo nấu cơm ăn trong nhà)"
          className="flex items-center justify-between gap-1.5 rounded-md bg-dark-surface-container/90 border border-dark-outline-variant px-2 py-1"
        >
          <span className="inline-flex items-center gap-1 text-dark-outline text-[10px]">
            <Egg className="w-3 h-3 text-amber-300" />
            <span>Kho</span>
          </span>
          <span className="text-amber-300 font-semibold tabular-nums">
            {hud.food}
          </span>
        </div>

        <div
          title={`Năng lượng của Milo: ${hud.energy}%`}
          className="flex flex-col justify-center gap-0.5 rounded-md bg-dark-surface-container/90 border border-dark-outline-variant px-2 py-1"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-0.5 text-dark-outline text-[10px]">
              <Zap className="w-2.5 h-2.5 text-amber-300" />
              <span>NL</span>
            </span>
            <span className="text-dark-on-surface font-semibold tabular-nums text-[10px]">
              {hud.energy}%
            </span>
          </div>
          <div className="w-full h-1 rounded-full bg-dark-surface-container-highest overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                hud.energy < 30
                  ? "bg-red-400"
                  : hud.energy < 60
                  ? "bg-amber-300"
                  : "bg-success"
              }`}
              style={{ width: `${hud.energy}%` }}
            />
          </div>
        </div>

        {/* Seed Bag Popover (6 Crop Varieties x/10 + Preferred Selector) */}
        {seedBagOpen && (
          <div className="absolute left-0 top-full mt-1.5 z-30 w-72 rounded-md bg-dark-surface-container-lowest border border-dark-primary/50 p-2.5 shadow-xl flex flex-col gap-1.5">
            <div className="flex items-center justify-between pb-1 border-b border-dark-outline-variant">
              <span className="text-[10px] uppercase text-dark-outline">
                TÚI HẠT GIỐNG (10 HẠT = 1 LUỐNG)
              </span>
              <button
                type="button"
                onClick={() => setSeedBagOpen(false)}
                className="text-[10px] text-dark-outline hover:text-dark-on-surface"
              >
                Đóng
              </button>
            </div>
            {ALL_CROPS.map((crop) => {
              const cfg = CROP_CONFIG[crop];
              const unlocked = cfg.unlockLevel <= hud.level;
              const count = hud.seedBag[crop] ?? 0;
              const isPref = preferredCrop === crop;
              return (
                <button
                  key={crop}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => setPreferredCrop(crop)}
                  className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-left border transition-colors ${
                    !unlocked
                      ? "opacity-45 bg-dark-surface-container border-transparent cursor-not-allowed"
                      : isPref
                      ? "bg-dark-surface-container-high border-success text-success"
                      : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface hover:border-dark-primary"
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="text-[11px] leading-tight">
                      {cfg.label}
                      {isPref && unlocked ? " ★" : ""}
                    </span>
                    <span className="text-[9px] text-dark-outline">
                      {unlocked
                        ? `${cfg.growHours}h • +${cfg.yieldFood} Kho`
                        : `Mở ở LV.${cfg.unlockLevel}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-12 h-1.5 rounded-full bg-dark-surface-container-highest overflow-hidden">
                      <div
                        className="h-full bg-success rounded-full"
                        style={{
                          width: `${Math.min(100, (count / SEEDS_PER_PLOT) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="text-[10px] tabular-nums w-8 text-right">
                      {count}/{SEEDS_PER_PLOT}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive 2D Real-Time Pixel-Art Canvas (h-44) */}
      <div className="relative rounded bg-dark-surface-container-lowest border border-dark-outline-variant overflow-hidden">
        <canvas
          ref={canvasRef}
          onMouseMove={handleCanvasMove}
          onMouseLeave={() => {
            hoveredPlotRef.current = null;
          }}
          onClick={handleCanvasClick}
          className="w-full h-44 block cursor-pointer"
          style={{ imageRendering: "pixelated" }}
        />

        {/* Crisp antialiased HTML text overlays (never pixelated!) */}
        {overlay.houseBubble && (
          <div
            className={`pointer-events-none absolute -translate-y-full px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap border shadow-md ${
              overlay.houseIsNight
                ? "bg-dark-surface-container-lowest/95 border-amber-300/60 text-amber-200"
                : "bg-dark-surface-container-lowest/95 border-dark-primary/50 text-dark-on-surface"
            }`}
            style={{
              left: `${(Math.max(12, CABIN_POS.x - 42) / LOGICAL_W) * 100}%`,
              top: `${((CABIN_POS.y - 38) / LOGICAL_H) * 100}%`,
            }}
          >
            {overlay.houseBubble}
          </div>
        )}

        {overlay.miloThought && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded bg-dark-surface-container-lowest/95 border border-dark-primary/50 text-[11px] font-medium text-dark-on-surface whitespace-nowrap shadow-md"
            style={{
              left: `${Math.min(86, Math.max(14, (overlay.miloX / LOGICAL_W) * 100))}%`,
              top: `${Math.max(14, ((overlay.miloY - 28) / LOGICAL_H) * 100)}%`,
            }}
          >
            {overlay.miloThought}
          </div>
        )}

        {overlay.hoverInfo && (
          <div className="pointer-events-none absolute left-2 bottom-2 px-2.5 py-0.5 rounded bg-dark-surface-container-lowest/95 border border-dark-tertiary/50 text-[11px] font-medium text-dark-on-surface whitespace-nowrap shadow-md">
            {overlay.hoverInfo}
          </div>
        )}
      </div>
    </section>
  );
}
