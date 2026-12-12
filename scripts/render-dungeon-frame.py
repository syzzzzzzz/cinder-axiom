#!/usr/bin/env python3
"""Render an exported floor-one frame via the same RGBA16F GLES shader graph.
Uses Mesa/EGL and Pillow; this is a game viewport readback, not a browser screenshot."""
import ctypes as C
import json
import pathlib
import runpy
import sys
import time
from PIL import Image, ImageColor, ImageDraw

here = pathlib.Path(__file__).resolve().parent
g = runpy.run_path(str(here / 'verify-lighting.py'))
W, H, U, I, F, P = (g[k] for k in ('W','H','U','I','F','P'))
gl, target, tex, shaders, R16, R8 = (g[k] for k in ('gl','target','tex','programs','R16','R8'))
out = pathlib.Path(sys.argv[1])
scene = json.loads((out/'scene.json').read_text())
data = lambda file: bytearray((out/file).read_bytes())
albedo, meta = tex(W,H,R8,data('albedo.rgba')), tex(W,H,R8,data('meta.rgba'))

def draw(name, fbo, textures, **uniforms):
    fn,_,w,h = fbo
    program = shaders[name]
    gl('BindFramebuffer',None,U,U)(g['FB'],fn)
    gl('Viewport',None,I,I,I,I)(0,0,w,h)
    gl('UseProgram',None,U)(program)
    loc = lambda key: gl('GetUniformLocation',I,U,C.c_char_p)(program,key.encode())
    for i,(key,t) in enumerate(textures.items()):
        gl('ActiveTexture',None,U)(0x84C0+i)
        gl('BindTexture',None,U,U)(g['TEX'],t)
        gl('Uniform1i',None,I,I)(loc(key),i)
    for key,v in uniforms.items():
        at = loc(key)
        if at < 0: continue
        if isinstance(v,int): gl('Uniform1i',None,I,I)(at,v)
        elif isinstance(v,list): gl('Uniform4fv',None,I,I,P)(at,len(v)//4,(F*len(v))(*v))
        else: gl('Uniform1f',None,I,F)(at,v)
    gl('DrawArrays',None,U,I,I)(4,0,3)
    assert gl('GetError',U)() == 0

motion = '--motion' in sys.argv
shrink = 4 if motion else 2
cw,ch = (W+shrink-1)//shrink,(H+shrink-1)//shrink
def rt(w,h): return target(w,h,R16)
raw = rt(cw,ch)
hist = [rt(cw,ch),rt(cw,ch)]
bloom = [rt((W+1)//2,(H+1)//2),rt((W+3)//4,(H+3)//4),rt((W+7)//8,(H+7)//8)]
frame = target(W,H,R8,False)

# Synchronize GPU work for a comparable per-light-pass measurement.
finish=gl('Finish',None);finish()
start=time.perf_counter()
for i in range(12):
    draw('lighting',raw,{'u_lightMetaTex':meta},u_frameIndex=i,u_rayCount=8 if motion else 24,u_ambient=scene['ambient'],
         u_useLightBounds=1,u_lightBounds=scene['bounds'],u_pointCount=scene['pointCount'],
         **{'u_pointPos[0]':scene['pointPos'],'u_pointColor[0]':scene['pointColor']})
    draw('denoise',hist[i%2],{'u_currentTex':raw[1],'u_historyTex':hist[1-i%2][1],'u_lightMetaTex':meta},u_historyValid=int(i>0))
finish()
print(f"{'motion' if motion else 'full'} lighting + denoise: {(time.perf_counter()-start)/12*1000:.1f} ms/pass (Mesa/EGL)")
passes=[(meta,0,0,1.),(bloom[0][1],1,1,1.)]
if not motion: passes.extend([(bloom[1][1],2,1,1.25),(bloom[2][1],1,2,1.25),(bloom[1][1],0,2,1.)])
for source,dest,mode,offset in passes:
    draw('bloom',bloom[dest],{'u_srcTex':source},u_mode=mode,u_offset=offset)
draw('composite',frame,{'u_albedoTex':albedo,'u_lightMetaTex':meta,'u_lightTex':hist[1][1],'u_bloomTex':bloom[1 if motion else 0][1]},
     u_debugMode=0,u_heatEnabled=int(not motion),u_time=scene['tick']/60)
pixels = (C.c_ubyte*(W*H*4))()
gl('ReadPixels',None,I,I,I,I,U,U,P)(0,0,W,H,0x1908,0x1401,pixels)
assert gl('GetError',U)() == 0
image = Image.frombytes('RGBA',(W,H),bytes(pixels)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
overlay = Image.new('RGBA',(W,H))
draw2=ImageDraw.Draw(overlay)
for kind,color,*args in scene['commands']:
    if isinstance(color,str) and color.startswith(('rgba','rgb')):
        vals=color[color.index('(')+1:-1].split(',')
        color=tuple(int(float(v)) for v in vals[:3])+(round(float(vals[3])*255) if len(vals)>3 else 255,)
    else: color=ImageColor.getcolor(color,'RGBA')
    if kind=='rect':
        x,y,w,h=args
        if w>0 and h>0: draw2.rectangle((round(x),round(y),round(x+w)-1,round(y+h)-1),fill=color)
    elif kind=='polygon' and len(args)>2:
        draw2.polygon([tuple(p) for p in args],fill=color)
Image.alpha_composite(image,overlay).save(out/('viewport-motion.png' if motion else 'viewport.png'))
