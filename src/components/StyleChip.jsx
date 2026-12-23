import { Sparkles } from 'lucide-react';

/** The style a variable font is set to, beside its name on the pages that show it. Nothing at the default style. */
const StyleChip = ({ label }) => (label ? (
  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 text-xs font-medium"><Sparkles size={11} /> {label}</span>
) : null);

export default StyleChip;
