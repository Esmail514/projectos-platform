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
          darker: "#15111E",
          dark: "#1C1629",
          card: "#261E36",
          border: "#423551",
          accent: "#8256CF",
          glow: "#C6ADFF",
          emerald: "#10B981",
          rose: "#F43F5E",
          amber: "#F59E0B"
        }
      },
      fontFamily: {
        sans: ["var(--font-cairo)", "var(--font-inter)", "sans-serif"]
      }
    },
  },
  plugins: [],
};

export default config;
