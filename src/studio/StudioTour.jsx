// The tour of the Studio. The first times a project is open it is offered in a small card that takes no room
// from the work; taken, it goes from one real control to the next and says what each is for. It can be left at
// any step, is not offered again once taken or declined, and Help starts it whenever it is wanted.

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Compass, X } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { START_TOUR, cardPlace, noteDone, noteOffer, stopsShown, tourOffered } from './tour';

const view = () => ({ w: window.innerWidth, h: window.innerHeight });
const store = () => window.localStorage;
const busy = () => !!document.querySelector('[role=dialog]:not([data-tour]), [aria-modal=true]:not([data-tour])');

const Stops = ({ onEnd }) => {
  const t = useT(); const [stops, setStops] = useState(() => stopsShown(document, view())); const [at, setAt] = useState(0); const [place, setPlace] = useState(null); const card = useRef(null);
  const stop = stops[Math.min(at, stops.length - 1)]; const last = at >= stops.length - 1;
  // the controls move when the window changes: found again
  useEffect(() => { const again = () => setStops(stopsShown(document, view())); window.addEventListener('resize', again); return () => window.removeEventListener('resize', again); }, []);
  useLayoutEffect(() => { if (stop && card.current) setPlace(cardPlace(stop.box, { w: card.current.offsetWidth, h: card.current.offsetHeight }, view())); }, [stop]);
  // the keyboard starts on Next (a frame later: the card has its place then, and the button that began the tour is gone)
  useEffect(() => {
    const take = () => { if (!card.current?.contains(document.activeElement)) card.current?.querySelector('[data-next]')?.focus({ preventScroll: true }); };
    const frame = window.requestAnimationFrame(take); const later = window.setTimeout(take, 150); return () => { window.cancelAnimationFrame(frame); window.clearTimeout(later); };
  }, [at]);
  useEffect(() => { if (!stops.length) onEnd('nothing'); }, [stops.length, onEnd]);
  const go = useCallback((d) => setAt(a => Math.max(0, Math.min(stops.length - 1, a + d))), [stops.length]);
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
        <div className="flex items-start gap-2"><h2 id="tour-title" className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t(stop.title)}</h2><span className="shrink-0 text-[11px] tabular-nums text-gray-500 dark:text-gray-400" aria-label={t('Step {a} of {n}', { a: at + 1, n: stops.length })}>{at + 1} / {stops.length}</span></div>
        <p id="tour-text" className="text-[13px] leading-snug text-gray-700 dark:text-gray-200">{t(stop.text)}</p>
        <div className="flex items-center gap-2 pt-1">
          <Button size="sm" variant="ghost" onClick={() => onEnd('left')} className="[@media(pointer:coarse)]:h-10">{t('Leave the tour')}</Button>
          <span className="flex-1" />
          {at > 0 && <Button size="sm" variant="secondary" onClick={() => go(-1)} className="[@media(pointer:coarse)]:h-10">{t('Back')}</Button>}
          <Button data-next size="sm" onClick={() => (last ? onEnd('taken') : go(1))} className="[@media(pointer:coarse)]:h-10">{last ? t('Done') : t('Next')}</Button>
        </div>
      </div>
    </div>
  );
};

const StudioTour = () => {
  const t = useT(); const [state, setState] = useState('off'); const offer = useRef(null); // off | offer | on
  // offered a moment after the project is open, when no dialog is in the way
  useEffect(() => {
    let tries = 0; let timer = 0;
    const look = () => { if (!tourOffered(store())) return; if (busy() && tries++ < 20) { timer = window.setTimeout(look, 1500); return; } if (!busy()) { noteOffer(store()); setState(s => (s === 'off' ? 'offer' : s)); } };
    timer = window.setTimeout(look, 1200); return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => { const start = () => setState('on'); window.addEventListener(START_TOUR, start); return () => window.removeEventListener(START_TOUR, start); }, []);
  // the offer steps aside as soon as the work goes on: it is in nobody's way
  useEffect(() => {
    if (state !== 'offer') return undefined;
    const away = (e) => { if (!offer.current?.contains(e.target)) setState('off'); };
    window.addEventListener('pointerdown', away, true); return () => window.removeEventListener('pointerdown', away, true);
  }, [state]);
  const end = useCallback((how) => { if (how !== 'nothing') noteDone(store(), how); setState('off'); }, []);
  if (state === 'on') return <Stops onEnd={end} />;
  if (state !== 'offer') return null;
  return (
    <div ref={offer} data-tour="offer" role="region" aria-label={t('Tour of the Studio')} className="fixed z-[70] left-1/2 -translate-x-1/2 bottom-20 w-[min(24rem,calc(100vw-1rem))] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl p-3 flex items-center gap-3 pointer-events-none [&_button]:pointer-events-auto">{/* (only its two buttons take a click: what lies under the card stays within reach) */}
      <span className="w-9 h-9 shrink-0 rounded-lg bg-brand-600 text-white flex items-center justify-center"><Compass size={18} /></span>
      <p className="flex-1 min-w-0 text-[13px] leading-snug text-gray-700 dark:text-gray-200"><span className="block font-semibold text-gray-900 dark:text-white">{t('New here?')}</span>{t('A short tour shows where things are.')}</p>
      <Button size="sm" onClick={() => setState('on')} className="[@media(pointer:coarse)]:h-10">{t('Show me')}</Button>
      <button type="button" aria-label={t('No tour: Help has it whenever you want')} title={t('No tour: Help has it whenever you want')} onClick={() => end('declined')} className="w-8 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 shrink-0 rounded-md flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"><X size={16} /></button>
    </div>
  );
};

export default StudioTour;
