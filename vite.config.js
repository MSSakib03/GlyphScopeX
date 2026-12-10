const { defineConfig } = require('vite');
const react = require('@vitejs/plugin-react');

module.exports = defineConfig({
  plugins: [react()],
  base: './',
  build: {
    // unicodeNames.js (~5 MB of Unicode character names) is lazy-loaded on start-up;
    // its size is expected, so don't warn about it on every build.
    chunkSizeWarningLimit: 6000,
  },
});