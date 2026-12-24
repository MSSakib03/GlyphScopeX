// The open fonts as projects, for the pages that build a font from others.

import { useEffect, useMemo, useState } from 'react';

const revs = new WeakMap(); let last = 0;
/** A number for a font's bytes: another one once a newer version has taken the font's place. */
export const revOf = (buffer) => { if (!revs.has(buffer)) revs.set(buffer, ++last); return revs.get(buffer); };

/**
 * @param {object[]} fontList  the open fonts
 * @param {string[]} ids       the ones wanted
 * @param {(id: string) => Promise<object|null>} openSource
 * @returns {Record<string, object|false|undefined>} id → its project; false when it can't be read, undefined while it is being read
 */
export const useOpenProjects = (fontList, ids, openSource) => {
  const [read, setRead] = useState({}); // id → { buffer, project }
  const wanted = ids.filter(Boolean).join('|');
  useEffect(() => {
    let live = true;
    wanted.split('|').forEach((id) => {
      const buffer = fontList.find(f => String(f.id) === id)?.buffer;
      if (buffer && read[id]?.buffer !== buffer) openSource(id).then((p) => { if (live) setRead(r => ({ ...r, [id]: { buffer, project: p || false } })); });
    });
    return () => { live = false; };
  }, [wanted, fontList, read, openSource]);
  return useMemo(() => Object.fromEntries(wanted.split('|').filter(Boolean).map((id) => {
    const buffer = fontList.find(f => String(f.id) === id)?.buffer;
    return [id, buffer && read[id]?.buffer === buffer ? read[id].project : undefined];
  })), [wanted, fontList, read]);
};
