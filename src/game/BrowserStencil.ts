import type { StencilJob } from "./PressureStencil.worker";
import StencilWorker from './PressureStencil.worker?worker';
import { PressureStencil, type StencilPort } from '../physics/PressureStencil';

// Only browser bootstrap imports this adapter; headless/test worlds need no Worker globals.
PressureStencil.workerFactory = () => {
  if (typeof Worker === 'undefined') return null;
  const worker = new StencilWorker();
  const port: StencilPort = {
    onmessage: null, onerror: null, onmessageerror: null,
    postMessage: (job: StencilJob) => worker.postMessage(job, [job.mask.buffer, job.out.buffer]),
    terminate: () => worker.terminate(),
  };
  worker.onmessage = event => port.onmessage?.(event);
  worker.onerror = event => port.onerror?.(event);
  worker.onmessageerror = () => port.onmessageerror?.();
  return port;
};
