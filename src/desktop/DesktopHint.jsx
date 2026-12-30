// In a browser, where the Windows app can do something a browser can't: what it does, and where to get it.
import React from 'react';
import { Monitor } from 'lucide-react';
import { cn } from '../utils/utils';
import { onWindows } from './desktop';
import { DESKTOP_SINCE, RELEASES, showsHint } from './release';

/** `text`: what the app does, a whole sentence. */
const DesktopHint = ({ text, className }) => {
  if (!showsHint()) return null;
  return (
    <p data-desktop-hint className={cn('flex gap-2 text-xs text-gray-600 dark:text-gray-400', className)}>
      <Monitor size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span>{text} A browser can’t do this: it is in GlyphScopeX for Windows, version {DESKTOP_SINCE} or later. {!onWindows() && 'It is for computers with Windows. '}<a href={RELEASES} target="_blank" rel="noopener" className="font-medium text-brand-700 dark:text-brand-300 underline">{onWindows() ? 'Get the app' : 'See the app'}</a></span>
    </p>
  );
};

export default DesktopHint;
