import typography from "@tailwindcss/typography";
import containerQueries from "@tailwindcss/container-queries";
import animate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["index.html", "src/**/*.{js,ts,jsx,tsx,html,css}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "oklch(var(--border))",
        input: "oklch(var(--input))",
        ring: "oklch(var(--ring) / <alpha-value>)",
        background: "oklch(var(--background))",
        foreground: "oklch(var(--foreground))",
        primary: {
          DEFAULT: "oklch(var(--primary) / <alpha-value>)",
          foreground: "oklch(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "oklch(var(--secondary) / <alpha-value>)",
          foreground: "oklch(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "oklch(var(--destructive) / <alpha-value>)",
          foreground: "oklch(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "oklch(var(--muted) / <alpha-value>)",
          foreground: "oklch(var(--muted-foreground) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "oklch(var(--accent) / <alpha-value>)",
          foreground: "oklch(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "oklch(var(--popover))",
          foreground: "oklch(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "oklch(var(--card))",
          foreground: "oklch(var(--card-foreground))",
        },
        chart: {
          1: "oklch(var(--chart-1))",
          2: "oklch(var(--chart-2))",
          3: "oklch(var(--chart-3))",
          4: "oklch(var(--chart-4))",
          5: "oklch(var(--chart-5))",
        },
        sidebar: {
          DEFAULT: "oklch(var(--sidebar))",
          foreground: "oklch(var(--sidebar-foreground))",
          primary: "oklch(var(--sidebar-primary))",
          "primary-foreground": "oklch(var(--sidebar-primary-foreground))",
          accent: "oklch(var(--sidebar-accent))",
          "accent-foreground": "oklch(var(--sidebar-accent-foreground))",
          border: "oklch(var(--sidebar-border))",
          ring: "oklch(var(--sidebar-ring))",
        },
      },
      fontWeight: {
        // Poppins ships 400/600/700 only; medium maps to the 600 face.
        medium: "600",
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        body: ["var(--font-body)", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgba(0,0,0,0.05)",
        subtle: "0 1px 0 0 oklch(0.975 0.013 41 / 0.06) inset, 0 8px 24px -12px oklch(0.1 0.02 342 / 0.6)",
        elevated: "0 1px 0 0 oklch(0.975 0.013 41 / 0.08) inset, 0 24px 60px -20px oklch(0.1 0.02 342 / 0.8)",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(16px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "star-pulse": {
          "0%, 100%": { opacity: "0.85", transform: "scale(1)" },
          "50%": { opacity: "1", transform: "scale(1.12)" },
        },
        "fog-drift": {
          "0%, 100%": { transform: "translateX(0)" },
          "50%": { transform: "translateX(3%)" },
        },
        "marker-ping": {
          "0%": { transform: "scale(1)", opacity: "0.6" },
          "100%": { transform: "scale(2.4)", opacity: "0" },
        },
        "cluster-open": {
          from: { opacity: "0", transform: "translateY(-4px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "climax-pulse": {
          "0%, 100%": { opacity: "0.9", filter: "drop-shadow(0 0 8px oklch(0.844 0.092 2 / 0.45))" },
          "50%": { opacity: "1", filter: "drop-shadow(0 0 28px oklch(0.734 0.175 2 / 0.85))" },
        },
        "climax-in": {
          "0%": { opacity: "0", transform: "scale(1.08)", letterSpacing: "0.2em" },
          "100%": { opacity: "1", transform: "scale(1)", letterSpacing: "-0.01em" },
        },
        "soft-droop": {
          "0%": { opacity: "0", transform: "translateY(-6px) rotate(0deg)" },
          "60%": { opacity: "1", transform: "translateY(2px) rotate(-1.5deg)" },
          "100%": { opacity: "1", transform: "translateY(0) rotate(-1deg)" },
        },
        "digit-tick": {
          "0%": { opacity: "0.4", transform: "translateY(-30%)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-up": "fade-up 1.2s cubic-bezier(0.22, 1, 0.36, 1) both",
        "fade-in": "fade-in 1.6s cubic-bezier(0.22, 1, 0.36, 1) both",
        "star-pulse": "star-pulse 3.6s ease-in-out infinite",
        "fog-drift": "fog-drift 24s ease-in-out infinite",
        "marker-ping": "marker-ping 2.4s cubic-bezier(0, 0, 0.2, 1) infinite",
        "cluster-open": "cluster-open 0.5s cubic-bezier(0.22, 1, 0.36, 1) both",
        "climax-pulse": "climax-pulse 2.8s ease-in-out infinite",
        "climax-in": "climax-in 1.4s cubic-bezier(0.22, 1, 0.36, 1) both",
        "soft-droop": "soft-droop 1.2s cubic-bezier(0.22, 1, 0.36, 1) both",
        "digit-tick": "digit-tick 0.35s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [typography, containerQueries, animate],
};
