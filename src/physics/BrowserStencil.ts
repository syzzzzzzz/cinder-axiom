import StencilWorker from './PressureStencil.worker?worker';
import { PressureStencil } from './PressureStencil';

// Only browser bootstrap imports this adapter; headless/test worlds need no Worker globals.
PressureStencil.workerFactory = () => typeof Worker === 'undefined' ? null : new StencilWorker();
