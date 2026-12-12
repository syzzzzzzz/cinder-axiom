#!/usr/bin/env python3
"""Render the shipped WebGL2 composite on EGL/GLES; compare tier changes in linear float targets."""
import argparse
import json
import numpy as np
from PIL import Image, ImageDraw
from egl_support import *

parser=argparse.ArgumentParser()
parser.add_argument('--out',type=pathlib.Path,default=shader_dir.parents[2]/'artifacts'/'phase12b')
folder=parser.parse_args().out
folder.mkdir(parents=True,exist_ok=True)
w,h=160,96
y,x=np.indices((h,w))
meta=np.zeros((h,w,4),np.uint8)
albedo=np.empty_like(meta); albedo[:,:,3]=255
mortar=(y%6==0)|((x+6*(y//6%2))%12==0)
for k,base in enumerate([57,74,95]):albedo[:,:,k]=base-20*mortar+(x//12+y//6)%4
liquid=(y>=54)&(y<84)
shelf=(y>=84)|(x<4)|(x>w-5)
meta[liquid,3]=np.where(x[liquid]<80,44,88)
albedo[liquid,:3]=np.where((x[liquid]<80)[:,None],[26,75,110],[83,53,40])
meta[shelf,3]=255;albedo[shelf,:3]=[45,43,53]
for cx,rgb in [(37,[255,107,23]),(124,[53,210,240])]:
    torch=(abs(x-cx)<4)&(y>31)&(y<44)
    meta[torch,:3]=rgb;albedo[torch,:3]=rgb
    frame=(abs(x-cx)<6)&(y>=29)&(y<32)
    meta[frame,3]=255;albedo[frame,:3]=[110,72,39]
    cap=(abs(x-cx)<1)&(y<29)
    meta[cap,3]=255;albedo[cap,:3]=[76,65,65]
light=np.full_like(meta,35);light[:,:,3]=255
for cx,tint in [(37,[1.,.5,.18]),(124,[.2,.75,1.])]:
    falloff=60*np.exp(-((x-cx)**2+(h-1-y-38)**2)/180.)
    light[:,:,:3]+=np.uint8(falloff[:,:,None]*np.array(tint))
zero=np.zeros_like(meta)
def texture(a):
    return tex(w,h,R8,bytearray(a.tobytes()))
def render(steps,t=0.,block=False):
    m=meta.copy()
    if block:m[46:49,5:-5,3]=255
    texs={k:texture(a) for k,a in [('u_lightMetaTex',m),('u_albedoTex',albedo),('u_lightTex',light),
                                   ('u_bloomTex',zero),('u_rcBloomTex',zero)]}
    out=target(w,h,R16,False)
    draw('composite',out,texs,u_ssrSteps=steps,u_time=t,u_heatEnabled=0,u_backend=0,u_debugMode=0)
    a=np.zeros((h,w,4),np.float32)
    gl('ReadPixels',None,I,I,I,I,U,U,P)(0,0,w,h,0x1908,0x1406,a.ctypes.data)
    assert gl('GetError',U)()==0 and np.isfinite(a).all()
    return np.flipud(a)[:,:,:3].copy()
off,lightweight,full,later=[render(s,t) for s,t in [(0,0.),(8,0.),(24,0.),(24,1.5)]]
delta=np.max(np.abs(full-off),axis=2)
mask=(meta[:,:,3]==44)|(meta[:,:,3]==88)
assert delta[~mask].max()==0.
assert delta[mask&(x<80)].max()>.1 and delta[mask&(x>=80)].max()>.1
assert np.max(np.abs(full-later))>.02
assert np.any(full!=lightweight) and np.any(lightweight!=off)
assert np.array_equal(lightweight[63:84],off[63:84]) and delta[63:73].max()>.02
occluded=render(24,block=True)
assert np.max(np.abs(occluded[59:69]-full[59:69]))>.02
def frame(a):
    return Image.fromarray(np.uint8(np.clip(a,0,1)*255)).resize((480,288),Image.Resampling.NEAREST)
im=Image.new('RGB',(960,318),'#121a24');im.paste(frame(off),(0,30));im.paste(frame(full),(480,30))
label=ImageDraw.Draw(im);label.text((10,9),'SSR OFF | native composite shader',fill='white')
label.text((490,9),'SSR HIGH | water + oil, 24 texel ray budget',fill='white')
im.save(folder/'liquid-ssr-ab.png')
metrics=dict(renderer=gl('GetString',C.c_char_p,U)(0x1F01).decode(),fixture='controlled GPU liquid surfaces',
             finite=True,nonReflectiveMaxDelta=float(delta[~mask].max()),animatedDelta=float(abs(full-later).max()),
             waterPeakDelta=float(delta[mask&(x<80)].max()),oilPeakDelta=float(delta[mask&(x>=80)].max()),
             highVsLowMaxDelta=float(abs(full-lightweight).max()),wallOcclusionDelta=float(abs(full-occluded).max()))
(folder/'liquid-ssr.json').write_text(json.dumps(metrics,indent=2)+'\n')
print(metrics)
