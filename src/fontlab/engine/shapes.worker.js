// The worker of shapeWorker.js: it loads the shape tools once and does the jobs of shapeJobs.js, so that
// the page does not stand still when a stroke is let go.
// The page hands the shape tools over first ({ tools: [source, wasm] | null }: pathops.js), so the build holds them once;
// jobs that come before that wait.
import { serveShapes } from './shapeJobs';
import { takePathKit } from './pathops';

const early = [];
self.onmessage = ({ data }) => {
  if (!data || !('tools' in data)) { early.push(data); return; }
  takePathKit(data.tools); serveShapes(self); // (it listens from here on)
  early.splice(0).forEach((d) => { self.onmessage({ data: d }); });
};
