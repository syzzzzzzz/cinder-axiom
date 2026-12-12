import type { GridWorld } from '../core/GridWorld';
import type { BiomeDevice } from './BiomeContraptions';
import { macroRandom } from './MacroLayout';

export type TilePoint = { x:number; y:number };
export type TileRect = TilePoint & { width:number; height:number };
export const pixelRect = (r: TileRect):TileRect =>
  ({x:r.x*16,y:r.y*16,width:r.width*16,height:r.height*16});
/** A grammar paints in tiles, then adds sub-tile load bearing members on the real pixel grid. */
export class GrammarCanvas {
  readonly tiles = Array.from({length:60},()=>Array<string>(100).fill('#'));
  readonly devices: BiomeDevice[] = [];
  readonly rooms: TileRect[] = [];
  readonly rng: ()=>number;
  spawn: TilePoint = {x:7,y:11};
  exit: TilePoint = {x:75,y:51};
  secretMouth: TilePoint = {x:75,y:29};
  landmark: TileRect = {x:8,y:8,width:30,height:20};
  backdropDetail?: (world:GridWorld)=>void;
  detail?: (world:GridWorld)=>void;
  constructor(seed:string,stream?:()=>number) { this.rng=stream??macroRandom(seed); }
  put(x:number,y:number,glyph:string) {
    if (x>=2 && x<98 && y>=3 && y<57) this.tiles[y][x]=glyph;
  }
  rect(x:number,y:number,width:number,height:number,glyph:string) {
    for(let j=Math.max(3,y);j<Math.min(57,y+height);j++)
      for(let i=Math.max(2,x);i<Math.min(98,x+width);i++) this.tiles[j][i]=glyph;
  }
  room(x:number,y:number,width:number,height:number) {
    this.rect(x,y,width,height,'.');this.rooms.push({x,y,width,height});
  }
  shaft(x:number,top:number,bottom:number,width=4) {
    this.rect(x,top,width,bottom-top+1,'.');
    for(let y=top+3;y<bottom;y+=4) this.rect(x+(((y-top-3)/4)%2?width-2:0),y,2,1,'=');
  }
}
