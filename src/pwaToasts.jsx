import { drawingOnPhone, whenQuiet } from './toastPlace';
import toast from 'react-hot-toast';

/** The app now opens without a connection (said once, when it is first kept). */
export const offlineReady = () => whenQuiet(() => toast.success('GlyphScopeX now works offline on this device too.', { id: 'offline-ready', duration: 5000 }), 1500, drawingOnPhone);

/** A new version is ready: offer to switch to it. */
export const offerUpdate = (apply) => whenQuiet(() => toast((t) => (
  <span className="flex items-center gap-3">
    <span>A new version of GlyphScopeX is ready.</span>
    <button type="button" onClick={() => { toast.dismiss(t.id); apply(); }} className="shrink-0 px-2.5 py-1 rounded-md bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700">Reload</button>
  </span>
), { id: 'new-version', duration: Infinity }));
