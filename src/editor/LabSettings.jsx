import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Settings, Search, X, Keyboard, LayoutPanelLeft, PenTool, ShieldCheck, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { fieldCls } from '../fontlab/labUtils';
import { usePref, KEYS_PREF, comboOf, assignKey, BUILT_IN_WORKSPACES, WORKSPACES_PREF } from '../fontlab/labPrefs';
import { CHECK_GROUPS } from '../fontlab/engine/health';
import { useT, LANG_PREF, LANGS } from '../fontlab/i18n';
import { Languages } from 'lucide-react';


const Row = ({ label, hint, children }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 border-b border-gray-100 dark:border-gray-800 last:border-0">
    <div className="min-w-0 flex-1">
      <div className="text-xs text-gray-800 dark:text-gray-100">{label}</div>
      {hint && <div className="text-[11px] text-gray-500 dark:text-gray-400">{hint}</div>}
    </div>
    {children}
  </div>
);
const Switch = ({ on, onChange, label }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
    className={cn('relative h-5 w-9 rounded-full transition-colors', on ? 'bg-brand-600' : 'bg-gray-300 dark:bg-gray-700')}>
    <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all', on ? 'left-[1.15rem]' : 'left-0.5')} />
  </button>
);

const Section = ({ icon, title, children, extra }) => { const Icon = icon; return (
  <section className="rounded-xl border border-gray-200 dark:border-gray-800 px-3 py-2">
    <div className="flex items-center gap-2 pb-1"><Icon size={14} className="text-brand-600 dark:text-brand-400" /><h3 className="flex-1 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{title}</h3>{extra}</div>
    {children}
  </section>
); };

/**
 * Font Lab settings (FontLab Preferences): drawing, checks, keyboard shortcuts for any command
 * and workspaces, all behind one search box.
 */
