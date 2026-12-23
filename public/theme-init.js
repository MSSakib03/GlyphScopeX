// Applies the saved dark theme before the page is drawn, so dark mode doesn't flash white on load.
// Kept in step with readInitialDark in src/App.jsx.
(function () {
  try {
    var saved = localStorage.getItem('glyphscopex-theme');
    var dark = saved === 'dark' || (saved !== 'light' && localStorage.getItem('glyphscopex-dark') === '1');
    // The words that stand in for the app while it loads are for a first visit
    if (location.protocol === 'file:' || localStorage.getItem('glyphscopex-prefs-v1')) document.documentElement.classList.add('been-here');
    if (dark) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
      // The tab icon follows the app's theme (favicon.svg is the light one)
      var icon = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
      if (icon) icon.setAttribute('href', icon.getAttribute('href').replace('favicon.svg', 'favicon-dark.svg'));
    }
  } catch (e) { /* storage unavailable */ }

  // On a slow or broken connection the app's own script may be late or never come. Rather than leave
  // the page empty, show the words that stand in for the app, and offer another try if it failed.
  var waiting = function () { return document.querySelector('#root .boot'); };
  var showWords = function () { if (waiting()) document.documentElement.classList.remove('been-here'); };
  setTimeout(showWords, 4000);
  window.addEventListener('load', function () {
    setTimeout(function () {
      var words = waiting();
      if (!words) return;
      showWords();
      var note = document.createElement('p');
      note.className = 'boot-failed';
      note.setAttribute('role', 'alert');
      note.textContent = 'The app did not finish loading. Check your connection. ';
      var again = document.createElement('button');
      again.type = 'button';
      again.textContent = 'Try again';
      again.onclick = function () { location.reload(); };
      note.appendChild(again);
      words.insertBefore(note, words.firstChild);
    }, 1500);
  });
})();
