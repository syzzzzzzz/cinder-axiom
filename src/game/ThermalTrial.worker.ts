import { runThermalTrial, type Modules } from '../perf/ThermalTrial';

export type TrialResult = ReturnType<typeof runThermalTrial>;

self.onmessage = ({ data }: MessageEvent<Modules>) => {
  try {
    self.postMessage(runThermalTrial(data));
  } catch {
    self.postMessage({ mode: 'ts', rows: [] });
  }
};
