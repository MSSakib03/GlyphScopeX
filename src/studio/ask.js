// A question in a window of the app's own, asked from anywhere: `if (await ask({ … })) …`.

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import AskWindow from './AskWindow';

let open = null; // one question at a time: another one waits for its answer
/** @param {{ title: string, text?: string, yes?: string, no?: string, danger?: boolean }} o  @returns {Promise<boolean>} */
export const ask = async (o) => {
  while (open) await open;
  const mine = new Promise((done) => {
    const host = document.body.appendChild(document.createElement('div')); const root = createRoot(host);
    root.render(createElement(AskWindow, { ...o, onAnswer: (v) => { root.unmount(); host.remove(); open = null; done(!!v); } }));
  });
  open = mine; return mine;
};
