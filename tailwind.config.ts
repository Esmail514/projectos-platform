import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        cyber: {
          darker: "#020617",  // Deep Chromatic Glass Canvas
          dark: "#0B1220",    // Translucent Slate Base
          card: "#0F172A",    // Frosted Glass Base
          border: "#334155",  // Specular Edge Base
          accent: "#6366F1",  // Electric Indigo Primary
          glow: "#22D3EE",    // Aurora Cyan Refraction
          emerald: "#10B981", // Healthy / Active Mint
          rose: "#F43F5E",    // Critical / Danger Rose
          amber: "#F59E0B",   // Warning / Caution Amber
        },
        aurora: {
          canvas: "#020617",
          shell: "#0B1220",
          surface: "#0F172A",
          elevated: "#1E293B",
          well: "#060A16",
          border: "#334155",
          indigo: "#6366F1",
          violet: "#8B5CF6",
          cyan: "#22D3EE",
        },
      },
      fontFamily: {
        sans: ["var(--font-arabic)", "var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        "aurora-sm": "0 4px 16px -4px rgba(2, 6, 23, 0.55), inset 0 1px 0 0 rgba(255, 255, 255, 0.12)",
        "aurora-card": "0 18px 42px -12px rgba(2, 6, 23, 0.65), inset 0 1px 0 0 rgba(255, 255, 255, 0.16)",
        "aurora-elevated": "0 28px 68px -12px rgba(2, 6, 23, 0.8), inset 0 1px 0 0 rgba(255, 255, 255, 0.2)",
        "glass-sm": "0 4px 18px -4px rgba(2, 6, 23, 0.5), inset 0 1px 0 0 rgba(255, 255, 255, 0.14)",
        "glass-card": "0 18px 42px -12px rgba(2, 6, 23, 0.65), inset 0 1px 0 0 rgba(255, 255, 255, 0.16)",
        "glass-modal": "0 30px 72px -14px rgba(2, 6, 23, 0.85), inset 0 1px 0 0 rgba(255, 255, 255, 0.22)",
        "indigo-glow": "0 0 28px -4px rgba(99, 102, 241, 0.55)",
        "cyan-glow": "0 0 24px -4px rgba(34, 211, 238, 0.45)",
      },
    },
  },
  plugins: [],
};

export default config;