const LabSettings = ({ commands, current, onWorkspace, checksOff, setChecksOff, onClose }) => {
  const t = useT();
  const [lang, setLang] = usePref(LANG_PREF, 'en');
  const [query, setQuery] = useState('');
  const [keyMap, setKeyMap] = usePref(KEYS_PREF, {});
  const [workspaces, setWorkspaces] = usePref(WORKSPACES_PREF, []);
  const [snap, setSnap] = usePref('gsx.lab.snap', 1);
  const [problems, setProblems] = usePref('gsx.lab.showProblems', 1);
  const [brush, setBrush] = usePref('gsx.lab.brush', 60);
  const [caption, setCaption] = usePref('gsx.lab.caption', 'char');
  const [layout, setLayout] = usePref('gsx.lab.layout', 'grid');
  const [listening, setListening] = useState(null);
  const [wsName, setWsName] = useState('');
  const searchRef = useRef(null);
  const q = query.trim().toLowerCase();
  const hit = (...words) => !q || words.flatMap(w => [w, t(w)]).join(' ').toLowerCase().includes(q);

  useEffect(() => { searchRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (listening) {
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') { setListening(null); return; }
        if (e.key === 'Backspace' || e.key === 'Delete') { setKeyMap(assignKey(keyMap, listening, null)); setListening(null); return; }
        const combo = comboOf(e);
        if (!combo) return;
        const next = assignKey(keyMap, listening, combo);
        if (next.error) { toast.error(next.error); return; }
        const lost = Object.keys(keyMap).find(k => keyMap[k] === combo && k !== listening);
        if (lost) toast(`${combo} moved from “${commands.find(c => c.id === lost)?.label || lost}”.`);
        setKeyMap(next); setListening(null);
        return;
      }
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, keyMap, setKeyMap, commands, onClose]);

  const own = Array.isArray(workspaces) ? workspaces : [];
  const allWs = [...BUILT_IN_WORKSPACES, ...own];
  const drawing = [
    { id: 'snap', label: 'Snap to points, guides and metrics while drawing', hint: 'Hold Alt to move freely.', el: <Switch label="Snap" on={String(snap) !== '0'} onChange={(v) => setSnap(v ? '1' : '0')} /> },
    { id: 'problems', label: 'Mark outline problems in the drawing', el: <Switch label="Mark problems" on={String(problems) !== '0'} onChange={(v) => setProblems(v ? '1' : '0')} /> },
    { id: 'brush', label: 'Brush width', hint: 'In font units.', el: <input type="number" min="2" max="1000" value={brush} onChange={(e) => setBrush(String(Math.max(2, Number(e.target.value) || 60)))} className={cn(fieldCls, 'w-24 py-1 text-xs')} aria-label="Brush width" /> },
    { id: 'caption', label: 'Caption under each glyph in Glyphs', el: (
      <select value={caption} onChange={(e) => setCaption(e.target.value)} className={cn(fieldCls, 'w-auto py-1 text-xs')} aria-label="Caption">
        <option value="char">{t('Character')}</option><option value="name">{t('Name')}</option><option value="code">{t('Code point')}</option><option value="width">{t('Width')}</option><option value="sides">{t('Left · right')}</option>
      </select>) },
    { id: 'layout', label: 'Glyphs view as', el: (
      <select value={layout} onChange={(e) => setLayout(e.target.value)} className={cn(fieldCls, 'w-auto py-1 text-xs')} aria-label="Glyphs layout">
        <option value="grid">{t('Cells')}</option><option value="list">{t('A table')}</option>
      </select>) },
  ].filter(r => hit(r.label, r.hint || '', 'drawing glyphs'));
  const checks = CHECK_GROUPS.filter(c => hit(c.label, c.group, 'problems checks'));
  const keyed = commands.filter(c => hit(c.label, c.group, keyMap[c.id] || '', c.keys || '', 'keyboard shortcut keys'));
  const wsShown = allWs.filter(w => hit(w.name, 'workspace layout'));
  const keyed2 = [...new Set(keyed.map(c => c.group))];
  const nothing = !hit('Language', 'Language of the Font Lab', 'বাংলা English') && !drawing.length && !checks.length && !keyed.length && !wsShown.length;

  const saveWs = () => {
    const name = wsName.trim();
    if (!name) return;
    if (BUILT_IN_WORKSPACES.some(w => w.name === name)) { toast.error('That name is taken by a ready-made workspace.'); return; }
    setWorkspaces([...own.filter(w => w.name !== name), { name, ...current(), caption, layout }]);
    toast.success(`Saved the workspace ${name}.`); setWsName('');
  };


  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/30 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Settings" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xl overflow-hidden">
        <div className="flex items-center gap-2 border-b border-gray-200 dark:border-gray-800 px-4 py-2.5">
          <Settings size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t('Settings')}</h2>
          <div className="relative flex-1 ml-2">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Find a setting, a command or a key')} aria-label="Find a setting" className={cn(fieldCls, 'pl-7 py-1 text-xs')} />
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={16} /></Button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {nothing && <p className="px-1 py-6 text-center text-xs text-gray-500">{t('Nothing matches “{q}”.', { q: query })}</p>}
          {hit('Language', 'Language of the Font Lab', 'বাংলা English') && (
            <Section icon={Languages} title={t('Language')}>
              <Row label={t('Language of the Font Lab')} hint={t('Words not translated yet stay in English.')}>
                <div role="radiogroup" aria-label={t('Language')} className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg text-xs">
                  {LANGS.map(l => <button key={l.value} type="button" role="radio" aria-checked={lang === l.value} onClick={() => setLang(l.value)} className={cn('px-2.5 py-1 rounded-md', lang === l.value ? 'bg-white dark:bg-gray-900 shadow-sm font-medium text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400')}>{l.label}</button>)}
                </div>
              </Row>
            </Section>
          )}
          {wsShown.length > 0 && (
            <Section icon={LayoutPanelLeft} title={t('Workspaces')}>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 pb-1">{t('A workspace opens a view with the inspector set up for one kind of work.')}</p>
              <div className="flex flex-wrap gap-1.5 pb-2">
                {wsShown.map(w => (
                  <span key={w.name} className="flex items-center rounded-lg border border-gray-200 dark:border-gray-700">
                    <button type="button" onClick={() => { onWorkspace(w); onClose(); }} className="px-2 py-1 text-xs text-gray-800 dark:text-gray-100 hover:text-brand-700 dark:hover:text-brand-300">{w.builtIn ? t(w.name) : w.name}</button>
                    {!w.builtIn && <button type="button" onClick={() => setWorkspaces(own.filter(x => x.name !== w.name))} aria-label={`Delete the workspace ${w.name}`} className="pr-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><Trash2 size={11} /></button>}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2 pb-1">
                <input value={wsName} onChange={(e) => setWsName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveWs(); }} placeholder={t('Name the layout you have now')} aria-label="Workspace name" className={cn(fieldCls, 'py-1 text-xs')} />
                <Button size="xs" variant="outline" disabled={!wsName.trim()} onClick={saveWs}>{t('Save workspace')}</Button>
              </div>
            </Section>
          )}
          {drawing.length > 0 && (
            <Section icon={PenTool} title={t('Drawing and glyphs')}>
              {drawing.map(r => <Row key={r.id} label={t(r.label)} hint={r.hint && t(r.hint)}>{r.el}</Row>)}
            </Section>
          )}
          {checks.length > 0 && (
            <Section icon={ShieldCheck} title={t('Problem checks')}>
              {checks.map(c => (
                <Row key={c.id} label={t(c.label)} hint={t(c.group)}>
                  <Switch label={c.label} on={!checksOff?.has(c.id)} onChange={(v) => { const next = new Set(checksOff || []); if (v) next.delete(c.id); else next.add(c.id); setChecksOff(next); }} />
                </Row>
              ))}
            </Section>
          )}
          {keyed.length > 0 && (
            <Section icon={Keyboard} title={t('Keyboard shortcuts')} extra={Object.keys(keyMap || {}).length > 0 && <Button size="xs" variant="ghost" onClick={() => setKeyMap({})}><RotateCcw size={12} /> {t('Reset')}</Button>}>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 pb-1">{t('Click a key, then press the new one, with Ctrl or Alt (or a key from F1 to F12). Backspace clears it.')}</p>
              {keyed2.map(gr => (
                <div key={gr}>
                  <div className="pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400">{gr}</div>
                  {keyed.filter(c => c.group === gr).map(c => {
                    const mine = keyMap?.[c.id];
                    return (
                      <Row key={c.id} label={c.label}>
                        <button type="button" onClick={() => setListening(listening === c.id ? null : c.id)} aria-label={`Shortcut for ${c.label}`}
                          className={cn('min-w-[5.5rem] rounded-md border px-2 py-0.5 text-[11px] tabular-nums', listening === c.id ? 'border-brand-500 text-brand-700 dark:text-brand-300 animate-pulse' : mine ? 'border-brand-300 dark:border-brand-800 text-gray-800 dark:text-gray-100' : 'border-gray-200 dark:border-gray-700 text-gray-500')}>
                          {listening === c.id ? t('Press a key…') : mine || c.keys || t('Add a key')}
                        </button>
                      </Row>
                    );
                  })}
                </div>
              ))}
            </Section>
          )}
        </div>
      </div>
    </div>
  );
};

export default LabSettings;
