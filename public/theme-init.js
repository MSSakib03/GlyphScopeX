// Applies the saved dark theme before the page is drawn, so dark mode doesn't flash white on load.
// Kept in step with readInitialDark in src/App.jsx.
(function () {
  try {
    var saved = localStorage.getItem('glyphscopex-theme');
    var dark = saved === 'dark' || (saved !== 'light' && localStorage.getItem('glyphscopex-dark') === '1');
    if (dark) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    }
  } catch (e) { /* storage unavailable */ }
})();
