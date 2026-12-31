import { enrichRouteEncounters } from './RouteEncounterCadence';
import { reinforceEscape } from './DungeonFoundations';
import type { EscapeTrail } from './SectorEscape';
import type { RegionalJourney } from './RegionalJourneys';
import { dressJourney,connectUnusedGallery,connectOrphanGallery,connectFarReturn } from './JourneyTerrain';
import { GridWorld } from '../core/GridWorld';
import { markEventRoute } from './events/EventRooms';
import { type LandmarkId } from './Landmarks';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { BiomeId } from './Biomes';
import { createMacroLayout } from './MacroLayout';
import { stampMacroTower } from './MacroStamp';
import { completeFloor, grammarSteps, attachGrammarRewards } from './GrammarTower';
import { placeDungeonVault, reachableVaultEntrance } from './DungeonVaultPlacement';
import { placeDeepWorkshop, placeRouteElite, placeRegionalPatrols } from './EncounterPlacement';
import { stockFirstDepth } from './FirstDepthPacing';
import { validateDungeonMap } from './MapValidator';
import type { JourneyBranch } from './RouteBranches';
import { layTrail } from './TrailLights';
import { reachableRoom } from './GrammarBlueprints';
import { paintDungeonMasonry } from './DungeonMasonry';
import { installMainlinePressure } from './MainlinePressure';
import { chooseLandmarkPlaque } from '../lore/LandmarkPlaque';

/** Real game map factory. No player is placed in a draft that did not pass the physical validator. */
export function generateMacroTower(...args: Parameters<typeof macroSteps>) {
  return completeFloor(macroSteps(...args));
}

