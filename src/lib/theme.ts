export type ThemeMode = "dark" | "light";

export interface ThemePrefs {
  mode: ThemeMode;
  /** Valid 6-digit `#RRGGBB` hex string, or `null` to use the CSS default for the active mode. */
  accent: string | null;
}

export const THEME_STORAGE_KEY = "focus_center_theme_v1";
export const THEME_CHANGE_EVENT = "fc-theme-change";

export interface AccentPreset {
  name: string;
  hex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { name: "Xanh dương", hex: "#4F8BFF" },
  { name: "Ngọc lục", hex: "#10B981" },
  { name: "Tím", hex: "#8B5CF6" },
  { name: "Hổ phách", hex: "#F59E0B" },
  { name: "Hồng đỏ", hex: "#F43F5E" },
  { name: "Xanh lơ", hex: "#06B6D4" },
];

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

const ACCENT_CSS_PROPS = [
  "--fc-primary",
  "--fc-on-primary",
  "--fc-secondary",
  "--fc-on-secondary",
  "--fc-primary-container",
  "--fc-dot-hover",
] as const;

/**
 * Validates and normalizes a 6-digit hex color string to uppercase `#RRGGBB`, or returns `null`.
 */
export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  if (!HEX_6_RE.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

/**
 * Parses a valid `#RRGGBB` hex string into `[r, g, b]` integers (0..255).
 */
export function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex) ?? "#4F8BFF";
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return [r, g, b];
}

/**
 * Returns a high-contrast foreground RGB triplet (`"5 5 7"` or `"255 255 255"`) for a given RGB background.
 */
export function getContrastOnColor(r: number, g: number, b: number): string {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.45 ? "5 5 7" : "255 255 255";
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/**
 * Shifts an RGB color by `delta` on all channels (positive lightens, negative darkens).
 */
export function shiftRgb(
  r: number,
  g: number,
  b: number,
  delta: number
): [number, number, number] {
  return [clampByte(r + delta), clampByte(g + delta), clampByte(b + delta)];
}

/**
 * Derives the CSS custom property map for a custom accent `#RRGGBB` hex color.
 */
export function deriveAccentVars(
  hex: string
): Record<(typeof ACCENT_CSS_PROPS)[number], string> | null {
  const valid = normalizeHex(hex);
  if (!valid) return null;

  const [r, g, b] = hexToRgb(valid);
  const onPrimary = getContrastOnColor(r, g, b);
  const [sr, sg, sb] = shiftRgb(r, g, b, 26);
  const onSecondary = getContrastOnColor(sr, sg, sb);
  const [cr, cg, cb] = shiftRgb(r, g, b, -34);

  return {
    "--fc-primary": `${r} ${g} ${b}`,
    "--fc-on-primary": onPrimary,
    "--fc-secondary": `${sr} ${sg} ${sb}`,
    "--fc-on-secondary": onSecondary,
    "--fc-primary-container": `${cr} ${cg} ${cb}`,
    "--fc-dot-hover": `${r} ${g} ${b}`,
  };
}

/**
 * Loads theme preferences from `localStorage`, falling back safely to Dark Mode + default accent.
 */
export function loadThemePrefs(): ThemePrefs {
  if (typeof window === "undefined") {
    return { mode: "dark", accent: null };
  }
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { mode: "dark", accent: null };
    const parsed = JSON.parse(raw) as { mode?: unknown; accent?: unknown };
    const mode: ThemeMode = parsed?.mode === "light" ? "light" : "dark";
    const accent =
      typeof parsed?.accent === "string" ? normalizeHex(parsed.accent) : null;
    return { mode, accent };
  } catch {
    return { mode: "dark", accent: null };
  }
}

/**
 * Persists theme preferences to `localStorage`.
 */
export function saveThemePrefs(prefs: ThemePrefs): void {
  if (typeof window === "undefined") return;
  try {
    const safe: ThemePrefs = {
      mode: prefs.mode === "light" ? "light" : "dark",
      accent: prefs.accent ? normalizeHex(prefs.accent) : null,
    };
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Applies theme mode class and optional custom accent CSS variables to `<html>`,
 * then notifies listeners (such as `DotMatrixBackground`).
 */
export function applyThemeToDom(prefs: ThemePrefs): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const mode: ThemeMode = prefs.mode === "light" ? "light" : "dark";

  root.classList.remove("dark", "light");
  root.classList.add(mode);
  root.dataset.theme = mode;

  const accentVars = prefs.accent ? deriveAccentVars(prefs.accent) : null;
  if (accentVars) {
    for (const [prop, val] of Object.entries(accentVars)) {
      root.style.setProperty(prop, val);
    }
  } else {
    for (const prop of ACCENT_CSS_PROPS) {
      root.style.removeProperty(prop);
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: prefs }));
  }
}

/**
 * Static inline script executed before first paint to prevent dark/light flash (FOUC).
 */
export const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem("${THEME_STORAGE_KEY}");if(!raw)return;var p=JSON.parse(raw);var r=document.documentElement;var m=p&&p.mode==="light"?"light":"dark";r.classList.remove("dark","light");r.classList.add(m);r.dataset.theme=m;var a=p&&typeof p.accent==="string"?p.accent.trim():"";if(/^#[0-9a-fA-F]{6}$/.test(a)){var R=parseInt(a.slice(1,3),16),G=parseInt(a.slice(3,5),16),B=parseInt(a.slice(5,7),16);var tl=function(c){var s=c/255;return s<=0.03928?s/12.92:Math.pow((s+0.055)/1.055,2.4);};var oc=function(x,y,z){return(0.2126*tl(x)+0.7152*tl(y)+0.0722*tl(z))>0.45?"5 5 7":"255 255 255";};var cl=function(n){return Math.max(0,Math.min(255,Math.round(n)));};var sr=cl(R+26),sg=cl(G+26),sb=cl(B+26),cr=cl(R-34),cg=cl(G-34),cb=cl(B-34);r.style.setProperty("--fc-primary",R+" "+G+" "+B);r.style.setProperty("--fc-on-primary",oc(R,G,B));r.style.setProperty("--fc-secondary",sr+" "+sg+" "+sb);r.style.setProperty("--fc-on-secondary",oc(sr,sg,sb));r.style.setProperty("--fc-primary-container",cr+" "+cg+" "+cb);r.style.setProperty("--fc-dot-hover",R+" "+G+" "+B);}}catch(e){}})();`;
