// The reference picture of a project (RefCard.jsx): how it is kept, and where its card stands.

import { setSource, sourceOf } from '../fontlab/engine/source';
import { pixelsOf } from './imageLayer';

export const REF_EVENT = 'gsx:refcard';
/** Open or close the card from a menu or a command. */
export const openRefCard = () => window.dispatchEvent(new Event(REF_EVENT));
const KEY = 'gsx.studio.refcard';
export const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
export const keepPlace = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...v })); } catch { /* private mode */ } };
export const setRefPicture = (p, pic) => setSource(p, { settings: { ...(sourceOf(p).settings || {}), refPicture: pic ? { src: pic.src, w: pic.w, h: pic.h } : undefined } });
const SIDE = 1000;
/** A picture file, small enough to be saved with the project. */
export const shrink = async (file) => {
  const d = await pixelsOf(file, SIDE); const c = Object.assign(document.createElement('canvas'), { width: d.width, height: d.height }); c.getContext('2d').putImageData(d, 0, 0);
  return { src: c.toDataURL('image/jpeg', 0.82), w: d.width, h: d.height };
};
