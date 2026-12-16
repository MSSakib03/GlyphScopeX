// Width of the open sidebar on wider screens, in CSS pixels
export const SIDEBAR_WIDTH_DEFAULT = 264;
export const SIDEBAR_WIDTH_MIN = 232;
export const SIDEBAR_WIDTH_MAX = 480;
export const SIDEBAR_WIDTH_STEP = 16;

// Keep a width inside the allowed range; anything that is not a number falls back to the default
export const clampSidebarWidth = (w) => {
  const n = Number(w);
  if (!Number.isFinite(n)) return SIDEBAR_WIDTH_DEFAULT;
  return Math.round(Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, n)));
};

// Widths that were the default in earlier versions. A saved one of these was never chosen by hand
// (the app saved the default too), so it moves to the current default.
const OLD_DEFAULTS = [320, 296];

// Width to start with, from the saved preference
export const initialSidebarWidth = (saved) =>
  (saved === undefined || saved === null || OLD_DEFAULTS.includes(Number(saved)) ? SIDEBAR_WIDTH_DEFAULT : clampSidebarWidth(saved));
