import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        success: "#73DACA",
        "on-success": "#042621",
        "dark-primary": "#7AA2F7",
        "dark-on-primary": "#0B1736",
        "dark-primary-container": "#5A82E0",
        "dark-on-primary-container": "#EEF2FF",
        "dark-secondary": "#9ABDF5",
        "dark-on-secondary": "#0B1736",
        "dark-tertiary": "#7DCFFF",
        "dark-on-tertiary": "#072233",
        "dark-background": "#0F131C",
        "dark-on-background": "#E2E8F0",
        "dark-surface": "#0F131C",
        "dark-surface-container-lowest": "#0D1017",
        "dark-surface-container-low": "#151924",
        "dark-surface-container": "#1B202E",
        "dark-surface-container-high": "#242A3D",
        "dark-surface-container-highest": "#2F364E",
        "dark-on-surface": "#E2E8F0",
        "dark-on-surface-variant": "#A9B1D6",
        "dark-outline": "#8892B8",
        "dark-outline-variant": "#2B324B",
      },
      borderRadius: {
        sm: "4px",
        DEFAULT: "6px",
        md: "8px",
        lg: "12px",
        xl: "16px",
        full: "9999px",
      },
      spacing: {
        "gutter-xs": "4px",
        "gutter-sm": "8px",
        "gutter-md": "16px",
        "gutter-lg": "20px",
        "gutter-xl": "24px",
      },
      fontFamily: {
        display: ["var(--font-outfit)", "sans-serif"],
        headline: ["var(--font-outfit)", "sans-serif"],
        title: ["var(--font-geist)", "sans-serif"],
        body: ["var(--font-geist)", "sans-serif"],
        label: ["var(--font-geist)", "sans-serif"],
        mono: ["var(--font-geist-mono)", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
