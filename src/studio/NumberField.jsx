import { useT } from '../fontlab/i18n';
import React, { useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { keyboardFor, readNumber } from '../editor/numberMath';
import { fieldCls, labelCls } from '../fontlab/labUtils';
import { still } from './still';

/**
 * A number field for font units, as in FontLab: type arithmetic (300*1.2, +=20, 120%), drag the
 * label sideways to change the value (Shift ×10, Alt ×0.1), arrows ±1 (Shift ±10). Enter or
 * leaving the field applies; Esc puts the old value back.
 *
 * With `allowLink`, text that is not a number (such as "n" or "o+10") is handed to `onLink`
 * instead, and `linkHint` shows what it works out to.
 *
 * `relative` is for a field that does something each time (turn by …): it goes back to its value
 * once the number is used, so leaving it does nothing more.
 *
 * `refuse`: (number) → true for one that makes no sense here (a size of 0): the old value stays, as it does for letters.
 */
const Field = ({ label, value, onChange, step = 1, min = -Infinity, max = Infinity, round = true, relative = false, refuse = null, disabled = false, allowLink = false, link = '', onLink, linkHint = null, title, className, inputClassName, ariaLabel, suffix }) => {
  const tr = useT();
  const shown = allowLink && link ? link : (value === null || value === undefined || Number.isNaN(value) ? '' : String(round ? Math.round(value) : +(+value).toFixed(2)));
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  const [typed, setTyped] = useState(false); // something is written here that is not applied yet
  const [was, setWas] = useState(shown);
  if (was !== shown && !(focused && typed)) { setWas(shown); setText(shown); }
  const clamp = (v) => Math.max(min, Math.min(max, round ? Math.round(v) : +v.toFixed(4))); // (tenths added up make 15.299999999999999)
  const cancelled = useRef(false);
  const commit = () => {
    const t = text.trim(); const skip = cancelled.current || !typed;
    // the field shows its value again; a new one comes with the next render (or none, when it was over the limit)
    cancelled.current = false; setTyped(false); setText(shown);
    if (skip || t === shown) return;
    if (allowLink && onLink && t !== '' && !Number.isFinite(readNumber(t, value || 0))) { onLink(t); return; }
    if (allowLink && onLink && link && t === '') { onLink(''); return; }
    const v = readNumber(t, value || 0);
    if (Number.isFinite(v) && !refuse?.(v)) { if (allowLink && link) onLink?.(''); onChange(clamp(v)); }
  };

  // drag the label to change the value
  const drag = useRef(null); const dragged = useRef(false);
  const onLabelDown = (e) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault(); dragged.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const written = typed ? readNumber(text, value || 0) : NaN; // (a number written here and not applied yet is where the drag begins)
    drag.current = { x: e.clientX, start: Number.isFinite(written) ? written : Number(value) || 0, moved: false };
  };
  const onLabelMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) < 2 && !d.moved) return;
    d.moved = true; dragged.current = true;
    const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    setText(String(clamp(d.start + Math.round(dx / 2) * step * k)));
  };
  const onLabelUp = () => {
    const d = drag.current; drag.current = null;
    if (!d?.moved) return;
    const v = readNumber(text, d.start);
    setTyped(false); setText(shown);
    if (Number.isFinite(v) && v !== (Number(value) || 0)) { if (allowLink && link) onLink?.(''); onChange(clamp(v)); } // (a number takes the link's place, as when it is typed)
  };
  const onLabelCancel = () => { if (drag.current?.moved) setText(shown); drag.current = null; };

  return (
    <label className={cn('block min-w-0', className)} title={title}>
      {label && (
        <span
          className={cn(labelCls, 'flex items-center gap-1 select-none', !disabled && 'cursor-ew-resize')}
          onPointerDown={onLabelDown} onPointerMove={onLabelMove} onPointerUp={onLabelUp} onPointerCancel={onLabelCancel}
          onClick={(e) => { if (dragged.current) e.preventDefault(); /* (a drag is over when it ends: with the keys in the field the next tool key would be typed there) */ dragged.current = false; }}
        >{tr(label)}{allowLink && link && linkHint && <span className={cn('ml-auto tabular-nums', linkHint.error ? 'text-red-600 dark:text-red-400' : 'text-brand-600 dark:text-brand-400')} title={linkHint.error || 'What the link works out to'}>{linkHint.error ? '!' : linkHint.value}</span>}</span>
      )}
      <span className="relative block">
        <input
          type="text" inputMode={allowLink ? 'text' : keyboardFor(min)} value={text} disabled={disabled} aria-label={ariaLabel || label}
          onFocus={(e) => { cancelled.current = false; setFocused(true); e.target.select(); }}
          onBlur={() => { setFocused(false); commit(); }}
          onChange={(e) => { setTyped(true); setText(e.target.value); }}
          onKeyDown={(e) => {
            // leaving the field is what applies it, once
            if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
            else if (e.key === 'Escape') { e.preventDefault(); cancelled.current = true; e.currentTarget.blur(); }
            else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !(allowLink && link)) {
              e.preventDefault();
              const cur = readNumber(text, value || 0);
              const base = Number.isFinite(cur) ? cur : (value || 0);
              const v = clamp(base + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
              setTyped(false); setText(relative ? shown : String(v)); onChange(v);
            }
          }}
          className={cn(fieldCls, 'mt-0.5 py-1 [@media(pointer:coarse)]:min-h-9 tabular-nums', allowLink && link && 'text-brand-700 dark:text-brand-300', suffix && 'pr-7', inputClassName)}
        />
        {suffix && <span className="absolute right-2 top-1/2 -translate-y-1/2 mt-px text-[11px] text-gray-500 dark:text-gray-400 pointer-events-none">{suffix}</span>}
      </span>
    </label>
  );
};

/** (drawn again only when its number or its words change) */
const Still = still(Field);
const NumberField = (props) => <Still {...props} />;

export default NumberField;
