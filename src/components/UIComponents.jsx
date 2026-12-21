import React, { useState, useEffect, useRef } from 'react';
import { cn, MOD_KEY } from '../utils/utils';
import { AlertTriangle, X, ChevronDown, Upload } from 'lucide-react';

export const Button = ({ children, onClick, variant = 'primary', className, disabled, size = 'md', title, autoFocus, ...rest }) => {
  const base = "font-medium transition-all flex items-center justify-center gap-1.5 rounded-lg active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap";
  const sizes = { xs: "px-2 py-1 text-[11px]", sm: "px-2.5 py-1.5 text-xs", md: "px-4 py-2 text-sm", icon: "p-2" };
  const variants = {
    primary: "bg-brand-600 text-white hover:bg-brand-700",
    secondary: "bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300 shadow-sm dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-700",
    danger: "bg-red-50 text-red-600 hover:bg-red-100 border border-red-100 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900 dark:hover:bg-red-900/50",
    ghost: "hover:bg-gray-100 text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-gray-800",
    outline: "border border-gray-200 text-gray-700 dark:text-gray-200 dark:border-gray-700 hover:bg-gray-50 hover:border-gray-300 dark:hover:bg-gray-800",
    active: "bg-brand-600 text-white border-brand-600"
  };
  return (
    <button type="button" {...rest} onClick={onClick} disabled={disabled} title={title} autoFocus={autoFocus} className={cn(base, sizes[size], variants[variant], className)}>
      {children}
    </button>
  );
};

