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
        success: "#22C55E",
        "on-success": "#050507",
        "dark-primary": "#4F8BFF",
        "dark-on-primary": "#050507",
        "dark-primary-container": "#2563EB",
        "dark-on-primary-container": "#FFFFFF",
        "dark-secondary": "#6EA0FF",
        "dark-on-secondary": "#050507",
        "dark-tertiary": "#38BDF8",
        "dark-on-tertiary": "#050507",
        "dark-background": "#050507",
        "dark-on-background": "#FFFFFF",
        "dark-surface": "#050507",
        "dark-surface-container-lowest": "#050507",
        "dark-surface-container-low": "#0D0E12",
        "dark-surface-container": "#15171E",
        "dark-surface-container-high": "#1E212B",
        "dark-surface-container-highest": "#282C38",
        "dark-on-surface": "#FFFFFF",
        "dark-on-surface-variant": "#B4BAC9",
        "dark-outline": "#8E96AA",
        "dark-outline-variant": "#242733",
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
