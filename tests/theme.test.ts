import { describe, expect, it } from "vitest";
import {
  deriveAccentVars,
  getContrastOnColor,
  hexToRgb,
  normalizeHex,
} from "@/lib/theme";

describe("theme helpers", () => {
  it("normalizes valid 6-digit hex strings and rejects invalid inputs", () => {
    expect(normalizeHex(" #4f8bff ")).toBe("#4F8BFF");
    expect(normalizeHex("#00ff88")).toBe("#00FF88");
    expect(normalizeHex("#fff")).toBeNull();
    expect(normalizeHex("4f8bff")).toBeNull();
    expect(normalizeHex("red;alert(1)")).toBeNull();
  });

  it("computes high-contrast foreground text for light and dark accent colors", () => {
    // Bright yellow -> dark text
    expect(getContrastOnColor(250, 204, 21)).toBe("5 5 7");
    // Deep blue -> white text
    expect(getContrastOnColor(37, 99, 235)).toBe("255 255 255");
  });

  it("derives valid RGB triplet CSS variables for a custom accent", () => {
    expect(hexToRgb("#2563EB")).toEqual([37, 99, 235]);
    const vars = deriveAccentVars("#2563eb");
    expect(vars).not.toBeNull();
    expect(vars?.["--fc-primary"]).toBe("37 99 235");
    expect(vars?.["--fc-on-primary"]).toBe("255 255 255");
    expect(vars?.["--fc-dot-hover"]).toBe("37 99 235");
    expect(vars?.["--fc-secondary"]).toMatch(/^\d+ \d+ \d+$/);
    expect(vars?.["--fc-primary-container"]).toMatch(/^\d+ \d+ \d+$/);

    expect(deriveAccentVars("not-a-color")).toBeNull();
  });
});
