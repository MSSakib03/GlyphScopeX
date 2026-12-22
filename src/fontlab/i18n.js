// The Studio speaks English. useT() gives t(string, vars), which only fills the {name} parts, so
// texts with a number or a name in them are written in one place.

export const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s);
export const useT = () => fill;