export function* macroSteps(sim: SimulationEngine, seed: string, depth: number, biome: BiomeId,
  mutators: readonly string[] = [], withArt = true, landmarkId?: LandmarkId) {
  let failed = '';
  for (let i = 0; i < 12; i++) {
    const key = seed + '|' + depth + (i ? '|retry:' + i : '');
    // Explicit legacy fixture ids reproduce archived comparisons. Ordinary play always uses biome grammar.
    const draft = landmarkId ? stampMacroTower(sim,
      createMacroLayout(key, biome, landmarkId === 'DISTILLATION_TOWER' ? 2 : 1),
      depth, biome, mutators, withArt, landmarkId) :
      yield* grammarSteps(sim,key,depth,biome,mutators,withArt);
    yield 'validation' as const;
    let poses:readonly {x:number;y:number}[]=[];
    let walk: typeof poses = [];
    let alternatives:()=>JourneyBranch[]=()=>[];
    let regions:(loops:readonly JourneyBranch[])=>RegionalJourney[]=()=>[];
    let orphans:()=>{x:number;y:number}[]=()=>[];
    let escape:(areas:readonly RegionalJourney[])=>EscapeTrail|undefined=()=>undefined;
    const record=(p:typeof poses,route:typeof poses,branches:()=>JourneyBranch[],
      areas:(loops:readonly JourneyBranch[])=>RegionalJourney[],unvisited:()=>{x:number;y:number}[],
      exit:(areas:readonly RegionalJourney[])=>EscapeTrail|undefined)=>{
      poses=p;walk=route;alternatives=branches;regions=areas;orphans=unvisited;escape=exit;
    };
    let validation = validateDungeonMap(sim.world,draft,record);
    if(validation.valid&&!landmarkId&&draft.grammar&&depth<=3&&!walk.length){
      failed='landmark core has no continuous expedition route';continue;
    }
    if (validation.valid && !landmarkId && draft.grammar && depth <= 4) {
      // Try the new service drifts in an independent raster. A bad connector cannot contaminate the
      // accepted original seed or erase a working physical room.
      const world=sim.world,shadow=new GridWorld(world.width,world.height);
      shadow.mat.set(world.mat);shadow.flags.set(world.flags);shadow.lockOuterShell(32,48);
      shadow.depthGradient=world.depthGradient;
      const details=dressJourney(shadow,draft,poses,walk);
      if(details.length){
        yield 'validation' as const;
        let branchAccessible=!draft.blueprintPlacement;
        const checked=validateDungeonMap(shadow,draft,p=>{
          if(draft.blueprintPlacement)branchAccessible=reachableRoom(draft.blueprintPlacement,p);
        });
        if(checked.valid&&branchAccessible){
          for(let k=0;k<world.size;k++)if(world.mat[k]!==shadow.mat[k])
            world.set(k%world.width,Math.floor(k/world.width),shadow.mat[k]);
          draft.journeyTerrain=details;
          if(withArt)paintDungeonMasonry(world,biome);
          validation=validateDungeonMap(world,draft,record);
        }else draft.journeyRejected=branchAccessible?
          Object.entries(checked).filter(([,v])=>v===false).map(([k])=>k):['authored branch access'];
      }
    }
    for(let link=0;link<2&&validation.valid&&!landmarkId&&draft.grammar&&depth<=3;link++){
      const world=sim.world,shadow=new GridWorld(world.width,world.height);
      shadow.mat.set(world.mat);shadow.flags.set(world.flags);shadow.lockOuterShell(32,48);
      shadow.depthGradient=world.depthGradient;
      const orphan=connectOrphanGallery(shadow,draft,poses,orphans(),walk);
      if(!orphan)break;
      if(orphan){
        yield 'validation' as const;
        let access=!draft.blueprintPlacement,joined=false;
        const before=regions(alternatives());
        const check=validateDungeonMap(shadow,draft,(p,path,branches,regional)=>{
          if(draft.blueprintPlacement)access=reachableRoom(draft.blueprintPlacement,p);
          const previously=new Set(orphans().map(q=>q.x+':'+q.y));
          const added=p.filter(q=>previously.has(q.x+':'+q.y));
          // Dressing can shift the destination foot by a few pixels. Certify the newly reachable
          // neighborhood, not an obsolete exact coordinate, and never accept a useless corridor.
          const after=regional(branches());
          const preserves=(q:RegionalJourney)=>p.some(v=>Math.hypot(v.x-q.cache.x,v.y-q.cache.y)<35)&&
            q.returnPath.filter(v=>p.some(a=>Math.abs(a.x-v.x)<=16&&Math.abs(a.y-v.y)<=12)).length>=
              q.returnPath.length*.8;
          joined=added.length>=6&&added.some(q=>Math.abs(q.x-orphan.to.x)<=100&&
            Math.abs(q.y-orphan.to.y)<=100)&&before.every(q=>preserves(q)||
              [...path,...after.flatMap(r=>r.path)].some(v=>Math.hypot(v.x-q.cache.x,v.y-q.cache.y)<85));
        });
        if(check.valid&&access&&joined){
          for(let k=0;k<world.size;k++)if(world.mat[k]!==shadow.mat[k])
            world.set(k%world.width,Math.floor(k/world.width),shadow.mat[k]);
          (draft.journeyTerrain??=[]).push(orphan);
          if(withArt)paintDungeonMasonry(world,biome);
          validation=validateDungeonMap(world,draft,record);
        }else break;
      }
    }
    if(validation.valid&&!landmarkId&&draft.grammar&&depth<=3&&(biome==='FOUNDRY'||biome==='FLOODED')){
      const old=regions(alternatives());
      if(old.filter(r=>r.cache.y>draft.landmark!.y+draft.landmark!.height*.56).length<2){
        const world=sim.world,shadow=new GridWorld(world.width,world.height);
        shadow.mat.set(world.mat);shadow.flags.set(world.flags);shadow.lockOuterShell(32,48);
        shadow.depthGradient=world.depthGradient;
        const drift=connectFarReturn(shadow,draft,[...poses,...orphans()],walk,old.flatMap(q=>q.path));
        if(drift){
          yield 'validation' as const;
          let access=!draft.blueprintPlacement,better=false;
          const checked=validateDungeonMap(shadow,draft,(p,path,branches,regional)=>{
            if(draft.blueprintPlacement)access=reachableRoom(draft.blueprintPlacement,p);
            const fresh=regional(branches());
            better=fresh.some(r=>Math.hypot(r.cache.x-drift.from.x,r.cache.y-drift.from.y)<128&&
              old.every(q=>Math.hypot(q.cache.x-r.cache.x,q.cache.y-r.cache.y)>100));
          });
          if(checked.valid&&access&&better){
            for(let k=0;k<world.size;k++)if(world.mat[k]!==shadow.mat[k])
              world.set(k%world.width,Math.floor(k/world.width),shadow.mat[k]);
            (draft.journeyTerrain??=[]).push(drift);
            if(withArt)paintDungeonMasonry(world,biome);
            validation=validateDungeonMap(world,draft,record);
          }
        }
      }
    }
    if (validation.valid && !landmarkId && draft.grammar) {
      yield 'vault' as const;
      const vault = placeDungeonVault(sim.world, draft, poses, key);
      if (vault) {
        draft.vault = vault;
        yield 'validation' as const;
        validation = validateDungeonMap(sim.world, draft, record);
        if (validation.valid && !reachableVaultEntrance(poses, vault)) {
          failed = 'side-vault entrance unreachable';
          continue;
        }
      }
    }
    if (validation.valid) {
      yield 'finish' as const;
      if(draft.grammar){
        draft.journey=walk.slice();
        if(!landmarkId&&depth<=3){
          draft.journeyBranches=alternatives();
          if(!draft.journeyBranches.length){
            yield 'route' as const;
            const world=sim.world,shadow=new GridWorld(world.width,world.height);
            shadow.mat.set(world.mat);shadow.flags.set(world.flags);shadow.lockOuterShell(32,48);
            shadow.depthGradient=world.depthGradient;
            const connector=connectUnusedGallery(shadow,draft,poses,walk);
            if(connector){
              let side:JourneyBranch[]=[],access=!draft.blueprintPlacement;
              const check=validateDungeonMap(shadow,draft,(p,_path,branches)=>{
                side=branches();
                if(draft.blueprintPlacement)access=reachableRoom(draft.blueprintPlacement,p);
              });
              if(check.valid&&access&&side.length){
                for(let k=0;k<world.size;k++)if(world.mat[k]!==shadow.mat[k])
                  world.set(k%world.width,Math.floor(k/world.width),shadow.mat[k]);
                (draft.journeyTerrain??=[]).push(connector);
                if(withArt)paintDungeonMasonry(world,biome);
                validation=validateDungeonMap(world,draft,record);
                draft.journey=walk.slice();draft.journeyBranches=alternatives();
              }
            }
            if(!draft.journeyBranches.length||!validation.valid){failed='missing rejoining side gallery';continue;}
          }
          draft.regionalJourneys=regions(draft.journeyBranches);
          draft.escapeTrail=escape(draft.regionalJourneys);
          if(draft.escapeTrail)reinforceEscape(sim.world,draft.escapeTrail.portal);
        }
      }
      if(draft.grammar)attachGrammarRewards(sim.world,draft,poses);
      if (!landmarkId && !stockFirstDepth(sim.world, draft, poses, walk)) {
        failed = 'inaccessible encounter patrol';
        continue;
      }
      for(const branch of draft.journeyBranches??[])layTrail(sim.world,draft,branch.path,true);
      for(const region of draft.regionalJourneys??[])layTrail(sim.world,draft,region.path,true);
      if(draft.escapeTrail)layTrail(sim.world,draft,draft.escapeTrail.path,true);
      if(!landmarkId){placeDeepWorkshop(sim.world,draft,walk);placeRegionalPatrols(sim.world,draft);}
      const plaque=chooseLandmarkPlaque(sim.world,draft,poses);
      if (!landmarkId) {
        installMainlinePressure(sim, draft, walk);
        placeRouteElite(sim.world, draft, walk, poses);
        enrichRouteEncounters(sim.world,draft,poses);
        sim.enableWorldElectromagnetism();
      }
      // Post-decoration pressure fixtures and regional sentries must never invalidate a certified floor.
      if(!landmarkId&&depth<=3){
        const final=validateDungeonMap(sim.world,draft);
        if(!final.valid){failed='final furnished map: '+Object.entries(final).filter(([,v])=>v===false)
          .map(([k])=>k).join(',');continue;}
        validation=final;
      }
      const ready={ ...draft, plaque, validation, attempts: i + 1 };
      markEventRoute(ready,poses,walk);
      return ready;
    }
    failed = Object.entries(validation).filter(([, v]) => v === false).map(([k]) => k).join(', ');
  }
  throw Error('地牢连续 12 次未通过检测：' + failed);
}
