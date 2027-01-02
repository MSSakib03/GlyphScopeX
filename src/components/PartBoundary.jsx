// Around a part that is fetched when it is needed (lazyPart.js): one that does not load, or that fails, says so where it would
// have stood. What is around it, and the work in it, stays.
import React from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle } from 'lucide-react';
import { Button, DialogPanel } from './UIComponents';

const TITLE = { true: 'This part could not load', false: 'This part could not open' };
const WORDS = { true: 'Check the connection and try again. If the app was updated in the meantime, reload the page. Your work stays.', false: 'Try again, or reload the page. Your work stays.' };

const says = ({ notLoaded, onAgain, onClose = null }) => (
  <div role="alert" data-part-failed className="p-6 flex flex-col items-center text-center gap-2 text-sm text-gray-600 dark:text-gray-300">
    <AlertTriangle size={22} className="text-amber-600 dark:text-amber-400" />
    <p className="font-semibold text-gray-900 dark:text-white">{TITLE[notLoaded]}</p>
    <p className="max-w-sm">{WORDS[notLoaded]}</p>
    <div className="flex flex-wrap justify-center gap-2 mt-1">
      <Button size="sm" onClick={onAgain}>Try again</Button>
      <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>Reload</Button>
      {onClose && <Button size="sm" variant="outline" onClick={onClose}>Close</Button>}
    </div>
  </div>
);

export default class PartBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error) {
    console.error(error);
    if (this.props.kind === 'tool') toast.error((x) => <span className="flex items-center gap-3"><span>The tool could not load. Check the connection.</span><button type="button" onClick={() => { toast.dismiss(x.id); this.props.onAgain(); }} className="shrink-0 px-2.5 py-1 min-h-8 rounded-md bg-brand-600 text-onpress text-xs font-semibold hover:bg-press/85">Try again</button></span>, { id: 'part-failed', duration: 10000 });
  }

  componentWillUnmount() { if (this.state.error) this.props.onLeave?.(); }

  render() {
    const { error } = this.state; const { kind, onAgain, onClose, children } = this.props;
    if (!error) return children;
    if (kind === 'tool') return null;
    const words = says({ notLoaded: !!error.notLoaded, onAgain, onClose: kind === 'window' ? onClose : null });
    if (kind !== 'window') return words;
    return (
      <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[8vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); } }}>
        <DialogPanel role="dialog" aria-modal="true" aria-label={TITLE[!!error.notLoaded]} className="w-full max-w-md rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl">{words}</DialogPanel>
      </div>
    );
  }
}
