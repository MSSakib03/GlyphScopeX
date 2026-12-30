// A letter that stands in many conjuncts: a change of it is on the page at once, and the conjuncts, their styles and their
// marks are made anew after it, a few milliseconds at a time (engine/follow.js `followSoon`). They belong to the same step.
// Whatever looks at the project or changes it asks for the rest first (`finish`), so no tool, no saved file and no undo step
// ever has a conjunct that is behind its letters: only the picture on the page is, for part of a second.

import { followSoon } from '../fontlab/engine/follow';
import { keepLocked } from '../fontlab/engine/lockedLayers';
import { answerTo, asks, breath, inOneGo } from '../fontlab/engine/pieces';
import { shapes } from '../fontlab/engine/shapeWorker';
import { gestureOn } from '../fontlab/gesture';
import { followSelections } from './savedPoints';

const PIECE = 10; const now = () => performance.now();
/** Between two pieces: the page draws; while the hand is at work it gets most of the time. */
const pause = async () => { await breath(); if (gestureOn()) await new Promise(go => { setTimeout(go, 16); }); };
/** Work that is done, to be asked for like the other. */
const ready = (project) => ({ next: () => ({ done: true, value: project }) });

/**
 * `next`, a change of `prev`, with what follows it: { project, rest, kept }, the rest still to do or null.
 * A letter whose locked layer the change would alter stays as it was (`kept`), by the change itself or as one that follows; `over`: a locked layer goes too.
 */
export const soon = (prev, next, { over = false } = {}) => {
  const first = over ? { project: next, kept: [] } : keepLocked(prev, next); if (first.project === prev) return { project: prev, rest: null, kept: first.kept };
  const { project, rest, held } = followSoon(prev, first.project); const then = over ? { project, kept: [] } : keepLocked(prev, project, { followed: true });
  return { project: followSelections(prev, then.project), rest: rest && { gen: rest, held, prev, over }, kept: [...first.kept, ...then.kept.filter(k => !first.kept.some(x => x.gid === k.gid))] };
};

/**
 * Does the rest of the last change.
 * @param docRef  the document as it is now
 * @param put  (document) => void
 * @param failed  (error) => void: it did not work, and the step was taken back
 * @param told  (kept) => void: letters that follow but have a locked layer, and so stayed as they were
 */
export const makeRest = ({ docRef, put, failed, told }) => {
  let job = null; // { gen, prev, project: as it was put on the page, before: the document before the step }
  const done = (j, made) => { const { project, kept } = j.over ? { project: made, kept: [] } : keepLocked(j.prev, made, { followed: true }); const d = docRef.current; if (d?.project !== j.project) return; put({ ...d, project: followSelections(j.prev, project) }); if (kept.length) told?.(kept); };
  const wrong = (j, error) => { const d = docRef.current; if (d?.project === j.project) put({ ...d, project: j.before.project, past: j.before.past, future: j.before.future }); failed(error); };
  const run = async (j) => {
    await pause(); let over = false; let given;
    while (job === j) {
      const end = now() + PIECE; let r;
      try { do { r = j.gen.next(given); given = undefined; } while (!r.done && now() < end && !asks(r.value)); } catch (error) { job = null; wrong(j, error); return; }
      if (r.done) { if (!gestureOn()) { job = null; done(j, r.value); return; } over = true; } // (the letter under the pen is not put on the page anew in the middle of a stroke)
      if (over) j.gen = ready(r.value); else if (asks(r.value)) given = await answerTo(r.value, shapes.run); // (a job for the worker)
      await pause();
    }
  };
  return {
    /** `before`: the document before the step that `rest` (of `soon`) belongs to; the step is on the page by now. */
    begin: (rest, before) => { job = { ...rest, before, project: docRef.current.project }; run(job); },
    /** All that is left, now. */
    finish: () => { const j = job; if (!j) return; job = null; let project; try { project = inOneGo(j.gen); } catch (error) { wrong(j, error); return; } done(j, project); },
    /** Another document is open. */
    drop: () => { job = null; },
    /** Whether glyph `gid` is still behind its letters. */
    waits: (gid) => !!job && (gid === undefined || job.held.includes(gid)),
  };
};
