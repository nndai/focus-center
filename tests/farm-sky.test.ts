import { describe, expect, it } from "vitest";
import {
  getMoonPhase,
  getMoonPhaseLabel,
  getSkyAtmosphere,
  getTimePhaseLabel,
} from "@/lib/farm-sky";

describe("farm-sky 24h linear atmosphere", () => {
  it("wraps smoothly at 0:00 and 24:00 without jumps", () => {
    const start = getSkyAtmosphere(0, false);
    const end = getSkyAtmosphere(24, false);
    expect(start.top).toEqual(end.top);
    expect(start.mid).toEqual(end.mid);
    expect(start.horizon).toEqual(end.horizon);
    expect(start.starAlpha).toBeCloseTo(end.starAlpha, 4);
    expect(start.moon.x).toBeCloseTo(end.moon.x, 4);
    expect(start.moon.y).toBeCloseTo(end.moon.y, 4);

    // Adjacent minute samples should change smoothly without sudden leaps
    const samples = [5.1, 5.15, 5.2, 5.85, 6.0, 17.0, 17.5, 18.0, 18.85];
    for (const h of samples) {
      const a = getSkyAtmosphere(h, false);
      const b = getSkyAtmosphere(h + 1 / 60, false);
      for (let c = 0; c < 3; c++) {
        expect(Math.abs(a.top[c] - b.top[c])).toBeLessThanOrEqual(4);
        expect(Math.abs(a.mid[c] - b.mid[c])).toBeLessThanOrEqual(4);
        expect(Math.abs(a.horizon[c] - b.horizon[c])).toBeLessThanOrEqual(6);
      }
      expect(Math.abs(a.starAlpha - b.starAlpha)).toBeLessThanOrEqual(0.03);
    }
  });

  it("renders distinct rạng sáng, bình minh, trưa, hoàng hôn, and đêm palettes", () => {
    const preDawn = getSkyAtmosphere(5 + 15 / 60, false);
    expect(preDawn.horizon[0]).toBeGreaterThan(preDawn.horizon[2]);
    expect(preDawn.warmGlowAlpha).toBeGreaterThan(0.5);

    const sunrise = getSkyAtmosphere(5 + 50 / 60, false);
    expect(sunrise.horizon[0]).toBeGreaterThan(sunrise.horizon[2]);
    expect(sunrise.warmGlowAlpha).toBeGreaterThan(0.8);

    const noon = getSkyAtmosphere(12, false);
    expect(noon.horizon[2]).toBeGreaterThan(noon.horizon[0]);
    expect(noon.starAlpha).toBe(0);

    const sunset = getSkyAtmosphere(18, false);
    expect(sunset.horizon[0]).toBeGreaterThan(sunset.horizon[2]);
    expect(sunset.warmGlowAlpha).toBeGreaterThan(0.8);

    const midnight = getSkyAtmosphere(0, false);
    expect(midnight.starAlpha).toBe(1);
    expect(midnight.fireflyAlpha).toBe(1);
    expect(midnight.top[2]).toBeGreaterThan(midnight.top[0]);
  });

  it("moves the Sun linearly from east to west during daytime", () => {
    const morning = getSkyAtmosphere(6.5, false);
    const noon = getSkyAtmosphere(11.95, false);
    const evening = getSkyAtmosphere(17.5, false);
    const midnight = getSkyAtmosphere(0, false);
    const lateNight = getSkyAtmosphere(22, false);

    expect(morning.sun.visible).toBe(true);
    expect(noon.sun.visible).toBe(true);
    expect(evening.sun.visible).toBe(true);
    expect(midnight.sun.visible).toBe(false);
    expect(lateNight.sun.visible).toBe(false);

    expect(morning.sun.x).toBeLessThan(noon.sun.x);
    expect(noon.sun.x).toBeLessThan(evening.sun.x);
    expect(noon.sun.y).toBeLessThan(morning.sun.y);
    expect(noon.sun.y).toBeLessThan(evening.sun.y);
    expect(noon.sun.altitude).toBeGreaterThan(0.98);
  });

  it("moves the Moon linearly across midnight and hides it at noon", () => {
    const dusk = getSkyAtmosphere(19, false);
    const midnight = getSkyAtmosphere(0, false);
    const preDawn = getSkyAtmosphere(5, false);
    const noon = getSkyAtmosphere(12, false);

    expect(dusk.moon.visible).toBe(true);
    expect(midnight.moon.visible).toBe(true);
    expect(preDawn.moon.visible).toBe(true);
    expect(noon.moon.visible).toBe(false);

    expect(dusk.moon.x).toBeLessThan(midnight.moon.x);
    expect(midnight.moon.x).toBeLessThan(preDawn.moon.x);
    expect(midnight.moon.y).toBeLessThan(dusk.moon.y);
    expect(midnight.moon.y).toBeLessThan(preDawn.moon.y);
  });

  it("returns expected Vietnamese time-of-day labels", () => {
    expect(getTimePhaseLabel(5.2)).toBe("Rạng sáng");
    expect(getTimePhaseLabel(6.0)).toBe("Bình minh");
    expect(getTimePhaseLabel(7.5)).toBe("Sáng sớm");
    expect(getTimePhaseLabel(12.5)).toBe("Giữa trưa");
    expect(getTimePhaseLabel(17.2)).toBe("Chiều tà");
    expect(getTimePhaseLabel(18.2)).toBe("Hoàng hôn");
    expect(getTimePhaseLabel(19.0)).toBe("Chạng vạng");
    expect(getTimePhaseLabel(22.0)).toBe("Ban đêm");
  });

  it("computes real-time lunar phases accurately across the synodic month", () => {
    const refNewMoon = new Date(Date.UTC(2000, 0, 6, 18, 14, 0));
    expect(getMoonPhase(refNewMoon)).toBeCloseTo(0, 4);
    expect(getMoonPhaseLabel(0)).toBe("Trăng non");

    const fullMoon = new Date(refNewMoon.getTime() + 14.765294 * 86_400_000);
    expect(getMoonPhase(fullMoon)).toBeCloseTo(0.5, 3);
    expect(getMoonPhaseLabel(0.5)).toBe("Trăng tròn");

    expect(getMoonPhaseLabel(0.12)).toBe("Trăng lưỡi liềm");
    expect(getMoonPhaseLabel(0.25)).toBe("Trăng bán nguyệt");
  });
});
