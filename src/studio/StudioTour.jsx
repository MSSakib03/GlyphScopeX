// The tour of the Studio. It is offered once, on the start page (TourOffer.jsx), and never over a drawing; taken, it goes from
// one real control to the next and says what each is for. It can be left at any step, and Help starts it whenever it is wanted.

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { START_TOUR, cardPlace, noteDone, stopsShown, tourWaits } from './tour';

const view = () => ({ w: window.innerWidth, h: window.innerHeight });
const store = () => window.localStorage;
const busy = () => !!document.querySelector('[role=dialog]:not([data-tour]), [aria-modal=true]:not([data-tour])');

const Stops = ({ onEnd }) => {
  const t = useT(); const [stops, setStops] = useState(() => stopsShown(document, view())); const [at, setAt] = useState(0); const [place, setPlace] = useState(null); const card = useRef(null);
  const now = Math.max(0, Math.min(at, stops.length - 1)); const stop = stops[now]; const last = now >= stops.length - 1; // (a window made smaller may show fewer of them)
  // the controls move when the window changes: found again
  useEffect(() => { const again = () => setStops(stopsShown(document, view())); window.addEventListener('resize', again); return () => window.removeEventListener('resize', again); }, []);
  useLayoutEffect(() => { if (stop && card.current) setPlace(cardPlace(stop.box, { w: card.current.offsetWidth, h: card.current.offsetHeight }, view())); }, [stop]);
  // the keyboard starts on Next (a frame later: the card has its place then, and the button that began the tour is gone)
  useEffect(() => {
    const take = () => { if (!card.current?.contains(document.activeElement)) card.current?.querySelector('[data-next]')?.focus({ preventScroll: true }); };
    const frame = window.requestAnimationFrame(take); const later = window.setTimeout(take, 150); return () => { window.cancelAnimationFrame(frame); window.clearTimeout(later); };
  }, [at]);
  useEffect(() => { if (!stops.length) onEnd('nothing'); }, [stops.length, onEnd]);
  const go = useCallback((d) => setAt(a => Math.max(0, Math.min(stops.length - 1, Math.min(stops.length - 1, a) + d))), [stops.length]);
  useEffect(() => {
    const key = (e) => {
      e.stopPropagation(); // the keys of the Studio rest while the tour is on
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onEnd('left'); } else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(-1); }
      else if (e.key === 'Tab') { const stopsAt = [...card.current.querySelectorAll('button')]; const i = stopsAt.indexOf(document.activeElement); e.preventDefault(); e.stopPropagation(); stopsAt[(i + (e.shiftKey ? -1 : 1) + stopsAt.length) % stopsAt.length]?.focus(); }
    };
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true);
  }, [go, onEnd]);
  if (!stop) return null;
  const b = stop.box; const pad = 4;
  return (
    <div data-tour="stops" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" className="fixed inset-0 z-[120]" onPointerDown={(e) => { if (!card.current?.contains(e.target)) onEnd('left'); }}>
      {/* the control in the light, the rest dimmed */}
      <div aria-hidden="true" data-tour-light className="absolute rounded-lg ring-2 ring-brand-500 motion-safe:transition-all motion-safe:duration-200" style={{ left: b.left - pad, top: b.top - pad, width: b.width + pad * 2, height: b.height + pad * 2, boxShadow: '0 0 0 200vmax rgba(3, 7, 18, 0.5)' }} />
      <div ref={card} className="absolute w-[min(20rem,calc(100vw-1rem))] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl p-4 space-y-2" style={place || cardPlace(stop.box, { w: Math.min(320, window.innerWidth - 16), h: 190 }, view()) /* (its measured place a moment later) */}>
        <div className="flex items-start gap-2"><h2 id="tour-title" className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t(stop.title)}</h2><span className="shrink-0 text-[11px] tabular-nums text-gray-500 dark:text-gray-400" aria-label={t('Step {a} of {n}', { a: now + 1, n: stops.length })}>{now + 1} / {stops.length}</span></div>
        <p id="tour-text" className="text-sm leading-snug text-gray-700 dark:text-gray-200">{t(stop.text)}</p>
        <div className="flex items-center gap-2 pt-1">
          <Button size="sm" variant="ghost" onClick={() => onEnd('left')} className="[@media(pointer:coarse)]:h-10">{t('Leave the tour')}</Button>
          <span className="flex-1" />
          {now > 0 && <Button size="sm" variant="secondary" onClick={() => go(-1)} className="[@media(pointer:coarse)]:h-10">{t('Back')}</Button>}
          <Button data-next size="sm" onClick={() => (last ? onEnd('taken') : go(1))} className="[@media(pointer:coarse)]:h-10">{last ? t('Done') : t('Next')}</Button>
        </div>
      </div>
    </div>
  );
};

/** `byItself`: a tour that was asked for on the start page may begin now (not over the card of the Basics). */
const StudioTour = ({ byItself = true }) => {
  const [on, setOn] = useState(false);
  // asked for on the start page: a moment after the font is open, when no dialog is in the way
  useEffect(() => {
    if (!byItself || !tourWaits(store())) return undefined; let tries = 0; let timer = 0;
    const look = () => { if (busy() && tries++ < 40) { timer = window.setTimeout(look, 1000); return; } if (!busy()) setOn(true); };
    timer = window.setTimeout(look, 900); return () => { window.clearTimeout(timer); };
  }, [byItself]);
  useEffect(() => { const start = () => setOn(true); window.addEventListener(START_TOUR, start); return () => window.removeEventListener(START_TOUR, start); }, []);
  const end = useCallback((how) => { if (how !== 'nothing') noteDone(store(), how); setOn(false); }, []);
  return on ? <Stops onEnd={end} /> : null;
};

export default StudioTour;
