/** @type {import('tailwindcss').Config} */
// The brand (accent) shades are CSS variables (src/index.css): ink blue in light mode, deep green in dark mode
const shades = (name) => Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(n => [n, `rgb(var(--${name}-${n}) / <alpha-value>)`])
);
const brand = shades('brand');

// The pages before the canvas (the first page, the Studio's window, a new font): white and one colour, the ink, and what is lighter of
// it (in the dark theme the two change places); orange (mark) only for the points and handles of an outline (src/index.css)
const sheet = Object.fromEntries(['ink', 'quiet', 'paper', 'wash', 'line', 'edge', 'press', 'onpress', 'mark'].map(n => [n, `rgb(var(--${n}) / <alpha-value>)`]));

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
        ...sheet,
        // Warm neutrals everywhere the app says "gray"; 500 a little darker than stone's, so that small text can be read on the pale
        // grounds as well (4.5 to 1 on gray-100)
        gray: shades('gray'),
      },
      fontSize: {
        // the sizes of those pages (utils.js tells them to tailwind-merge)
        fine: ['12.5px', '16px'],
        note: ['13px', '18px'],
        row: ['15px', '20px'],
        title: ['26px', { lineHeight: '32px', letterSpacing: '-0.015em' }],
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
        // the headline of the first page only (EB Garamond, one of the open model fonts: src/index.css)
        display: ['"EB Garamond Display"', 'Georgia', 'serif'],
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
