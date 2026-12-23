import type { Config } from "tailwindcss";

export default {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: "#0b0b0d",
          900: "#0b0b0d",
          800: "#111114",
          700: "#17171b",
          600: "#1f1f25",
          line: "#2a2a31",
        },
        paper: {
          DEFAULT: "#f2efe6",
          dim: "#c4c0b4",
          muted: "#8e8a80",
        },
        flare: {
          DEFAULT: "#ff5a1f",
          soft: "#ff7a47",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "Pretendard",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
        serif: [
          "var(--font-instrument-serif)",
          "Georgia",
          "Times New Roman",
          "serif",
        ],
        mono: [
          "var(--font-jetbrains-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      boxShadow: {
        stamp: "6px 6px 0 0 rgba(255, 90, 31, 0.9)",
      },
      maxWidth: {
        "8xl": "88rem",
      },
    },
  },
  plugins: [],
} satisfies Config;
