// vite-node fonts/kolmi/big.mjs "text" …: lines of text, large, in the finished font (KOLMI_EXT=otf for the other file)
import { pathToFileURL } from 'url';
import { shoot } from './sheet.mjs';
const lines = process.argv.slice(2); const size = +(process.env.SIZE || 84);
shoot('big', `<style>@font-face{font-family:K;src:url(${pathToFileURL(`fonts/kolmi/dist/Kolmi-Regular.${process.env.KOLMI_EXT || 'ttf'}`).href})}body{margin:20px;font:${size}px/1.55 K}</style>${lines.map(l => `<div style="white-space:nowrap">${l}</div>`).join('')}`, 1500, Math.ceil(lines.length * size * 1.55 + 60));
