import { BIOME_IDS, type BiomeId } from '../gameplay/Biomes';

export const LORE_ARCHIVE_KEY = 'mininoita_lore_v1';

type LoreStorage = Pick<Storage,'getItem'|'setItem'>;
function defaultStorage() {
  try { return globalThis.localStorage; } catch { return undefined; }
}
export class LoreArchive {
  private readonly known=new Set<BiomeId>();
  private readonly listeners=new Set<()=>void>();
  constructor(private readonly storage:LoreStorage|undefined=defaultStorage()) {
    try {
      const list:unknown=JSON.parse(this.storage?.getItem(LORE_ARCHIVE_KEY)??'null');
      if(Array.isArray(list)) for(const biome of BIOME_IDS) if(list.includes(biome)) this.known.add(biome);
    } catch { /* A blocked or corrupt save must not interrupt reading. */ }
  }
  get count(){return this.known.size;}
  has(biome:BiomeId){return this.known.has(biome);}
  read(biome:BiomeId) {
    if(!BIOME_IDS.includes(biome)||this.known.has(biome))return false;
    this.known.add(biome);
    try { this.storage?.setItem(LORE_ARCHIVE_KEY,JSON.stringify([...this.known])); } catch { /* Session-only. */ }
    for(const notify of this.listeners)notify();
    return true;
  }
  subscribe(notify:()=>void) {
    this.listeners.add(notify);
    return ()=>this.listeners.delete(notify);
  }
}
