#!/usr/bin/env python3
"""Measure matched game pixels from the shipped 6C and current captures.
Call after verify-radiance.py; by default read reference images directly from Git."""
import argparse,io,json,pathlib,subprocess
import numpy as np
from PIL import Image
args=argparse.ArgumentParser();args.add_argument('--baseline',type=pathlib.Path)
args.add_argument('--out',type=pathlib.Path,default=pathlib.Path('artifacts'));opt=args.parse_args()
def load(name,old=False):
    if old and opt.baseline:return (opt.baseline/name).read_bytes()
    if old:return subprocess.check_output(['git','show','3d9ba70:artifacts/'+name])
    return (opt.out/name).read_bytes()
def rgb(name,old=False):return np.asarray(Image.open(io.BytesIO(load(name,old))).convert('RGB'),dtype=float)
a=rgb('04a_legacy.png');b=rgb('04b_rc.png');a0=rgb('04a_legacy.png',True);b0=rgb('04b_rc.png',True)
current=json.loads(load('rc-verification.json'))['scene'];prior=json.loads(load('rc-verification.json',True))['scene']
for k in ('seed','depth','tick','camera','fireballs','viewport','biome'): assert current[k]==prior[k],k
def measure(a):
    m=np.mean(a,axis=(0,1))
    return dict(rgb=m.round(2).tolist(),luma=float(np.round(m@[.2126,.7152,.0722],2)),
                warmthRminusB=float(np.round(m[0]-m[2],2)))
regions={'lowGallery':(220,202,246,220),'outerPillarCorner':(306,210,324,228),
         'lamp286':(279,150,294,164),'lamp391':(385,150,399,164),
         'fireball':(156,113,165,123),'playerLantern':(110,114,125,129)}
rows={}
for name,(x1,y1,x2,y2) in regions.items():
    select=lambda image:image[y1:y2,x1:x2]
    vals={k:measure(select(v)) for k,v in [('priorLegacy',a0),('priorRC',b0),('currentLegacy',a),('currentRC',b)]}
    rows[name]=dict(rect=[x1,y1,x2,y2],**vals)
def image_luma(x):return x@[.2126,.7152,.0722]
# Fixed dark background mask selected only from the previous Legacy image, not new results.
yy,xx=np.indices(a.shape[:2]);mask=(xx>=213)&(yy>=90)&(image_luma(a0)<48)
for k,img in [('priorLegacy',a0),('priorRC',b0),('currentLegacy',a),('currentRC',b)]:
    rows.setdefault('fixedDarkPixels',dict(pixelCount=int(mask.sum())))[k]=measure(img[mask].reshape(-1,1,3))
report=dict(baselineCommit='3d9ba70',scene={k:current[k] for k in ('seed','depth','tick','camera','fireballs','viewport')},
            notes='Display-encoded game screenshot RGB values (0-255), fixed half-open logical coordinates. Luma is Rec.709 weighting on display bytes, not a photometric measurement. UI divider and labels excluded.',regions=rows)
(opt.out/'rc-optics-comparison.json').write_text(json.dumps(report,indent=2)+'\n')
for k,v in rows.items():print(k,'old RC/new RC/legacy luma, R-B:',[(v[t]['luma'],v[t]['warmthRminusB']) for t in ('priorRC','currentRC','currentLegacy')])
