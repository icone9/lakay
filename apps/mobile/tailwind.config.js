/** @type {import('tailwindcss').Config} */
// NativeWind v4 requires Tailwind v3. Colours live in lib/palette.js.
const p = require("./lib/palette.js");

const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  // The app is light-only (userInterfaceStyle: "light"); "media" would make NativeWind
  // throw when Expo pins the colour scheme.
  darkMode: "class",
  theme: {
    extend: {
      // Every palette entry becomes a class: primaryShadow → bg-primary-shadow, etc.
      colors: Object.fromEntries(Object.entries(p).map(([k, v]) => [kebab(k), v])),
      borderRadius: { xl: "14px", "2xl": "18px", "3xl": "24px" },
    },
  },
  plugins: [],
};
