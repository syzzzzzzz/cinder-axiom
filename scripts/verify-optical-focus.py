#!/usr/bin/env python3
"""Measure game photon-pass flux from production GLSL, on EGL ES3. No hardware claims."""
import ctypes as C
import json
import os
import tempfile
from pathlib import Path
import egl_support as e

U,I,F,P=e.U,e.I,e.F,e.P
src=e.shader_dir
with tempfile.TemporaryDirectory() as td:
    vs=Path(td)/'optics.vert'
    vs.write_text((src/'optical_fluence.vert').read_text())
    program=e.gl('CreateProgram',U)()
    for p,k in [(vs,0x8B31),(src/'optical_fluence.frag',0x8B30)]:
        e.gl('AttachShader',None,U,U)(program,e.shader(p,k))
    e.gl('LinkProgram',None,U)(program)
    e.check(program,0x8B82,True)
width,height=480,270
gw,gh=(width+3)//4,(height+3)//4
out=e.target(gw,gh,e.R8,False)
def run(case):
    cx,cy=168,135
    data=bytearray(width*height*4)
    # Parameters of the sandbox bench. Keep in lockstep with OpticalBench and its fixture tests.
    for y in range(cy-40,cy+41):
        for x in range(cx-16,cx+80):
            dx,dy=x-cx,y-cy; a=0
            if case in ['crystal','ice','blocked'] and (abs(dx)+22)**2+dy*dy<32**2:
                a=75 if case=='ice' else 28
            if 24<=dx<=50 and dy==5:a=255
            if 29<=dx<=36 and -4<=dy<5:a=240
            if case=='blocked' and dx==18 and abs(dy)<30:a=255
            data[4*(y*width+x)+3]=a
    tex=e.tex(width,height,e.R8,data)
    e.gl('BindFramebuffer',None,U,U)(e.FB,out[0]);e.gl('Viewport',None,I,I,I,I)(0,0,gw,gh)
    e.gl('ClearColor',None,F,F,F,F)(0,0,0,0);e.gl('Clear',None,U)(0x4000)
    e.gl('UseProgram',None,U)(program);e.gl('ActiveTexture',None,U)(0x84C0);e.gl('BindTexture',None,U,U)(e.TEX,tex)
    loc=e.gl('GetUniformLocation',I,U,C.c_char_p)
    e.gl('Uniform4f',None,I,F,F,F,F)(loc(program,b'u_beam'),cx-60,cy+.5,1,0)
    e.gl('Uniform4f',None,I,F,F,F,F)(loc(program,b'u_setup'),19,3/255,gw,gh)
    e.gl('Enable',None,U)(0x0BE2);e.gl('BlendFunc',None,U,U)(1,1)
    e.gl('DrawArrays',None,U,I,I)(0,0,128);e.gl('Disable',None,U)(0x0BE2)
    buf=(C.c_ubyte*(gw*gh*4))()
    e.gl('ReadPixels',None,I,I,I,I,U,U,P)(0,0,gw,gh,0x1908,0x1401,buf)
    assert e.gl('GetError',U)()==0
    hits=[]
    for i in range(0,len(buf),4):
        total=buf[i]
        if total:
            x=(i//4%gw)*4+min(3,4*buf[i+1]//total);y=(i//4//gw)*4+min(3,4*buf[i+2]//total)
            hits.append([x,y,buf[i],buf[i+1],buf[i+2],i,buf[i+3]])
    target=[h for h in hits if cx+29<=h[0]<=cx+36 and cy-4<=h[1]<cy+5]
    return {'maxPacketsInTarget':max([h[2]/3 for h in target] or [0]),'hits':hits}
result={case:run(case) for case in ['empty','crystal','ice','blocked']}
print(json.dumps(result))
assert result['crystal']['maxPacketsInTarget']>1.45*128*4/38
assert result['empty']['maxPacketsInTarget']<1.45*128*4/38
assert result['blocked']['maxPacketsInTarget']==0
