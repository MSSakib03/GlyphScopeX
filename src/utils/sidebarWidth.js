// Width of the open sidebar on wider screens, in CSS pixels
export const SIDEBAR_WIDTH_DEFAULT = 296;
export const SIDEBAR_WIDTH_MIN = 248;
export const SIDEBAR_WIDTH_MAX = 480;
export const SIDEBAR_WIDTH_STEP = 16;

// Keep a width inside the allowed range; anything that is not a number falls back to the default
export const clampSidebarWidth = (w) => {
  const n = Number(w);
  if (!Number.isFinite(n)) return SIDEBAR_WIDTH_DEFAULT;
  return Math.round(Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, n)));
};
