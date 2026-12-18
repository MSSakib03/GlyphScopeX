import React from 'react';

/**
 * If drawing the page fails, show a way out instead of a blank page: reload, or reload
 * without the saved settings and remembered fonts (in case one of those causes the failure).
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, resetting: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('GlyphScopeX stopped with an error', error, info?.componentStack);
  }

  resetAndReload = async () => {
    this.setState({ resetting: true });
    try {
      // Everything this app keeps on the device: settings, kept glyph edits, the Type Tester's text
      // and which panels were open
      Object.keys(localStorage).filter(k => k.startsWith('glyphscopex')).forEach(k => localStorage.removeItem(k));
      const { clearStoredFonts } = await import('../utils/fontStore');
      await clearStoredFonts();
    } catch { /* storage unavailable: reload anyway */ }
    window.location.reload();
  };

  render() {
    const { error, resetting } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-950 text-gray-800 dark:text-gray-100">
        <div className="max-w-md w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 shadow-xl space-y-4">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">GlyphScopeX hit an error and couldn't show this page. Reloading usually fixes it. If it keeps happening, reload without your saved settings and remembered fonts.</p>
          <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400 break-words">{String(error?.message || error)}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.location.reload()} className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">Reload</button>
            <button type="button" onClick={this.resetAndReload} disabled={resetting} className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">Reload without saved data</button>
          </div>
        </div>
      </div>
    );
  }
}
