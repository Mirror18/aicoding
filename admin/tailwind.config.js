/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{vue,js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg)",
        panel: "var(--panel)",
        panel2: "var(--panel2)",
        line: "var(--border)",
        "line-soft": "var(--border-soft)",
        ink: "var(--text)",
        muted: "var(--muted)",
        accent: "var(--accent)",
        "accent-sky": "var(--accent-sky)",
        success: "var(--success)",
        danger: "var(--danger)",
        warning: "var(--warning)",
        purple: "var(--purple)",
      },
      // 字号阶梯 token：禁止再写 text-[Npx] 任意值
      fontSize: {
        nano: ["var(--text-nano)", { lineHeight: "1.3" }],
        micro: ["var(--text-micro)", { lineHeight: "1.4" }],
        meta: ["var(--text-meta)", { lineHeight: "1.45" }],
        "body-sm": ["var(--text-body)", { lineHeight: "1.5" }],
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        full: "var(--radius-full)",
      },
      boxShadow: {
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
        drawer: "var(--shadow-drawer)",
      },
      transitionDuration: {
        fast: "var(--duration-fast)",
        normal: "var(--duration-normal)",
        slow: "var(--duration-slow)",
      },
      zIndex: {
        overlay: "99998",
        toast: "99999",
      },
      fontFamily: {
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "SF Mono",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};
