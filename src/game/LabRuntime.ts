import type { GameSession } from './GameSession';
import type { SceneView } from './SceneView';
import type { SandboxMode } from './SandboxMode';
import { seedLabPhysics, setLabPhysics } from '../core/LabPhysics';
import { CounterfactualLab } from '../ui/CounterfactualLab';
import { dressLabOptics } from '../ui/LabOptics';

export function createLabRuntime(session: GameSession, view: SceneView, sandbox: SandboxMode) {
  let saved: ReturnType<SceneView['lightingState']> | null = null;
  let savedBounce = true;
  let preparedId = 0;
  let unsplit: ReturnType<SceneView['lightingState']>['requested'] = 'auto';
  return new CounterfactualLab({
    load(id, seed) {
      if (!saved) {
        saved = view.lightingState();
        savedBounce = view.getMultiBounceGI();
        unsplit = saved.requested === 'split' ? 'auto' : saved.requested;
      }
      sandbox.loadPreset(id, {
        retainProbes: id === preparedId,
        prepare() {
          seedLabPhysics(session.sim, seed);
          if (id === 17) dressLabOptics(session.sim.world);
        },
      });
      preparedId = id;
    },
    apply(flags) {
      setLabPhysics(session.sim, flags);
      if (view.getMultiBounceGI() !== flags.multiBounceGI) view.setMultiBounceGI(flags.multiBounceGI);
      if (view.lightingState().jfaAcceleration !== flags.jfaAcceleration)
        view.setJfaAcceleration(flags.jfaAcceleration);
    },
    readFactors() {
      return {
        thermal: session.sim.thermal.diffusionActive,
        blastWind: session.sim.explosions.transferWind,
        atmosphere: session.sim.atmosphere.enabled,
        multiBounceGI: view.getMultiBounceGI(),
        jfaAcceleration: view.lightingState().jfaAcceleration,
      };
    },
    split(active, fraction) {
      const state = view.lightingState();
      if (active && state.requested !== 'split') {
        unsplit = state.requested;
        view.setLightingBackend('split');
      } else if (!active && state.requested === 'split') view.setLightingBackend(unsplit);
      if (view.lightingState().split !== fraction) view.setLightingSplit(fraction);
    },
    pulseWind() {
      session.sim.explodeFromSpell(60, 210, 9, 2);
      view.invalidateDisplay();
    },
    readSplit() {
      const state = view.lightingState();
      return { active: state.requested === 'split' && state.supported, fraction: state.split };
    },
    capabilities() {
      const state = view.lightingState();
      return { rc: state.supported, jfa: state.jfaSupported };
    },
    restore() {
      if (!saved) return;
      setLabPhysics(session.sim, { thermal: true, blastWind: true, atmosphere: true });
      view.setLightingBackend(saved.requested);
      view.setLightingSplit(saved.split);
      view.setJfaAcceleration(saved.jfaAcceleration);
      view.setMultiBounceGI(savedBounce);
      saved = null;
      preparedId = 0;
    },
  });
}
export type LabRuntime = ReturnType<typeof createLabRuntime>;
