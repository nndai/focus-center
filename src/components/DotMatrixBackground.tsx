"use client";

import React, { useEffect, useRef } from "react";
import { THEME_CHANGE_EVENT } from "@/lib/theme";

interface Ripple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

function parseRgbTriplet(
  raw: string,
  fallback: [number, number, number]
): [number, number, number] {
  const parts = raw
    .trim()
    .split(/\s+/)
    .map((n) => Number(n));
  if (
    parts.length === 3 &&
    parts.every((n) => Number.isFinite(n) && n >= 0 && n <= 255)
  ) {
    return [parts[0], parts[1], parts[2]];
  }
  return fallback;
}

/**
 * Subtle interactive dot-matrix canvas background reacting to cursor proximity,
 * layered over a single centered ambient glow orb using --fc-primary.
 */
export function DotMatrixBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = 0;
    let height = 0;
    let rectLeft = 0;
    let rectTop = 0;
    const spacing = 14;
    const mouse = { x: -9999, y: -9999, active: false };
    const ripples: Ripple[] = [];
    let rafId = 0;
    const startTime = performance.now();
    let dotBase: [number, number, number] = [104, 114, 144];
    let dotHover: [number, number, number] = [79, 139, 255];
    let dotRipple: [number, number, number] = [167, 243, 208];
    let isLightTheme = false;

    function refreshThemeColors() {
      const styles = getComputedStyle(document.documentElement);
      dotBase = parseRgbTriplet(styles.getPropertyValue("--fc-dot-base"), [
        104, 114, 144,
      ]);
      dotHover = parseRgbTriplet(styles.getPropertyValue("--fc-dot-hover"), [
        79, 139, 255,
      ]);
      dotRipple = parseRgbTriplet(styles.getPropertyValue("--fc-dot-ripple"), [
        167, 243, 208,
      ]);
      isLightTheme = document.documentElement.classList.contains("light");
    }

    refreshThemeColors();

    function resize() {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = rect.width;
      height = rect.height;
      rectLeft = rect.left;
      rectTop = rect.top;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function onPointerMove(e: PointerEvent) {
      mouse.x = e.clientX - rectLeft;
      mouse.y = e.clientY - rectTop;
      mouse.active = true;
    }

    function onPointerLeave() {
      mouse.active = false;
    }

    function onPointerDown(e: PointerEvent) {
      if (reducedMotion) return;
      ripples.push({
        x: e.clientX - rectLeft,
        y: e.clientY - rectTop,
        radius: 6,
        alpha: 0.42,
      });
      if (ripples.length > 3) ripples.shift();
    }

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener(THEME_CHANGE_EVENT, refreshThemeColors);

    function draw(now: number) {
      if (!ctx) return;
      const t = (now - startTime) * 0.001;

      ctx.clearRect(0, 0, width, height);

      // Advance click ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].radius += 4.2;
        ripples[i].alpha *= 0.93;
        if (ripples[i].alpha < 0.02 || ripples[i].radius > 190) {
          ripples.splice(i, 1);
        }
      }

      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;

      for (let r = 0; r < rows; r++) {
        const y = r * spacing + 7;
        for (let c = 0; c < cols; c++) {
          const x = c * spacing + 7;

          // Subtle diagonal ambient wave
          const wave = reducedMotion
            ? 0
            : (Math.sin(x * 0.01 + y * 0.008 - t * 0.9) + 1) * 0.5;
          let alpha = (isLightTheme ? 0.34 : 0.25) + wave * 0.08;
          let radius = 1.1 + wave * 0.1;
          let rCol = dotBase[0];
          let gCol = dotBase[1];
          let bCol = dotBase[2];

          // Gentle cursor proximity highlight (base -> --fc-dot-hover)
          if (mouse.active) {
            const dx = x - mouse.x;
            const dy = y - mouse.y;
            const distSq = dx * dx + dy * dy;
            const maxDist = 105;
            if (distSq < maxDist * maxDist) {
              const dist = Math.sqrt(distSq);
              const boost = 1 - dist / maxDist;
              alpha += boost * 0.45;
              radius += boost * 0.6;
              rCol = Math.round(dotBase[0] + (dotHover[0] - dotBase[0]) * boost);
              gCol = Math.round(dotBase[1] + (dotHover[1] - dotBase[1]) * boost);
              bCol = Math.round(dotBase[2] + (dotHover[2] - dotBase[2]) * boost);
            }
          }

          // Subtle click ripple
          for (let k = 0; k < ripples.length; k++) {
            const rip = ripples[k];
            const dist = Math.hypot(x - rip.x, y - rip.y);
            const band = Math.abs(dist - rip.radius);
            if (band < 16) {
              const strength = (1 - band / 16) * rip.alpha;
              alpha += strength * 0.35;
              radius += strength * 0.45;
              rCol = Math.round(rCol + (dotRipple[0] - rCol) * strength);
              gCol = Math.round(gCol + (dotRipple[1] - gCol) * strength);
              bCol = Math.round(bCol + (dotRipple[2] - bCol) * strength);
            }
          }

          ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${Math.min(0.95, alpha)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    }

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener(THEME_CHANGE_EVENT, refreshThemeColors);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 w-full h-full bg-dark-background pointer-events-none z-0 overflow-hidden transition-colors duration-200"
    >
      {/* Centered ambient glow orb using selected primary color */}
      <div className="fc-ambient-orb fc-orb-center" />

      {/* Original interactive dot-matrix canvas */}
      <canvas ref={canvasRef} className="relative w-full h-full block" />
    </div>
  );
}
