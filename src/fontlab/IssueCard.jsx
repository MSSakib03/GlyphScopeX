// One problem of the font: what it is, what it means, the letters it is about, and what to do.

import React from 'react';
import { AlertOctagon, AlertTriangle, Eye, Info, Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { TONE, lettersOf, panelCls } from './labUtils';

const ICON = { error: AlertOctagon, warning: AlertTriangle, info: Info };

/** `use(issue, fix)` does one of its fixes; `family`: the font as it is now, to show its letters in. */
const IssueCard = ({ issue, project, family, use, onShowGlyphs }) => {
  const Icon = ICON[issue.severity];
  return (
    <li data-issue={issue.id} className={cn(panelCls, 'p-4 space-y-2')}>
      <div className="flex items-start gap-2.5">
        <Icon size={18} className={cn('shrink-0 mt-0.5', TONE[issue.severity])} />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white break-words">{issue.title}</h3>
          <p className="text-xs text-gray-600 dark:text-gray-400 [overflow-wrap:anywhere]">{issue.detail}</p>
          {typeof issue.seen === 'number' && issue.severity !== 'info' && <p className="text-xs font-medium text-gray-800 dark:text-gray-200">{issue.seen ? `A reader meets it in about ${issue.seen} of 100 words.` : 'Rare: in hardly any word of a usual text.'}</p>}
          {issue.glyphs?.length > 0 && (
            // characters without a shape can't be shown in the font itself
            <p className="text-sm text-gray-800 dark:text-gray-200 break-words" style={{ fontFamily: family && issue.id !== 'empty' ? `"${family}"` : undefined }}>
              {lettersOf(project, issue.glyphs)}
            </p>
          )}
        </div>
      </div>
      {(issue.fixes?.length || issue.glyphs?.length) ? (
        <div className="flex flex-wrap gap-1.5 pl-7">
          {issue.fixes?.map(fix => <Button key={fix.label} size="sm" className="max-w-full !whitespace-normal text-left" /* (in the narrow panel a long name goes on in a second line) */ variant={issue.severity === 'info' ? 'outline' : 'primary'} onClick={() => use(issue, fix)}><Wand2 size={13} /> {fix.label}</Button>)}
          {issue.glyphs?.length > 0 && <Button variant="outline" size="sm" onClick={() => onShowGlyphs(issue.glyphs, issue.title)}><Eye size={13} /> Show {issue.glyphs.length === 1 ? 'the glyph' : `the ${issue.glyphs.length} glyphs`}</Button>}
        </div>
      ) : null}
    </li>
  );
};
export default IssueCard;
