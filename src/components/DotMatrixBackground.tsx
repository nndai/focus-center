"use client";

import React, { useEffect, useRef } from "react";

interface Ripple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

/**
 * Subtle interactive dot-matrix canvas background reacting to cursor proximity.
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
    const spacing = 22;
    const mouse = { x: -9999, y: -9999, active: false };
    const ripples: Ripple[] = [];
    let rafId = 0;
    const startTime = performance.now();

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
        const y = r * spacing + 11;
        for (let c = 0; c < cols; c++) {
          const x = c * spacing + 11;

          // Subtle diagonal ambient wave
          const wave = reducedMotion
            ? 0
            : (Math.sin(x * 0.01 + y * 0.008 - t * 0.9) + 1) * 0.5;
          let alpha = 0.09 + wave * 0.06;
          let radius = 0.95 + wave * 0.12;
          let rCol = 74;
          let gCol = 222;
          let bCol = 128;

          // Gentle cursor proximity highlight
          if (mouse.active) {
            const dx = x - mouse.x;
            const dy = y - mouse.y;
            const distSq = dx * dx + dy * dy;
            const maxDist = 95;
            if (distSq < maxDist * maxDist) {
              const dist = Math.sqrt(distSq);
              const boost = 1 - dist / maxDist;
              alpha += boost * 0.32;
              radius += boost * 0.45;
              rCol = Math.round(74 + (134 - 74) * boost);
              gCol = Math.round(222 + (239 - 222) * boost);
              bCol = Math.round(128 + (172 - 128) * boost);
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
              rCol = Math.round(rCol + (167 - rCol) * strength);
              gCol = Math.round(gCol + (243 - gCol) * strength);
              bCol = Math.round(bCol + (208 - bCol) * strength);
            }
          }

          ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${Math.min(0.6, alpha)})`;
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
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0"
    />
  );
}
