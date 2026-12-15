import { PascalHydroTitan } from '../gameplay/bosses/PascalHydroTitan';
import { HolyMountainGuardian } from '../gameplay/HolyMountainGuardian';
import type { SimulationEngine } from '../core/SimulationEngine';
import { PhysicalBoss } from '../gameplay/PhysicalBoss';
import type { HostAdapter } from './DungeonStateGraph';
import { AlchemyAnvil } from '../gameplay/AlchemyAnvil';
import { BiomeContraptions } from '../gameplay/BiomeContraptions';
import { BiomePredators } from '../gameplay/BiomePredators';
import { BossCrucible } from '../gameplay/BossCrucible';
import { Contraptions } from '../gameplay/Contraptions';
import { CrucibleAnchor } from '../gameplay/CrucibleAnchor';
import { CrucibleArtillery } from '../gameplay/CrucibleArtillery';
import { DungeonLab } from '../gameplay/DungeonLab';
import { DungeonFixtures } from '../gameplay/DungeonFixtures';
import { BoltPool } from '../gameplay/EnemyBolts';
import { Enemy } from '../gameplay/EnemyBody';
import { Enemies } from '../gameplay/Enemies';
import { EnvironmentalSupplies } from '../gameplay/EnvironmentalSupplies';
import { GroundGearPool } from '../gameplay/GroundGear';
import { IncidentTrail } from '../gameplay/IncidentTrail';
import { OptionalRoom } from '../gameplay/OptionalRoom';
import { PhysicalVault, type VaultState } from '../gameplay/PhysicalVault';
import { Pickups } from '../gameplay/Pickups';
import { Player } from '../gameplay/Player';
import { RoguelikeRun } from '../gameplay/RoguelikeRun';
import { StainComponent } from '../gameplay/Stains';
import { TacticalEnemies } from '../gameplay/TacticalEnemies';
import { PracticeTarget, WizardLab } from '../gameplay/WizardLab';
import { DungeonDiscoveries } from '../progression/DungeonDiscoveries';
import { Camera2D } from '../render/Camera2D';
import { JuiceEffects } from '../ui/JuiceEffects';

const row = (id: string, c: { prototype: object }, omit?: readonly string[]): HostAdapter =>
  ({ id, prototype: c.prototype, omit });

export const dungeonSaveTypes: HostAdapter[] = [
  row('pascal-hydro', PascalHydroTitan, ['core', 'targets']),
  row('sanctum-guardian', HolyMountainGuardian),
  row('anvil', AlchemyAnvil), row('devices', BiomeContraptions), row('predators', BiomePredators),
  row('crucible', BossCrucible, ['core', 'targets']), row('contraptions', Contraptions, ['targets']),
  row('crucible-anchor', CrucibleAnchor), row('crucible-artillery', CrucibleArtillery),
  row('dungeon', DungeonLab, ['effects', 'towerFactory', 'cathedralFactory']),
  row('fixtures', DungeonFixtures), row('bolts', BoltPool), row('enemy', Enemy), row('enemies', Enemies),
  row('supplies', EnvironmentalSupplies), row('gear', GroundGearPool), row('trail', IncidentTrail),
  row('optional-room', OptionalRoom), row('pickups', Pickups), row('player', Player),
  row('run', RoguelikeRun), row('stains', StainComponent), row('tactics', TacticalEnemies),
  row('practice-target', PracticeTarget),
  row('wizard', WizardLab, ['wands', 'held', 'digReadyAt', 'sparkTicks', 'clock']),
  row('discoveries', DungeonDiscoveries), row('camera', Camera2D), row('juice', JuiceEffects),
  {
    ...row('faraday-boss', PhysicalBoss),
    encode: v => (v as PhysicalBoss).save(),
    decode: (x, refs) => {
      const state = x as ReturnType<PhysicalBoss['save']>;
      const b = new PhysicalBoss(refs.sim as SimulationEngine, state.mainline === true);
      b.restore(state);
      return b;
    },
  },
  {
    ...row('vault', PhysicalVault),
    encode: v => (v as PhysicalVault).snapshot(),
    decode: x => {
      const s = x as VaultState;
      const v = new PhysicalVault(s.x, s.y, s.kind);
      v.restore(s);
      return v;
    },
  },
];
