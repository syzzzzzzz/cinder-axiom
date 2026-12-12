import type { QualityTier } from './QualityProfiles';

export const MANUAL_QUALITY_KEY='mininoita_hw_manual_v1';
type StorageLike=Pick<Storage,'getItem'|'setItem'>;

export function isBootTier(value:unknown):value is QualityTier {
  return value==='ULTRA'||value==='HIGH'||value==='BALANCED'||value==='LOW';
}

/** A preference survives even if no valid timing samples were available to save a score. */
export function readManualQuality(storage?:StorageLike):QualityTier|null|undefined {
  try{
    const v=storage?.getItem(MANUAL_QUALITY_KEY);
    return isBootTier(v)?v:v==='auto'?null:undefined;
  }catch{return undefined;}
}

export function persistManualQuality(storage:StorageLike|undefined,tier:QualityTier|null) {
  try{storage?.setItem(MANUAL_QUALITY_KEY,tier??'auto');}catch{/* Private sessions retain the in-memory preference. */}
}

export function resolveManualQuality(saved:QualityTier|null|undefined,cached:QualityTier|null,legacy:unknown) {
  if(saved!==undefined)return saved;
  return cached??(legacy==='highest'?'ULTRA':legacy==='eco'?'LOW':null);
}

/** Without a measured profile, phones start at a conservative baseline rather than full RC. */
export function unmeasuredQuality(isMobile:boolean,isSoftware:boolean,skipCalibration:boolean):QualityTier|null {
  if(isSoftware&&!skipCalibration)return 'LOW';
  return isMobile?'BALANCED':null;
}
