import React from 'react';
import { AlertTriangle } from 'lucide-react';

/** Keeps a failing tool view (or a part of the app that could not load) from taking the whole app down. */
export default class ViewErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="py-24 flex flex-col items-center text-center gap-3 text-gray-600 dark:text-gray-300">
        <AlertTriangle size={28} className="text-amber-500" />
        <p className="text-sm max-w-sm">This view could not open. If the app was updated, reloading the page usually fixes it.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => window.location.reload()} className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white">Reload</button>
          <button type="button" onClick={this.props.onClose} className="px-3 py-1.5 rounded-lg text-sm font-semibold border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800">Back to glyphs</button>
        </div>
      </div>
    );
  }
}
