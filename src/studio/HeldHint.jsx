// What the tool in hand does while Shift, Alt or Ctrl is held, in the status line: read from the tool's own help (tools.js).

import React, { useEffect, useState } from 'react';
import { useT } from '../fontlab/i18n';
import { heldRows } from './heldRows';
import { keyText } from './commands';

/** @param tool  the id of the tool; `rest`: what stands there while no key is held */
const HeldHint = ({ tool, rest = null }) => {
  const t = useT(); const [held, setHeld] = useState(null);
  useEffect(() => {
    const read = (e) => { const to = e.type === 'blur' ? null : e.altKey ? 'Alt' : e.shiftKey ? 'Shift' : e.ctrlKey || e.metaKey ? 'Ctrl' : null; setHeld(to); };
    window.addEventListener('keydown', read); window.addEventListener('keyup', read); window.addEventListener('blur', read); return () => { window.removeEventListener('keydown', read); window.removeEventListener('keyup', read); window.removeEventListener('blur', read); };
  }, []);
  const rows = held ? heldRows(tool, held) : []; if (!rows.length) return rest;
  return <span data-held-hint={held} className="truncate min-w-0 text-gray-700 dark:text-gray-200"><b className="font-semibold">{keyText(held)}</b>: {rows.map(r => keyText(t(r))).join(' · ')}</span>;
};
export default HeldHint;
