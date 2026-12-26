// Tracing away from the page, which would stand still meanwhile (see traceClient.js).
import { runJob, transferOf } from './engine/traceJobs';

self.onmessage = ({ data: { id, job, args } }) => {
  try {
    const result = runJob(job, args, progress => self.postMessage({ id, progress }));
    self.postMessage({ id, result }, transferOf(result));
  } catch (err) { self.postMessage({ id, error: err?.message || String(err) }); }
};
self.postMessage({ ready: true });
