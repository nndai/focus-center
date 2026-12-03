"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, Sprout } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import {
  advanceCropGrowth,
  applyFarmIntent,
  decideNextAction,
  type FarmIntent,
  type FarmSimState,
} from "@/lib/farm-engine";
import { UPGRADE_WOOD_COSTS } from "@/lib/types";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const CABIN_POS = { x: 96, y: 92 };
const PLOT_POSITIONS = [
  { x: 245, y: 60 },
  { x: 345, y: 60 },
  { x: 445, y: 60 },
  { x: 545, y: 60 },
  { x: 245, y: 112 },
  { x: 345, y: 112 },
  { x: 445, y: 112 },
  { x: 545, y: 112 },
];

export function MiniFarmCard() {
  const { farmState, farmToast, saveFarmSnapshot } = useFocus();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<FarmSimState | null>(null);
  const dirtyRef = useRef(false);
  const pausedRef = useRef(false);
  const speedRef = useRef<1 | 2>(1);

  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [hud, setHud] = useState({
    level: 1,
    seeds: 3,
    water: 3,
    wood: 2,
    food: 2,
    energy: 80,
    log: "Đang khởi động nông trại Đại-01...",
  });

  // Sync external farmState rewards (from Tasks / Pomodoro) into simRef
  useEffect(() => {
    if (!farmState) return;
    if (!simRef.current) {
      simRef.current = {
        level: farmState.level,
        seeds: farmState.seeds,
        water: farmState.water,
        wood: farmState.wood,
        food: farmState.food,
        energy: farmState.energy,
        plots: farmState.plots.map((p) => ({ ...p })),
      };
    } else {
      // Merge resource increments from external rewards without resetting plot growth
      simRef.current.seeds = Math.max(simRef.current.seeds, farmState.seeds);
      simRef.current.water = Math.max(simRef.current.water, farmState.water);
      simRef.current.wood = Math.max(simRef.current.wood, farmState.wood);
      simRef.current.energy = Math.max(simRef.current.energy, farmState.energy);
    }
    setHud((prev) => ({
      ...prev,
      level: simRef.current!.level,
      seeds: simRef.current!.seeds,
      water: simRef.current!.water,
      wood: simRef.current!.wood,
      food: simRef.current!.food,
      energy: simRef.current!.energy,
    }));
  }, [farmState]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  // Main 2D Canvas Simulation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const LOGICAL_W = 660;
    const LOGICAL_H = 148;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = LOGICAL_W * dpr;
    canvas.height = LOGICAL_H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const npc = {
      x: CABIN_POS.x + 30,
      y: CABIN_POS.y,
      bobPhase: 0,
      workTimer: 35,
      thought: "Kiểm tra đất...",
      intent: null as FarmIntent | null,
      targetX: CABIN_POS.x + 30,
      targetY: CABIN_POS.y,
      state: "idle" as "idle" | "walking" | "acting",
    };

    const particles: Particle[] = [];
    let tickCount = 0;

    function spawnBurst(x: number, y: number, color: string, count = 8) {
      for (let i = 0; i < count; i++) {
        particles.push({
          x,
          y,
          vx: (Math.random() - 0.5) * 2.4,
          vy: (Math.random() - 1.1) * 2.0,
          life: 26,
          color,
        });
      }
    }

    function step() {
      const sim = simRef.current;
      if (!sim || pausedRef.current) return;

      const mult = speedRef.current;
      for (let s = 0; s < mult; s++) {
        tickCount++;
        npc.bobPhase += 0.14;

        // Advance watered crops every ~10 ticks
        if (tickCount % 10 === 0) {
          const grown = advanceCropGrowth(sim.plots, 2.5);
          sim.plots = grown.plots;
          if (grown.newlyReady) {
            dirtyRef.current = true;
          }
        }

        if (npc.state === "idle") {
          npc.workTimer -= 1;
          if (npc.workTimer <= 0) {
            const intent = decideNextAction(sim);
            npc.intent = intent;
            npc.thought = intent.thought;
            if (intent.targetPlotIndex !== null) {
              const pos = PLOT_POSITIONS[intent.targetPlotIndex];
              npc.targetX = pos.x;
              npc.targetY = pos.y - 4;
            } else if (intent.action === "patrol") {
              npc.targetX = 175 + Math.random() * 240;
              npc.targetY = 82 + (Math.random() - 0.5) * 18;
            } else {
              npc.targetX = CABIN_POS.x + 32;
              npc.targetY = CABIN_POS.y + 4;
            }
            npc.state = "walking";
          }
        } else if (npc.state === "walking") {
          const dx = npc.targetX - npc.x;
          const dy = npc.targetY - npc.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) {
            npc.x = npc.targetX;
            npc.y = npc.targetY;
            npc.state = "acting";
            npc.workTimer = 28;
          } else {
            npc.x += (dx / dist) * 1.8;
            npc.y += (dy / dist) * 1.8;
          }
        } else if (npc.state === "acting") {
          npc.workTimer -= 1;
          if (npc.workTimer <= 0) {
            if (npc.intent) {
              const res = applyFarmIntent(sim, npc.intent);
              simRef.current = res.nextState;
              dirtyRef.current = true;
              if (res.burstColor) {
                spawnBurst(npc.x, npc.y - 8, res.burstColor, 10);
              }
              setHud({
                level: res.nextState.level,
                seeds: res.nextState.seeds,
                water: res.nextState.water,
                wood: res.nextState.wood,
                food: res.nextState.food,
                energy: res.nextState.energy,
                log: res.log,
              });
            }
            npc.intent = null;
            npc.state = "idle";
            npc.workTimer = 24;
          }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.life -= 1;
          if (p.life <= 0) particles.splice(i, 1);
        }
      }
    }

    function draw() {
      const sim = simRef.current;
      if (!ctx) return;

      ctx.fillStyle = "#0D1017";
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Background subtle grid
      ctx.fillStyle = "rgba(122, 162, 247, 0.10)";
      for (let gx = 18; gx < LOGICAL_W; gx += 22) {
        for (let gy = 14; gy < LOGICAL_H; gy += 22) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      const level = sim?.level ?? 1;

      // Draw Cabin (upgrades visually with LV.1..5)
      const cx = CABIN_POS.x;
      const cy = CABIN_POS.y;
      const cabinW = 46 + (level - 1) * 4;
      const cabinH = 34 + (level - 1) * 2;
      ctx.fillStyle = "#1B202E";
      ctx.strokeStyle = level >= 3 ? "#7AA2F7" : "#2B324B";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - cabinW / 2, cy - cabinH / 2, cabinW, cabinH, 5);
      ctx.fill();
      ctx.stroke();

      // Cabin Roof
      ctx.fillStyle = level >= 4 ? "#73DACA" : "#5A82E0";
      ctx.beginPath();
      ctx.moveTo(cx - cabinW / 2 - 5, cy - cabinH / 2 + 2);
      ctx.lineTo(cx, cy - cabinH / 2 - 16);
      ctx.lineTo(cx + cabinW / 2 + 5, cy - cabinH / 2 + 2);
      ctx.closePath();
      ctx.fill();

      // Cabin Window
      ctx.fillStyle = "#7DCFFF";
      ctx.fillRect(cx - 6, cy - 4, 12, 8);
      ctx.fillStyle = "#8892B8";
      ctx.font = '500 9px "Geist Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(`NHÀ LV.${level}`, cx, cy + cabinH / 2 + 12);

      // Draw 8 Farm Plots
      const plots = sim?.plots ?? [];
      plots.forEach((plot, idx) => {
        const pos = PLOT_POSITIONS[idx];
        if (!pos) return;

        ctx.fillStyle = !plot.unlocked
          ? "rgba(21, 25, 36, 0.5)"
          : plot.stage === "watered"
          ? "rgba(125, 207, 255, 0.14)"
          : plot.stage === "ready"
          ? "rgba(115, 218, 202, 0.18)"
          : "rgba(27, 32, 46, 0.9)";

        ctx.strokeStyle = !plot.unlocked
          ? "#1E2436"
          : plot.stage === "ready"
          ? "#73DACA"
          : plot.stage === "watered"
          ? "#7DCFFF"
          : "#2B324B";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(pos.x - 32, pos.y - 16, 64, 32, 5);
        ctx.fill();
        ctx.stroke();

        if (!plot.unlocked) {
          ctx.fillStyle = "#4A5578";
          ctx.font = '500 9px "Geist Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText("KHÓA", pos.x, pos.y + 3);
        } else if (plot.stage === "empty") {
          ctx.fillStyle = "#4A5578";
          ctx.font = '500 9px "Geist Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText(`Ô #${idx + 1}`, pos.x, pos.y + 3);
        } else if (plot.stage === "planted") {
          ctx.fillStyle = "#8892B8";
          ctx.beginPath();
          ctx.arc(pos.x - 8, pos.y + 2, 2.5, 0, Math.PI * 2);
          ctx.arc(pos.x + 8, pos.y + 2, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (plot.stage === "watered") {
          const h = 4 + (plot.growth / 100) * 10;
          ctx.fillStyle = "#73DACA";
          ctx.fillRect(pos.x - 10, pos.y + 6 - h, 3, h);
          ctx.fillRect(pos.x, pos.y + 6 - h, 3, h);
          ctx.fillRect(pos.x + 10, pos.y + 6 - h, 3, h);
          ctx.fillStyle = "#7DCFFF";
          ctx.font = '500 8px "Geist Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText(`${Math.round(plot.growth)}%`, pos.x, pos.y + 13);
        } else if (plot.stage === "ready") {
          const sway = Math.sin(npc.bobPhase * 1.3 + idx) * 1.5;
          ctx.fillStyle = "#E0AF68";
          for (const ox of [-10, 0, 10]) {
            ctx.fillRect(pos.x + ox + sway - 2, pos.y - 10, 4, 15);
            ctx.beginPath();
            ctx.arc(pos.x + ox + sway, pos.y - 11, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });

      // Draw Particles
      particles.forEach((p) => {
        ctx.globalAlpha = Math.max(0, p.life / 26);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 3, 3);
      });
      ctx.globalAlpha = 1;

      // Draw Character Đại-01
      const bob = Math.sin(npc.bobPhase) * 2;
      const ny = npc.y - 8 + bob;

      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(npc.x, npc.y + 5, 10, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#7AA2F7";
      ctx.beginPath();
      ctx.roundRect(npc.x - 9, ny - 12, 18, 18, 5);
      ctx.fill();

      ctx.fillStyle = "#0D1017";
      ctx.beginPath();
      ctx.roundRect(npc.x - 6, ny - 8, 12, 6, 2);
      ctx.fill();

      ctx.fillStyle = "#7DCFFF";
      ctx.fillRect(npc.x - 4, ny - 6, 3, 2);
      ctx.fillRect(npc.x + 1, ny - 6, 3, 2);

      // Thought Bubble
      if (npc.thought) {
        ctx.font = '500 10px "Geist Mono", monospace';
        const tw = ctx.measureText(npc.thought).width + 12;
        const bx = Math.max(
          tw / 2 + 6,
          Math.min(LOGICAL_W - tw / 2 - 6, npc.x)
        );
        const by = Math.max(4, ny - 34);
        ctx.fillStyle = "#1B202E";
        ctx.strokeStyle = "#2B324B";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx - tw / 2, by, tw, 16, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#E2E8F0";
        ctx.textAlign = "center";
        ctx.fillText(npc.thought, bx, by + 11);
      }
    }

    const frameTimer = setInterval(() => {
      step();
      draw();
    }, 33);

    const persistTimer = setInterval(() => {
      if (dirtyRef.current && simRef.current) {
        dirtyRef.current = false;
        saveFarmSnapshot(simRef.current);
      }
    }, 5000);

    return () => {
      clearInterval(frameTimer);
      clearInterval(persistTimer);
    };
  }, [saveFarmSnapshot]);

  const nextUpgradeCost =
    hud.level < 5 ? UPGRADE_WOOD_COSTS[hud.level] : null;

  return (
    <section className="md:col-span-2 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5 flex flex-col gap-2.5 relative">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sprout className="w-4 h-4 text-success" />
          <h2 className="font-mono text-[11px] uppercase text-dark-outline">
            NÔNG TRẠI TỰ HÀNH • ĐẠI-01
          </h2>
          <span className="font-mono text-[11px] text-success">
            {paused ? "TẠM DỪNG" : "TỰ HÀNH"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {farmToast && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-success/15 text-success animate-pulse">
              {farmToast}
            </span>
          )}
          <span className="font-mono text-[11px] text-dark-primary tabular-nums">
            LV.{hud.level}
            {nextUpgradeCost !== null
              ? ` • ${hud.wood}/${nextUpgradeCost} Gỗ`
              : " • MAX"}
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
            className="w-7 h-7 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-on-surface hover:border-dark-primary hover:text-dark-primary"
          >
            {paused ? (
              <Play className="w-3.5 h-3.5" />
            ) : (
              <Pause className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* Resource HUD */}
      <div className="grid grid-cols-5 gap-2 text-center font-mono text-[11px]">
        <div className="rounded bg-dark-surface-container border border-dark-outline-variant py-1 px-1.5">
          <span className="text-dark-outline">Hạt: </span>
          <span className="text-success tabular-nums">{hud.seeds}</span>
        </div>
        <div className="rounded bg-dark-surface-container border border-dark-outline-variant py-1 px-1.5">
          <span className="text-dark-outline">Nước: </span>
          <span className="text-dark-tertiary tabular-nums">{hud.water}</span>
        </div>
        <div className="rounded bg-dark-surface-container border border-dark-outline-variant py-1 px-1.5">
          <span className="text-dark-outline">Gỗ: </span>
          <span className="text-dark-primary tabular-nums">{hud.wood}</span>
        </div>
        <div className="rounded bg-dark-surface-container border border-dark-outline-variant py-1 px-1.5">
          <span className="text-dark-outline">Lúa: </span>
          <span className="text-amber-300 tabular-nums">{hud.food}</span>
        </div>
        <div className="rounded bg-dark-surface-container border border-dark-outline-variant py-1 px-1.5">
          <span className="text-dark-outline">NL: </span>
          <span className="text-dark-on-surface tabular-nums">
            {hud.energy}%
          </span>
        </div>
      </div>

      {/* 2D Canvas */}
      <div className="relative rounded bg-dark-surface-container-lowest border border-dark-outline-variant overflow-hidden">
        <canvas ref={canvasRef} className="w-full h-36 block" />
      </div>

      <div className="flex items-center justify-between gap-2 rounded bg-dark-surface-container px-2.5 py-1.5 border border-dark-outline-variant">
        <span className="text-xs text-dark-on-surface-variant truncate">
          {hud.log}
        </span>
        <span className="font-mono text-[10px] text-dark-outline shrink-0">
          Task &amp; Pomodoro nuôi nông trại
        </span>
      </div>
    </section>
  );
}
