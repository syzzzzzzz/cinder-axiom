import type { BiomeId } from './Biomes';

type Color = readonly [number,number,number];
type FixtureProfile = {
  tint:Color;rim:Color; housing:Color;coals:boolean; silhouette:'flame'|'bulb'|'tube'|'crystal';
  glow:string; core:string; shade:string;
};
export const FIXTURE_STYLES:Record<BiomeId,FixtureProfile>={
  MINES:{tint:[251,151,51],rim:[170,113,65],housing:[86,67,66],coals:true,
    silhouette:'flame',glow:'#df7831',core:'#ffbf65',shade:'#8a4325'},
  FOUNDRY:{tint:[253,79,35],rim:[183,86,58],housing:[89,58,59],coals:true,
    silhouette:'flame',glow:'#f85425',core:'#ffa54f',shade:'#a13120'},
  FLOODED:{tint:[52,183,244],rim:[65,132,150],housing:[45,76,93],coals:false,
    silhouette:'bulb',glow:'#38b8ee',core:'#bdefff',shade:'#2a637f'},
  CORROSIVE:{tint:[94,210,78],rim:[101,139,72],housing:[60,77,56],coals:false,
    silhouette:'tube',glow:'#61bb53',core:'#b3ec8a',shade:'#49753e'},
  FROZEN_VAULT:{tint:[182,216,252],rim:[130,170,200],housing:[62,89,117],coals:false,
    silhouette:'crystal',glow:'#9ecbed',core:'#e4f3ff',shade:'#607fa4'},
  CRYSTAL_HALL:{tint:[183,120,247],rim:[155,108,194],housing:[71,55,100],coals:false,
    silhouette:'crystal',glow:'#b386ed',core:'#f3dcff',shade:'#7761ac'},
};
