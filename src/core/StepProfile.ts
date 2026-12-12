// Opt-in CPU probes are external to simulation state and never included in checkpoints.
export class StepProfile {
  fluxStart = 0;
  fluxEnd = 0;
  pressureMs = 0;
  phaseEnd = 0;
  edgeMs = 0;
  chemistryStart = 0;
  chemistryEnd = 0;
  particleStart = 0;
  particleEnd = 0;
  caEnd = 0;
  caCells = 0;
}
export const stepProfiles = new WeakMap<object, StepProfile>();
