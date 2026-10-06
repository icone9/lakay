/** @type {import('tailwindcss').Config} */
// NativeWind v4 requires Tailwind v3. Colours live in lib/palette.js.
const p = require("./lib/palette.js");

module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  // The app is light-only (userInterfaceStyle: "light"); "media" would make NativeWind
  // throw when Expo pins the colour scheme.
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: p.background,
        card: p.card,
        ink: p.ink,
        muted: p.muted,
        faint: p.faint,
        border: p.border,
        primary: p.primary,
        "primary-dark": p.primaryDark,
        "primary-soft": p.primarySoft,
        blue: p.blue,
        "blue-soft": p.blueSoft,
        red: p.red,
        "red-soft": p.redSoft,
        amber: p.amber,
        "amber-soft": p.amberSoft,
        gold: p.gold,
        "gold-soft": p.goldSoft,
      },
      borderRadius: { xl: "14px", "2xl": "20px", "3xl": "28px" },
    },
  },
  plugins: [],
};
