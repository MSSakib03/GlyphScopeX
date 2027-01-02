// Runs a script on a copy of the project, away from the page (see ScriptDialog.jsx).
import { runScript } from '../fontlab/engine/scriptApi';
import { loadPathOps, takePathKit } from '../fontlab/engine/pathops';

self.onmessage = async (e) => {
  const { project, code, selection, tools } = e.data;
  try {
    if (tools) { takePathKit(tools); await loadPathOps(); } // (for the designs that are on)
    const r = runScript(project, code, { selection });
    // the raw tables can't change in a script; they and the glyphs it left alone stay out of the reply
    self.postMessage({ ...r, project: r.changed ? { ...r.project, raw: null, glyphs: r.project.glyphs.map((g, i) => (g === project.glyphs[i] ? null : g)) } : null });
  } catch (err) {
    self.postMessage({ project: null, output: [], error: err?.message || String(err), changed: false });
  }
};
