"""Run manually: python3 tests/phase16-hdr-readback.py (Mesa ES 3, no desktop required)."""
import pathlib
import sys
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
from egl_support import *

w,h=64,32
y,x=np.indices((h,w))
m=np.zeros((h,w,4),np.uint8)
a=np.full_like(m,114)
a[:,::2,:3]=66
a[:,:,3]=255
l=np.full_like(m,35)
zero=np.zeros_like(m)
def upload(buf):
    return tex(w,h,R8,bytearray(buf.tobytes()))
def read():
    result=np.zeros((h,w,4),np.float32)
    gl('ReadPixels',None,I,I,I,I,U,U,P)(0,0,w,h,0x1908,0x1406,result.ctypes.data)
    assert gl('GetError',U)()==0 and np.isfinite(result).all()
    return np.flipud(result)[:,:,:3].copy()
def render(tier=1,grade=0,t=0.,shock=(0.,0.,0.,0.)):
    data={'u_lightMetaTex':upload(m),'u_albedoTex':upload(a),'u_lightTex':upload(l),
          'u_bloomTex':upload(zero),'u_rcBloomTex':upload(zero)}
    draw('composite',target(w,h,R16,False),data,u_postTier=tier,u_gradeBiome=grade,u_shock=shock,u_time=t)
    return read()
def bloom(tier):
    draw('bloom',target(w,h,R16,False),{'u_srcTex':upload(m)},u_postTier=tier,u_mode=0)
    return read()
def diff(a,b):
    return float(np.max(abs(a-b)))
grades=[render(grade=i)[12,14].tolist() for i in range(1,7)]
assert len(set(map(tuple,grades)))==6
m[8:24,8:24,3]=44
m[8:24,28:36,3]=28
m[8:24,40:48,3]=75
m[8:24,52:60,0]=255
full,high,budget=render(),render(2),render(3)
later=render(t=1.3)
assert diff(full[m[:,:,3]!=44],later[m[:,:,3]!=44])==0.
assert diff(full,later)>.04 and diff(high,render(2,t=1.3))>.02
assert diff(budget,render(3,t=1.3))==0.
for left in [28,40,52]:
    assert diff(full[:,left:left+8],high[:,left:left+8])>.02
m.fill(0)
shock=(.5,.5,.375,1.)
base=render()
ring=render(shock=shock)
r=np.hypot(x+.5-32,y+.5-16)
outside=abs(r-12)>4.2
assert diff(base,ring)>.04 and diff(base[outside],ring[outside])==0.
m[:,44,3]=255
a[:,44:,:3]=255
a[:,:44,:3]=45
assert diff(render()[:,43],render(shock=shock)[:,43])==0.
m.fill(0)
m[:,:,:3]=51
assert bloom(1).max()==0. and bloom(0).max()>0.
m[:,::2,:3]=[255,0,0]
m[:,1::2,:3]=[0,0,255]
assert bloom(1)[:,:,1].max()==0. and diff(bloom(1)[:,:,0],bloom(1)[:,:,2])>.1
m.fill(0)
l.fill(0)
assert render().max()==0.
# Compare two HDR levels at a constant hue, then a white-hot core.
hdr=tex(w,h,R16)
buf=np.zeros((h,w,4),np.float32)
buf[:,:16,:3]=[1.,.25,.125]
buf[:,16:32,:3]=[2.,.5,.25]
buf[:,32:,:3]=[30.,7.5,3.75]
gl('TexSubImage2D',None,U,I,I,I,I,I,U,U,P)(TEX,0,0,0,w,h,0x1908,0x1406,buf.ctypes.data)
a.fill(255)
draw('composite',target(w,h,R16),{'u_lightMetaTex':upload(m),'u_albedoTex':upload(a),'u_rcTex':hdr},
     u_postTier=1,u_backend=1,u_skipBloom=1)
pixels=read()
for i in (8,24):
    rgb=pixels[10,i]**2.2
    assert np.allclose(rgb/rgb[0],[1.,.25,.125],atol=.002)
assert pixels[10,40].min()>.999
print(dict(renderer=gl('GetString',C.c_char_p,U)(0x1F01).decode(),grades=len(grades),
           causticDelta=diff(full,later),ringDelta=diff(base,ring),outsideDelta=diff(base[outside],ring[outside])))
