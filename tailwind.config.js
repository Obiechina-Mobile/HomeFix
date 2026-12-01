
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        homefix: {
          primary: "#0B4FA5",
          "primary-soft": "#EAF2FF",
          navy: "#082E71",
          accent: "#FF6500",
          background: "#F5F7FB",
          surface: "#FFFFFF",
          success: "#16A36A",
          error: "#DC2626",
          muted: "#6B7A90",
          border: "#E6ECF5",
          "soft-border": "#D4E4FF",
        },
      },
      borderRadius: {
        "homefix-sm": "8px",
        "homefix-md": "12px",
        "homefix-lg": "18px",
        "homefix-xl": "24px",
      },
    },
  },
  plugins: [],
};