/** Row of toggle buttons where exactly one option is active. */
export const Segmented = ({ options, value, onChange, size = 'sm' }) => (
  <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
    {options.map(({ value: v, label, icon: Icon, title }) => (
      <button
        type="button" key={v} onClick={() => onChange(v)} title={title} aria-pressed={value === v}
        className={cn("flex-1 min-w-0 px-1 rounded-md flex items-center justify-center gap-1.5 font-medium leading-tight transition-all",
          size === 'xs' ? "text-[11px] py-1" : "text-xs py-1.5",
          value === v ? "bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-300" : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200")}
      >
        {Icon && <Icon size={13} className="shrink-0 max-[420px]:hidden" />}{label}
      </button>
    ))}
  </div>
);

/**
 * Range slider with a numeric input.
 * `onChange` fires continuously, `onAfterChange` fires once the user has finished
 * an edit (pointer released, key released or number input blurred) so that it can
 * be used to commit an undo-history entry.
 */
export const SliderControl = ({ label, ariaLabel, value, min, max, step, onChange, onAfterChange, unit = '', typedMin = min, typedMax = max }) => {
  // What the user is typing in the number box. Where a slider allows it (typedMin / typedMax),
  // a typed number may go past the slider's range, for example a scale above 5.
  const [draft, setDraft] = useState(null);
  const name = ariaLabel || (typeof label === 'string' ? label : undefined);
  const commit = () => { if (onAfterChange) onAfterChange(); };
  const endTyping = () => {
    if (draft !== null) {
      const n = Number(draft);
      if (String(draft).trim() !== '' && Number.isFinite(n)) {
        const clamped = Math.max(typedMin, Math.min(typedMax, n));
        if (clamped !== value) onChange(clamped);
      }
      setDraft(null);
    }
    commit();
  };
  return (
    <div className="slider-control space-y-2">
      <div className="flex justify-between items-center">
        <label className="text-xs font-medium text-gray-600 dark:text-gray-300 truncate" title={name}>{label}</label>
        <div className="flex items-center bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md px-1.5 py-0.5 focus-within:border-brand-400 shrink-0">
          <input
            type="number"
            value={draft ?? value}
            min={typedMin}
            max={typedMax}
            step={step}
            onChange={(e) => {
              const raw = e.target.value;
              setDraft(raw);
              const n = Number(raw);
              // Show the change live while the typed number is allowed
              if (raw !== '' && Number.isFinite(n) && n >= typedMin && n <= typedMax) onChange(n);
            }}
            onBlur={endTyping}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            aria-label={name ? `${name} value` : undefined}
            className="num-box w-12 text-right bg-transparent text-xs tabular-nums focus:outline-none"
          />
          <span className="text-xs text-gray-500 dark:text-gray-400 ml-1">{unit}</span>
        </div>
      </div>
      <input
        type="range" min={min} max={max} step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        aria-label={name}
        className="range-input"
      />
    </div>
  );
};

export const ClampedNumberInput = ({ value, min, max, onChange, ...rest }) => {
  const [draft, setDraft] = useState(null);
  const commit = () => {
    if (draft === null) return;
    const n = Math.round(Number(draft));
    if (String(draft).trim() !== '' && Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
    setDraft(null);
  };
  return (
    <input
      type="number" min={min} max={max} {...rest}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
};

/**
 * Number input for an unbounded value (like an offset): typing "-" or clearing the box is
 * allowed while editing; the value updates live whenever the text is a number, and the
 * box shows the real value again when the edit ends.
 */
export const DraftNumberInput = ({ value, onChange, onCommit, ...rest }) => {
  const [draft, setDraft] = useState(null);
  return (
    <input
      type="number" {...rest}
      value={draft ?? value}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const n = Number(raw);
        if (raw.trim() !== '' && Number.isFinite(n)) onChange(n);
      }}
      onBlur={() => { setDraft(null); if (onCommit) onCommit(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
};

/**
 * The app's logo and name. With `onHome` it is a button that goes back to the glyphs; on the
 * glyphs themselves it is left plain, so clicking it there does nothing.
 */
export const AppLogo = ({ compact = false, onHome }) => {
  const Tag = onHome ? 'button' : 'div';
  return (
  <Tag
    {...(onHome ? { type: 'button', onClick: onHome, title: 'Back to the glyphs', 'aria-label': 'GlyphScopeX: back to the glyphs' } : {})}
    className={cn("flex items-center gap-3 shrink-0 text-left", onHome && "rounded-xl -m-1 p-1 hover:bg-gray-100 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500")}
  >
    <svg viewBox="0 0 64 64" className={cn("shrink-0", compact ? "w-8 h-8" : "w-10 h-10")} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="0" y="0" width="64" height="64" rx="14.08" className="fill-[#1e3a5f] dark:fill-[#6fc3a3]" />
      <rect x="9.6" y="9.6" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="18.8" y="9.6" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="28.1" y="9.6" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="37.3" y="9.6" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="46.6" y="9.6" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="9.6" y="18.8" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="18.8" y="18.8" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="28.1" y="18.8" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="37.3" y="18.8" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="46.6" y="18.8" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="9.6" y="28.1" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="18.8" y="28.1" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="28.1" y="28.1" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="26.8" y="26.8" width="10.3" height="10.3" rx="3.0" fill="none" strokeWidth="1.6" className="stroke-[#fafaf9] dark:stroke-[#141312]" />
      <rect x="37.3" y="28.1" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="46.6" y="28.1" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="9.6" y="37.3" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="18.8" y="37.3" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="28.1" y="37.3" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="37.3" y="37.3" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="46.6" y="37.3" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="9.6" y="46.6" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="18.8" y="46.6" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="28.1" y="46.6" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="37.3" y="46.6" width="7.8" height="7.8" rx="1.7" className="fill-[#fafaf9] dark:fill-[#141312]" />
      <rect x="46.6" y="46.6" width="7.8" height="7.8" rx="1.7" opacity="0.2" className="fill-[#fafaf9] dark:fill-[#141312]" />
    </svg>
    {!compact && (
      <div className="font-semibold text-lg tracking-tight text-gray-900 dark:text-white leading-tight whitespace-nowrap">
        <span className="block">Glyph<span className="text-brand-600 dark:text-brand-400">ScopeX</span></span>
        <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">Explore, edit &amp; make fonts</span>
      </div>
    )}
  </Tag>
  );
};

/** Collapsible sidebar section. Open/closed state is remembered per `id`. */
export const Section = ({ id, title, icon: Icon, badge, action, defaultOpen = true, accent = false, dense = false, children }) => {
  const storageKey = `glyphscopex-section-${id}`;
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === null ? defaultOpen : saved === '1';
    } catch {
      return defaultOpen;
    }
  });
  const toggle = () => {
    setOpen(o => {
      try { localStorage.setItem(storageKey, o ? '0' : '1'); } catch { /* storage unavailable */ }
      return !o;
    });
  };
  return (
    <section id={id ? `sb-${id}` : undefined} className="scroll-mt-1 border-b border-gray-100 dark:border-gray-800/80">
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <button type="button" onClick={toggle} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-2 text-left group">
          {Icon && (
            <span className={cn("w-6 h-6 rounded-md flex items-center justify-center shrink-0", accent ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 group-hover:text-brand-600")}>
              <Icon size={13} />
            </span>
          )}
          <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 group-hover:text-gray-800 dark:group-hover:text-gray-200 truncate">{title}</span>
          {badge !== undefined && badge !== null && <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 px-1.5 rounded-full">{badge}</span>}
          <ChevronDown size={14} className={cn("ml-auto text-gray-400 transition-transform shrink-0", !open && "-rotate-90")} />
        </button>
        {action}
      </div>
      {open && <div className={cn("px-4 pb-4", dense ? "space-y-2.5 [&_.slider-control]:space-y-1.5" : "space-y-3")}>{children}</div>}
    </section>
  );
};

/**
 * Dialog focus: move focus into the dialog when it opens (unless a control there took it
 * with autoFocus), keep Tab inside it, and give focus back to where it was when it closes.
 */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const useDialogFocus = () => {
  const ref = useRef(null);
  // Remember the opener while rendering, before a control inside the dialog takes focus with autoFocus
  const [previous] = useState(() => (typeof document !== 'undefined' ? document.activeElement : null));
  useEffect(() => {
    const panel = ref.current;
    if (!panel) return undefined;
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    const onKeyDown = (e) => {
      if (e.key !== 'Tab') return;
      const items = [...panel.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (items.length === 0) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    panel.addEventListener('keydown', onKeyDown);
    return () => {
      panel.removeEventListener('keydown', onKeyDown);
      // Only when focus has nowhere else to be: a dialog opened in its place keeps its own focus
      const nowhere = !document.activeElement || document.activeElement === document.body;
      if (nowhere && previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [previous]);
  return ref;
};

/** Inner part of a dialog, mounted only while it is open so the focus hook runs on open and close. */
export const DialogPanel = ({ className, children, ...rest }) => {
  const ref = useDialogFocus();
  return <div ref={ref} tabIndex={-1} {...rest} className={cn(className, "focus:outline-none")}>{children}</div>;
};

export const ConfirmationModal = ({ isOpen, title, message, onConfirm, onCancel, confirmText = "Confirm", isDangerous = false }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-950/50 backdrop-blur-sm animate-fade-in overflow-y-auto" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } }}>
      <DialogPanel className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl max-w-sm w-full p-6 relative animate-pop my-auto">
        <button type="button" onClick={onCancel} className="absolute top-4 right-4 text-gray-500 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" aria-label="Close">
          <X size={20} />
        </button>

        <div className="flex flex-col items-center text-center gap-3">
          <div className={cn("p-3 rounded-full", isDangerous ? "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400" : "bg-brand-100 text-brand-600 dark:bg-brand-900/50 dark:text-brand-300")}>
            <AlertTriangle size={24} />
          </div>

          <div className="space-y-1">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">{message}</p>
          </div>

          <div className="flex gap-3 w-full mt-4">
            {/* A risky action starts on Cancel, so a stray Enter doesn't confirm it */}
            <Button variant="secondary" onClick={onCancel} className="flex-1" autoFocus={!!isDangerous}>Cancel</Button>
            <Button variant={isDangerous ? "danger" : "primary"} onClick={onConfirm} className="flex-1" autoFocus={!isDangerous}>{confirmText}</Button>
          </div>
        </div>
      </DialogPanel>
    </div>
  );
};

export const ExportOptionsModal = ({ isOpen, title, onClose, onConfirm, confirmText = 'Export', confirmDisabled = false, wide = false, children }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[100] bg-gray-950/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel className={cn("bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full border border-gray-200 dark:border-gray-800 overflow-hidden animate-pop flex flex-col max-h-[calc(100dvh-2rem)]", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="shrink-0 px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center">
          <h3 className="font-semibold text-lg text-gray-900 dark:text-gray-100">{title}</h3>
          <button type="button" onClick={onClose} className="text-gray-500 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-200" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="flex-1 min-h-0 p-4 sm:p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {children}
        </div>
        <div className="shrink-0 px-6 py-3.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/30 flex justify-end gap-3">
          <Button variant="ghost" onClick={onClose}>{onConfirm ? 'Cancel' : 'Close'}</Button>
          {onConfirm && <Button variant="primary" onClick={onConfirm} disabled={confirmDisabled}>{confirmText}</Button>}
        </div>
      </DialogPanel>
    </div>
  );
};

export const CheckboxOption = ({ checked, onChange, children, className }) => (
  <label className={cn("flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors", checked ? "border-brand-300 bg-brand-50/60 dark:border-brand-800 dark:bg-brand-950/30" : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800", className)}>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 text-brand-600 dark:text-brand-400 rounded" />
    {children}
  </label>
);

const SHORTCUT_GROUPS = [
  ['Navigation', [
    [['←', '→', '↑', '↓'], 'Move between glyphs, on to the next page at the edge'],
    [['Home', 'End'], 'First / last glyph on the page'],
    [['Enter', 'I'], 'Inspect the focused glyph (also double-click)'],
    [[MOD_KEY, 'F'], 'Search'],
  ]],
  ['Selection', [
    [['Click'], 'Select a glyph'],
    [[MOD_KEY, 'Click'], 'Add / remove a glyph'],
    [['Shift', 'Click'], 'Select a range'],
    [['Shift', '←→↑↓'], 'Extend the selection'],
    [['Space'], 'Toggle the focused glyph'],
    [[MOD_KEY, 'A'], 'Select the whole page'],
    [['Delete'], 'Remove selected glyphs from the list'],
    [['Esc'], 'Close panel / clear selection'],
  ]],
  ['View & editing', [
    [[MOD_KEY, 'Z'], 'Undo'],
    [[MOD_KEY, 'Y'], 'Redo'],
    [['+', '−'], 'Larger / smaller cards'],
    [['G'], 'Toggle font metric guides'],
    [['T'], 'Open / close the Type Tester'],
    [['O'], 'Open / close the font overview'],
    [['K'], 'Open / close the kerning viewer'],
    [['C'], 'Compare fonts (a page of its own)'],
    [['L'], 'Open / close the Font Lab'],
    [['B'], 'Show / hide the side panel'],
    [['?'], 'This list'],
  ]],
  ['Font Lab project', [
    [[MOD_KEY, 'K'], 'Commands and glyphs: find anything'],
    [[MOD_KEY, 'Shift', 'R'], 'Do the last command again'],
    [[MOD_KEY, 'I'], 'Show / hide the inspector'],
    [['Alt', '1–8'], 'Glyphs, Draw, Features, Marks, Line spacing, Font info, Problems, Axes'],
    [[MOD_KEY, '←→'], 'Draw view: left side of the open glyph (kerning in kerning mode)'],
    [['Alt', '←→'], 'Draw view: right side of the open glyph'],
  ]],
  ['Glyph editor (Font Lab)', [
    [['←→↑↓'], 'Move the selected points (Shift: 10 units)'],
    [[MOD_KEY, 'C'], 'Copy the selected contours'],
    [[MOD_KEY, 'X'], 'Cut them'],
    [[MOD_KEY, 'V'], 'Paste contours, in any glyph of any font'],
    [[MOD_KEY, 'A'], 'Select every point'],
    [['Delete'], 'Delete the selected points'],
    [['Enter', 'Esc'], 'Stop drawing with the pen'],
  ]],
];

export const ShortcutsModal = ({ isOpen, onClose }) => (
  <ExportOptionsModal isOpen={isOpen} title="Keyboard shortcuts" onClose={onClose} wide>
    <div className="grid sm:grid-cols-2 gap-x-8 gap-y-5">
      {SHORTCUT_GROUPS.map(([group, items]) => (
        <section key={group} className={group === 'Selection' ? 'sm:row-span-2' : ''}>
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">{group}</h4>
          <ul className="space-y-1.5">
            {items.map(([keys, label]) => (
              <li key={label} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-600 dark:text-gray-300">{label}</span>
                <span className="flex items-center gap-1 shrink-0">
                  {keys.map(k => <kbd key={k} className="min-w-[1.6rem] text-center text-[11px] tabular-nums px-1.5 py-0.5 rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 shadow-[0_1px_0_rgba(0,0,0,0.06)]">{k}</kbd>)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  </ExportOptionsModal>
);

/** A small "Open fonts" file button, for empty states that need more fonts. */
export const OpenFontsButton = ({ onFiles, label = 'Open fonts', className }) => (
  <label className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500', className)}>
    <Upload size={13} /> {label}
    <input type="file" className="sr-only" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple onChange={onFiles} />
  </label>
);

