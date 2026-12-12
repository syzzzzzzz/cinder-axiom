#!/usr/bin/env python3
"""Run 7B diffuse transport on production ES shaders; linear history readback, no tone curve or ambient."""
import argparse
import json
import numpy as np
from egl_support import *

cfg=argparse.ArgumentParser()
cfg.add_argument('--frames',type=int,default=1000)
cfg.add_argument('--discovery-probe',action='store_true')
cfg.add_argument('--out',type=pathlib.Path)
opt=cfg.parse_args()
w=h=32
for k in ('rc_normal','rc_trace','rc_merge','rc_average','rc_resolve'):
    programs[k]=program(k)
locations={}
def loc(p,key):
    if (p,key) not in locations:
        locations[p,key]=gl('GetUniformLocation',I,U,C.c_char_p)(p,key.encode())
    return locations[p,key]
# Cache foreign function wrappers: thousands of real draws, no per-frame allocations on the GPU.
bindfb=gl('BindFramebuffer',None,U,U)
viewport=gl('Viewport',None,I,I,I,I)
use=gl('UseProgram',None,U)
unit=gl('ActiveTexture',None,U)
bindtex=gl('BindTexture',None,U,U)
i1=gl('Uniform1i',None,I,I)
f1=gl('Uniform1f',None,I,F)
f2=gl('Uniform2f',None,I,F,F)
drawtri=gl('DrawArrays',None,U,I,I)
def submit(k,out,bindings,**uniforms):
    p=programs[k];bindfb(FB,out[0]);viewport(0,0,*out[2:]);use(p)
    for j,(key,t) in enumerate(bindings):
        unit(0x84c0+j);bindtex(TEX,t);i1(loc(p,key),j)
    for key,val in uniforms.items():
        where=loc(p,key)
        if isinstance(val,tuple):f2(where,*val)
        elif isinstance(val,int):i1(where,val)
        else:f1(where,val)
    drawtri(4,0,3)
def upload(a):
    return tex(w,h,R8,bytearray(a.tobytes()))
class Fixture:
    def __init__(self,meta,pigment):
        self.meta=upload(meta);self.pigment=upload(pigment)
        self.gradient=target(w,h,R16,False)
        submit('rc_normal',self.gradient,[('u_meta',self.meta)])
        self.temp=target(w,h,R16,False)
        self.merge=[target(w,h,R16,False) for _ in range(2)]
        self.avg=target(w//2,h//2,R16,False)
        self.out=target(w,h,R16,False)
        self.prev=target(w,h,R16,False)
        bindfb(FB,self.out[0])
        gl('FramebufferTexture2D',None,U,U,U,U,I)(FB,0x8CE1,TEX,self.prev[1],0)
        gl('DrawBuffers',None,I,P)(2,(U*2)(0x8CE0,0x8CE1))
        assert gl('CheckFramebufferStatus',U,U)(FB)==0x8CD5
        gl('ClearBufferfv',None,U,I,P)(0x1800,1,(F*4)())
    def step(self,rho):
        prev,nxt=self.merge
        edges=(0,2,10,42,170,682)
        for lv in reversed(range(5)):
            submit('rc_trace',prev if lv==4 else self.temp,[('u_meta',self.meta),
                ('u_gradient',self.gradient[1]),('u_prevIrradianceTex',self.prev[1]),('u_surfaceColor',self.pigment)],u_level=lv,
                u_stepBudget=2*(edges[lv+1]-edges[lv])+4,u_bounceRho=rho,u_interval=edges[lv:lv+2])
            if lv<4:
                submit('rc_merge',nxt,[('u_meta',self.meta),('u_near',self.temp[1]),('u_far',prev[1])],
                    u_level=lv,u_boundary=float(edges[lv+1]))
                prev,nxt=nxt,prev
        submit('rc_average',self.avg,[('u_field',prev[1])],u_level=0)
        submit('rc_resolve',self.out,[('u_meta',self.meta),('u_field',self.avg[1])],u_level=0,
            u_pointCount=0,u_ambient=0.,u_debug=0)
    def read(self):
        bindfb(FB,self.prev[0])
        a=np.zeros((h,w,4),dtype=np.float32)
        gl('ReadPixels',None,I,I,I,I,U,U,P)(0,0,w,h,0x1908,0x1406,a.ctypes.data)
        assert gl('GetError',U)()==0
        return a[::-1,:,:3].copy()
if opt.discovery_probe:
    import base64, sys
    fixture=json.load(sys.stdin)
    w,h=fixture['width'],fixture['height']
    def decode(key):
        return np.frombuffer(base64.b64decode(fixture[key]),dtype=np.uint8).reshape(h,w,4)
    geom=Fixture(decode('meta'),decode('pigment'))
    x,y=fixture['x'],fixture['y']
    geom.step(0.)
    direct=geom.read()[y,x].tolist()
    for frame in range(12):geom.step(.42)
    print(json.dumps({'direct':direct,'settled':geom.read()[y,x].tolist()}))
    sys.exit(0)

meta=np.zeros((h,w,4),np.uint8);meta[:,:,3]=255
meta[3:29,3:14]=0;meta[3:14,3:29]=0
meta[22:27,5:12,:3]=255
pigment=np.zeros_like(meta);pigment[:]=[31,230,64,255]
scene=Fixture(meta,pigment)
def corner(a):return a[6:12,24:28].mean(axis=(0,1))
scene.step(0.);direct=scene.read()
snap={}
for frame in range(1,opt.frames+1):
    scene.step(.42)
    if frame in (1,4,16,opt.frames-1,opt.frames):
        im=scene.read()
        assert np.isfinite(im).all()
        snap[frame]=im
end=snap[opt.frames];endCorner=corner(end);gain=endCorner-corner(direct)
result=dict(renderer=gl('GetString',C.c_char_p,U)(0x1F01).decode(),
    frames=opt.frames,rho=.42,physicalLinearDirect=corner(direct).tolist(),
    physicalLinearEnd=endCorner.tolist(),cornerGain=gain.tolist(),maxLinear=float(end.max()),
    lastFrameMaxAbsDelta=float(abs(end-snap[opt.frames-1]).max()))
# Occluded receiver is illuminated by the green walls, not ambient, GI bloom or display gain.
assert gain[1]>max(.00005,2.5*gain[0],2.5*gain[2]),result
assert end.max()<2.,result
if opt.frames>=32:assert result['lastFrameMaxAbsDelta']<.001,result
# Cut the only route: a one-pixel divider across the entire image must keep the opposite face black.
meta.fill(0);meta[:,4:8,:3]=255;meta[:,16,3]=255
sealed=Fixture(meta,pigment)
for i in range(8):sealed.step(0. if i==0 else .42)
result['sealed1pxMaxBehind']=float(sealed.read()[:,17:,:].max())
assert result['sealed1pxMaxBehind']==0.,result
# Black pigment removes every surface-bounce source; only the vapor inscattering term can change.
pigment[:,:,:3]=0
result['volumeScattering']={}
for name,opacity in [('smoke',24),('steam',14)]:
    meta.fill(0);meta[:,3:9,:3]=[255,144,64];meta[:,11:21,3]=opacity
    mist=Fixture(meta,pigment)
    mist.step(0.);off=mist.read()
    for i in range(6):mist.step(.42)
    on=mist.read()
    band=np.s_[8:24,12:20,0]
    values=[float(off[band].mean()),float(on[band].mean())]
    assert values[1]>values[0],(name,values)
    result['volumeScattering'][name]=values
print(json.dumps(result))
if opt.out:opt.out.write_text(json.dumps(result,indent=2)+'\n')
