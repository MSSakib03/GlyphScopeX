// Arithmetic typed into number fields, as in FontLab: "300*1.2", "(n)+10" is not a number,
// "50%" of the current value, "+=20" or "-=20" added to or taken from it.

/** Evaluate + - * / ( ) and numbers. Returns NaN when the text is not plain arithmetic. */
export const evalMath = (text) => {
  const s = String(text).replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
  if (!s || /[^0-9.+\-*/()]/.test(s)) return NaN;
  let i = 0;
  const num = () => {
    const m = /^(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/.exec(s.slice(i));
    if (!m) return NaN;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const factor = () => {
    if (s[i] === '-') { i++; return -factor(); }
    if (s[i] === '+') { i++; return factor(); }
    if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') return NaN; i++; return v; }
    return num();
  };
  const term = () => { let v = factor(); while (s[i] === '*' || s[i] === '/') { const op = s[i++]; const w = factor(); v = op === '*' ? v * w : v / w; } return v; };
  const expr = () => { let v = term(); while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const w = term(); v = op === '+' ? v + w : v - w; } return v; };
  const v = expr();
  return i === s.length && Number.isFinite(v) ? v : NaN;
};

/**
 * The value a person meant: plain arithmetic ("-20" is minus twenty), a change of the current value when the
 * text starts with an operator and "=" ("+=20", "*=2"), or a percentage of the current value ("120%").
 */
export const readNumber = (text, current = 0) => {
  const t = String(text).trim();
  const pct = /^([\d.]+)\s*%$/.exec(t);
  if (pct) return current * parseFloat(pct[1]) / 100;
  const rel = /^([-+*/])=\s*(.+)$/.exec(t);
  if (rel) { const n = evalMath(rel[2]); if (!Number.isFinite(n)) return NaN; return rel[1] === '+' ? current + n : rel[1] === '-' ? current - n : rel[1] === '*' ? current * n : current / n; }
  return evalMath(t);
};

/** The keyboard for a number: the one of digits, but on an iPhone, whose digits come without a minus sign, the whole one where a value can be below 0. */
export const keyboardFor = (min, agent = typeof navigator === 'undefined' ? '' : navigator.userAgent) => (min < 0 && /iPhone|iPod/.test(agent || '') ? 'text' : 'decimal');
