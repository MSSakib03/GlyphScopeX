// Runs a script on a copy of the project, away from the page (see ScriptDialog.jsx).
import { runScript } from '../fontlab/engine/scriptApi';

self.onmessage = (e) => {
  const { project, code, selection } = e.data;
  try {
    const r = runScript(project, code, { selection });
    // the raw tables can't change in a script; leave them out of the reply
    self.postMessage({ ...r, project: r.changed ? { ...r.project, raw: null } : null });
  } catch (err) {
    self.postMessage({ project: null, output: [], error: err?.message || String(err), changed: false });
  }
};
