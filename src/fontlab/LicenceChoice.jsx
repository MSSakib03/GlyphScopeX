import React, { useState } from 'react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { getName } from './engine/tables/name';
import { LICENCES, LICENCE_BY_ID, chooseLicence, licenceOf } from './engine/licence';
import { fieldCls, labelCls, panelCls } from './labUtils';

/** Help in choosing a licence: what each lets people do, and one press that fills in the words, the address and the embedding. */
const LicenceChoice = ({ project, apply }) => {
  const now = licenceOf(project); const [picked, setPicked] = useState(null); const id = picked ?? now; const l = LICENCE_BY_ID[id];
  const copyright = getName(project.names, 0).trim(); const [owner, setOwner] = useState(getName(project.names, 9).trim() || getName(project.names, 8).trim());
  const asks = !!l && id !== now; const words = getName(project.names, 13).trim(); const others = project.opened && !!(words || getName(project.names, 14).trim());
  const use = () => { apply(p => chooseLicence(p, id, { owner }), `Licence: ${l.label}`); setPicked(null); };
  const keys = (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d || e.target.getAttribute('role') !== 'radio') return; e.preventDefault();
    const at = (Math.max(0, LICENCES.findIndex(x => x.id === id)) + d + LICENCES.length) % LICENCES.length; setPicked(LICENCES[at].id); e.currentTarget.querySelectorAll('[role="radio"]')[at].focus();
  };
  return (
    <div data-licence-choice className={cn(panelCls, 'p-4 space-y-3')}>
      <div><h3 className="text-sm font-semibold text-gray-900 dark:text-white">What may people do with the font?</h3>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{now === 'own' ? 'The font has a licence in words of its own, below.' : now ? `Now: ${LICENCE_BY_ID[now].label}.` : 'No licence yet. Without one, people have to ask you before they use the font.'}</p></div>
      <div role="radiogroup" aria-label="Licence" onKeyDown={keys} className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
        {LICENCES.map((x, i) => (
          <button key={x.id} type="button" role="radio" aria-checked={id === x.id} tabIndex={id === x.id || (!l && !i) ? 0 : -1} onClick={() => setPicked(x.id)}
            className={cn('min-h-11 rounded-lg border px-3 py-2 text-left', id === x.id ? 'border-brand-400 bg-brand-50 dark:border-brand-700 dark:bg-brand-950/60' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800')}>
            <span className="block text-sm font-medium text-gray-900 dark:text-white">{x.label}</span><span className="block text-[11px] text-gray-600 dark:text-gray-400">{x.short}</span>
          </button>
        ))}
      </div>
      {l && <p className="text-xs text-gray-700 dark:text-gray-300">{l.about}{l.url && <> <a href={l.url} target="_blank" rel="noreferrer" className="font-medium text-brand-700 dark:text-brand-300 underline">Read it</a></>}</p>}
      {asks && (
        <div className="space-y-2">
          {others && <p data-others className="text-xs text-amber-700 dark:text-amber-400">This font came from a file that has a licence already. Only its owner may give it another one{words ? `: “${words.length > 160 ? `${words.slice(0, 160).trimEnd()}…` : words}”` : '.'}</p>}
          {!copyright && <label className="block"><span className={labelCls}>Whose font is it? (for the copyright line)</span><input value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={200} className={cn(fieldCls, 'mt-0.5')} placeholder="Your name, or your company’s" /></label>}
          <div className="flex flex-wrap gap-2"><Button size="sm" onClick={use} disabled={!copyright && !owner.trim()}>Use this licence</Button><Button size="sm" variant="secondary" onClick={() => setPicked(null)}>Cancel</Button></div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Fills in the licence, its address and the embedding{copyright ? '' : ', and the copyright line'}. {l.file ? 'The full text goes in every ZIP you export.' : 'These words go in every ZIP you export.'}</p>
        </div>
      )}
    </div>
  );
};

export default LicenceChoice;
