/** @type {import('tailwindcss').Config} */
const colors = require('tailwindcss/colors');

// The brand (accent) shades are CSS variables (src/index.css): ink blue in light mode, deep green in dark mode
const brand = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(n => [n, `rgb(var(--brand-${n}) / <alpha-value>)`])
);

module.exports = {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand,
        // Warm neutrals everywhere the app says "gray"; 500 a little darker than stone's, so that small text can be read on the pale
        // grounds as well (4.5 to 1 on gray-100)
        gray: { ...colors.stone, 500: '#746d68' },
      },
      borderRadius: {
        // one corner for every control, field, card and window: 8 px (4 px only for what lies inside one)
        md: '0.5rem',
        lg: '0.5rem',
        xl: '0.5rem',
        '2xl': '0.75rem',
        '3xl': '1rem',
      },
      fontFamily: {
        // Bundled with the app (no network needed), then system fonts (Nirmala UI is what Windows takes for Indian letters anyway:
        // named here, it is not searched for letter by letter)
        sans: ['"IBM Plex Sans"', '"Segoe UI"', 'system-ui', '-apple-system', 'Roboto', '"Noto Sans"', '"Noto Sans Bengali"', '"Nirmala UI"', 'sans-serif'],
        // One typeface everywhere: code, keys and numbers use the same family (numbers line up with tabular-nums)
        mono: ['"IBM Plex Sans"', '"Segoe UI"', 'system-ui', '-apple-system', 'Roboto', '"Noto Sans"', '"Noto Sans Bengali"', '"Nirmala UI"', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
