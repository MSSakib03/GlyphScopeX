const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Key handler of a panel that lies over the page: Tab and Shift+Tab go round inside it. */
export const keepTab = (e) => {
  if (e.key !== 'Tab') return;
  const panel = e.currentTarget;
  const items = [...panel.querySelectorAll(FOCUSABLE)].filter(el => el.tabIndex >= 0 && el.offsetParent !== null);
  if (items.length === 0) { e.preventDefault(); return; }
  const first = items[0]; const last = items[items.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
};
