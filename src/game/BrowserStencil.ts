import StencilWorker from '../physics/PressureStencil.worker?worker';
import { PressureStencil } from '../physics/PressureStencil';

// Only browser bootstrap imports this adapter; headless/test worlds need no Worker globals.
PressureStencil.workerFactory = () => typeof Worker === 'undefined' ? null : new StencilWorker();
