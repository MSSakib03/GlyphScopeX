// The worker of shapeWorker.js: it loads the shape tools once and does the jobs of shapeJobs.js, so that
// the page does not stand still when a stroke is let go.
import { serveShapes } from './shapeJobs';

serveShapes(self);
