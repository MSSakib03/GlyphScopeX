// Proof sheets: glyph outlines (or shaped text) on a grid, as a PNG through headless Edge.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import { contoursToPath } from '../../src/fontlab/engine/outline.js';

export const OUT = process.env.KOLMI_OUT || path.join(os.tmpdir(), 'kolmi');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

export const shoot = (name, body, w, h) => {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, `${name}.html`); fs.writeFileSync(f, `<meta charset=utf8><style>body{margin:0;background:#fff}</style>${body}`);
  execFileSync(EDGE, ['--headless=new', '--disable-gpu', '--allow-file-access-from-files', `--user-data-dir=${path.join(OUT, `edge-${name}`)}`, `--window-size=${w},${h}`, '--virtual-time-budget=3000', `--screenshot=${path.join(OUT, `${name}.png`)}`, pathToFileURL(f).href], { stdio: 'ignore' });
};

/** items: [{ label, contours, advance }] */
export const grid = (name, items, { cols = 9, s = 0.2, w = 860, top = 880, bottom = -330, lines = true } = {}) => {
  const W = w * s; const H = (top - bottom) * s;
  let svg = '';
  items.forEach((it, i) => {
    const x = (i % cols) * W; const y = Math.floor(i / cols) * H;
    let g = '';
    if (lines) {
      for (let k = 0; k <= 700; k += 100) g += `<path d="M${k} ${bottom}V${top}" stroke="${k % 500 ? '#dde8f0' : '#9bc'}" stroke-width="${1 / s}"/>`;
      for (let k = -200; k <= 700; k += 100) g += `<path d="M0 ${k}H760" stroke="${k === 0 ? '#e88' : k % 500 ? '#dde8f0' : '#9bc'}" stroke-width="${1 / s}"/>`;
      if (it.advance) g += `<path d="M${it.advance} ${bottom}V${top}" stroke="#7b7" stroke-width="${1 / s}"/>`;
    }
    svg += `<g transform="translate(${x + 40 * s} ${y + top * s}) scale(${s} ${-s})">${g}<path d="${contoursToPath(it.contours, 0)}" fill="#111b"/></g><text x="${x + 2}" y="${y + 11}" font-size="11" fill="#c00">${it.label}</text>`;
  });
  const ww = Math.ceil(cols * W); const hh = Math.ceil(Math.ceil(items.length / cols) * H);
  shoot(name, `<svg width="${ww}" height="${hh}">${svg}</svg>`, ww, hh);
};
