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
        success: "rgb(var(--fc-success) / <alpha-value>)",
        "on-success": "rgb(var(--fc-on-success) / <alpha-value>)",
        "dark-primary": "rgb(var(--fc-primary) / <alpha-value>)",
        "dark-on-primary": "rgb(var(--fc-on-primary) / <alpha-value>)",
        "dark-primary-container": "rgb(var(--fc-primary-container) / <alpha-value>)",
        "dark-on-primary-container": "rgb(var(--fc-on-primary-container) / <alpha-value>)",
        "dark-secondary": "rgb(var(--fc-secondary) / <alpha-value>)",
        "dark-on-secondary": "rgb(var(--fc-on-secondary) / <alpha-value>)",
        "dark-tertiary": "rgb(var(--fc-tertiary) / <alpha-value>)",
        "dark-on-tertiary": "rgb(var(--fc-on-tertiary) / <alpha-value>)",
        "dark-background": "rgb(var(--fc-background) / <alpha-value>)",
        "dark-on-background": "rgb(var(--fc-on-background) / <alpha-value>)",
        "dark-surface": "rgb(var(--fc-surface) / <alpha-value>)",
        "dark-surface-container-lowest": "rgb(var(--fc-surface-container-lowest) / <alpha-value>)",
        "dark-surface-container-low": "rgb(var(--fc-surface-container-low) / <alpha-value>)",
        "dark-surface-container": "rgb(var(--fc-surface-container) / <alpha-value>)",
        "dark-surface-container-high": "rgb(var(--fc-surface-container-high) / <alpha-value>)",
        "dark-surface-container-highest": "rgb(var(--fc-surface-container-highest) / <alpha-value>)",
        "dark-on-surface": "rgb(var(--fc-on-surface) / <alpha-value>)",
        "dark-on-surface-variant": "rgb(var(--fc-on-surface-variant) / <alpha-value>)",
        "dark-outline": "rgb(var(--fc-outline) / <alpha-value>)",
        "dark-outline-variant": "rgb(var(--fc-outline-variant) / <alpha-value>)",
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
