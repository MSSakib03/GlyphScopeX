// The ways a downloaded font can be hinted, and which of them a font can have.

import { hasHinting } from '../fontlab/engine/autohint';
import { isVariable } from '../fontlab/engine/project';

export const HINTING = {
  keep: { label: 'Keep the font’s own', help: 'The instructions the font came with stay as they are.' },
  auto: { label: 'Automatic: snap to pixels', help: 'Lines up the headline, baseline and level strokes with the screen’s pixels. Small text on ordinary Windows screens gets sharper, and can look a little lighter.' },
  smooth: { label: 'Smooth: no snapping', help: 'Tells Windows to smooth the letters at every size and keeps their true shapes. Good for print and for sharp screens.' },
  none: { label: 'None: smallest file', help: 'No hinting at all. Macs, phones and most design apps ignore hinting anyway.' },
};

/** What to choose when the person hasn't. */
export const defaultHinting = (project) => (hasHinting(project) ? 'keep' : isVariable(project) ? 'none' : 'smooth');

export const hintingChoices = (project) => [...(hasHinting(project) ? ['keep'] : []), ...(isVariable(project) ? [] : ['auto', 'smooth']), 'none'];
