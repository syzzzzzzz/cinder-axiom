import type { BiomeId } from '../gameplay/Biomes';

export type CueReason='biome'|'landmark'|'plaque'|'sanctum'|'boss'|'ending'|'abyss'|'preview'|
  'portal'|'secret'|'elite'|'death'|'depth'|'night';
const ecology:Record<BiomeId,string>={
  MINES:'mines', FLOODED:'flooded_aqueduct', CORROSIVE:'corrosive_spores',
  FOUNDRY:'foundry_gilded', FROZEN_VAULT:'frozen_crystal', CRYSTAL_HALL:'crystal_cathedral',
};
const landmark:Record<BiomeId,string>={
  MINES:'landmark_mines', FLOODED:'landmark_flooded', CORROSIVE:'landmark_corrosive',
  FOUNDRY:'landmark_foundry', FROZEN_VAULT:'landmark_frozen', CRYSTAL_HALL:'landmark_crystal',
};
export function storyCue(biome:BiomeId,reason:CueReason,depth=1,phase=0,mode='MENU'){
  switch(reason){
    case 'portal':return mode==='MENU'?'title_astral':mode==='PUZZLE'?'puzzle_prism':'lab_alembic';
    case 'secret':case 'landmark':return landmark[biome];
    case 'plaque':return 'lore_plaque';
    case 'sanctum':case 'ending':return 'sanctum';
    case 'boss':return phase>=3?'boss_crucible':'boss_omen';
    case 'elite':return 'skirmish_elite';
    case 'death':return 'epitaph_elegy';
    case 'night':return 'eternal_night';
    case 'abyss':case 'depth':return depth>=7?'void_fragments':'abyss_whisper';
    default:return ecology[biome];
  }
}
type Rect={x:number;y:number;width:number;height:number};
export class LandmarkListener {
  private last?:Rect;
  private inside=false;
  sample(r:Rect|undefined,x:number,y:number){
    const h=this.inside&&r===this.last?12:0;
    this.last=r;
    this.inside=!!r&&x>=r.x-h&&x<r.x+r.width+h&&y>=r.y-h&&y<r.y+r.height+h;
    return this.inside;
  }
}
/** Observe the actual solid shell, not a generic explosion or a chest-opening animation. */
export class SecretDoorListener {
  private door?:Rect;
  private open=false;
  private until=0;
  sample(r:Rect|undefined,x:number,y:number,now:number,blocked:(x:number,y:number)=>boolean){
    if(r!==this.door){this.door=r;this.open=false;this.until=0;}
    if(!r||this.open)return now<this.until;
    if(Math.abs(x-r.x-r.width/2)>120||Math.abs(y-r.y-r.height/2)>100)return false;
    let clearance=0;
    for(let yy=r.y;yy<r.y+r.height;yy++){
      let solid=false;
      for(let xx=r.x;xx<r.x+r.width&&!solid;xx++)solid=blocked(xx,yy);
      clearance=solid?0:clearance+1;
      if(clearance>=6){this.open=true;this.until=now+10500;return true;}
    }
    return false;
  }
}
