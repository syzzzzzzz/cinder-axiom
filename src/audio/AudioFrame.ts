import type { materialAudioPoints } from './MaterialAudioFrame';
export interface AudioFrame {
  burningCount: number;
  explosionCount: number;
  vaporizeCount: number;
  acidDissolveCount: number;
  sparkCount: number;
  explosionRadius: number;
  explosionX?:number; explosionY?:number; sparkX?:number; sparkY?:number;
  burnX?:number;burnY?:number;vaporX?:number;vaporY?:number;
  materialPoints?:ReturnType<typeof materialAudioPoints>;
  dashX?:number; dashY?:number; chestX?:number; chestY?:number;
  dashCount?: number;
  iceMeltCount?: number;
  iceBreakCount?: number;
  crystalBreakCount?: number;
  woodBreakCount?: number;
  chestCount?: number;
}
