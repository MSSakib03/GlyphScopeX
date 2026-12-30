// The ways a downloaded font can be hinted, and which of them a font can have.

import { hasHinting } from '../fontlab/engine/autohint';
import { isVariable } from '../fontlab/engine/project';

export const HINTING = {
  keep: { label: 'Keep the font’s own', help: 'The instructions the font came with stay as they are.' },
  auto: { label: 'Automatic: snap to pixels', help: 'Lines up the headline, baseline and level strokes with the screen’s pixels. Small text on ordinary Windows screens gets sharper, and can look a little lighter.' },
  smooth: { label: 'Smooth: no snapping', help: 'Tells Windows to smooth the letters at every size and keeps their true shapes. Good for print and for sharp screens.' },
  none: { label: 'None: smallest file', help: 'No hinting at all. Macs, phones and most design apps ignore hinting anyway.' },
};

/** The two ways of a PostScript font (.otf): its hints are of another kind, and nobody has any to keep. */
export const HINTING_OTF = {
  auto: { label: 'Automatic: PostScript hints', help: 'Tells where the headline, the baseline and the level strokes are, so that small text on Windows and Linux screens gets sharper. The drawing stays as it is; Macs and phones take no notice.' },
  none: { label: 'None: smallest file', help: 'Apps smooth the letters by themselves.' },
};

/**
 * What to choose when the person hasn't. `joined`: the masters go out as one variable font, which has no instructions of its own.
 * A variable font is never snapped: that needs heights and strokes that hold in every style, and hints written from one of them
 * do not have those (ARCHITECTURE.md, Hinting). Smoothing knows no heights.
 */
export const defaultHinting = (project, { joined = false } = {}) => (hasHinting(project) && !joined ? 'keep' : 'smooth');

export const hintingChoices = (project, { joined = false } = {}) => [...(hasHinting(project) && !joined ? ['keep'] : []), ...(joined || isVariable(project) ? [] : ['auto']), 'smooth', 'none'];
