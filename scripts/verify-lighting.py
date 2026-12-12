#!/usr/bin/env python3
"""Linux GLES 3 lighting regression checks (Mesa/EGL)."""
from egl_support import *

pixels=bytearray([82,85,103,255])*(W*H)
for x,y,color in [(8,8,b'\x16\x93\xc5\xff'),(8,261,b'\x98\x22\x35\xff')]:
    k=(y*W+x)*4;pixels[k:k+4]=color
albedo=tex(W,H,R8,pixels)
for fmt in (R16,R8):
    results=[]
    for opacity in (255,55,0):
        meta=bytearray(W*H*4)
        for y in range(112,159):
            for x in range(209,224):
                k=(y*W+x)*4;meta[k:k+3]=b'\xff\x63\x19'
        for y in range(30,240):
            for x in range(235,240):
                meta[(y*W+x)*4+3]=opacity
        m=tex(W,H,R8,meta)
        light=target(W//2,H//2,fmt)
        hist0=target(W//2,H//2,fmt);hist1=target(W//2,H//2,fmt)
        glow=target(W//2,H//2,fmt)
        bloom2=target(W//4,H//4,fmt);bloom3=target(W//8,H//8,fmt);bloom_up=target(W//4,H//4,fmt);bloom_result=target(W//2,H//2,fmt)
        image=target(W,H,R8,False)
        draw('lighting',light,dict(u_lightMetaTex=m),u_frameIndex=0,u_rayCount=24,u_ambient=.06,u_useLightBounds=1,u_lightBounds=(209.,112.,224.,159.))
        draw('denoise',hist0,dict(u_currentTex=light[1],u_historyTex=hist1[1],u_lightMetaTex=m),u_historyValid=0)
        draw('lighting',light,dict(u_lightMetaTex=m),u_frameIndex=1,u_rayCount=24,u_ambient=.06,u_useLightBounds=1,u_lightBounds=(209.,112.,224.,159.))
        draw('denoise',hist1,dict(u_currentTex=light[1],u_historyTex=hist0[1],u_lightMetaTex=m),u_historyValid=1)
        draw('bloom',glow,dict(u_srcTex=m),u_mode=0,u_offset=1.)
        draw('bloom',bloom2,dict(u_srcTex=glow[1]),u_mode=1,u_offset=1.)
        draw('bloom',bloom3,dict(u_srcTex=bloom2[1]),u_mode=1,u_offset=1.)
        draw('bloom',bloom_up,dict(u_srcTex=bloom3[1]),u_mode=2,u_offset=1.)
        draw('bloom',bloom_result,dict(u_srcTex=bloom_up[1]),u_mode=2,u_offset=1.)
        bindings=dict(u_albedoTex=albedo,u_lightMetaTex=m,u_lightTex=hist1[1],u_bloomTex=bloom_result[1])
        draw('composite',image,bindings,u_debugMode=1,u_heatEnabled=0,u_time=0.)
        results.append(rgba(248,135)[0])
        draw('composite',image,bindings,u_debugMode=0,u_heatEnabled=1,u_time=0.4)
        draw('present',(0,0,W,H),dict(u_srcTex=image[1]))
        assert rgba(214,135)[0]>rgba(288,135)[0]+20,'emitter must brighten surroundings'
        draw('composite',image,bindings,u_debugMode=2,u_heatEnabled=0,u_time=0.)
        draw('present',(0,0,W,H),dict(u_srcTex=image[1]))
        assert rgba(8,8)==(22,147,197,255) and rgba(8,261)==(152,34,53,255),'texture origin or raw colors are wrong'
    assert results[0]<results[2]-5 and results[0]<=results[1]<=results[2],('opaque/translucent/air',results)
    print(('RGBA16F' if fmt==R16 else 'RGBA8'), 'passes, blocked/translucent/open red=',results)

# Direct moving lamps must illuminate a distant receiver even if stochastic
# rays never hit their single emissive pixel. Check the actual fragment pass
# on both storage formats with an opaque pier, with glass, and with no pier.
for fmt,shrink,rays in [(R16,2,24),(R8,2,24),(R16,4,8),(R8,4,8)]:
    values=[]
    for opacity in (255,28,0):
        meta=bytearray(W*H*4)
        for y in range(40,226):
            for x in range(206,210): meta[(y*W+x)*4+3]=opacity
        m=tex(W,H,R8,meta); direct=target((W+shrink-1)//shrink,(H+shrink-1)//shrink,fmt)
        draw('lighting',direct,dict(u_lightMetaTex=m),u_frameIndex=0,u_rayCount=rays,u_ambient=.04,u_useLightBounds=1,
             u_lightBounds=(170.,136.,171.,137.),u_pointCount=1,
             **{'u_pointPos[0]':(170.5,136.5,91.,0.),'u_pointColor[0]':(1.,165./255,65./255,0.)})
        image=target(W,H,R8,False)
        draw('composite',image,dict(u_albedoTex=albedo,u_lightMetaTex=m,u_lightTex=direct[1],u_bloomTex=direct[1]),u_debugMode=1,u_heatEnabled=0,u_time=0.)
        near=rgba(189,136);mid=rgba(245,136);far=rgba(269,136)
        assert near[0]>near[1]>near[2] and (far[0]<near[0]-40),('amber range',near,far)
        values.append(mid[0])
    assert values[0]+14<values[2] and values[0]<values[1]<=values[2],('lantern shadow at 75px',values)
    print(('RGBA16F' if fmt==R16 else 'RGBA8'),f'{rays} rays / 1:{shrink} amber lantern 75px blocked/glass/open red=',values)

# Scientific field is a game-top-origin texture; IR bypasses tonemapping, flow overlays
# the undistorted screen crop. Use asymmetric probes to detect an inverted upload.
science = bytearray(W * H * 4)
probes = [(8, 8, (35, 12, 74, 255)), (8, H-9, (70, 169, 255, 128))]
for x, y, color in probes:
    offset = 4 * (y * W + x)
    science[offset:offset + 4] = bytes(color)
sci_tex = tex(W, H, R8, science)
bindings = dict(u_albedoTex=albedo, u_lightMetaTex=m, u_lightTex=direct[1],
                u_bloomTex=direct[1], u_scienceTex=sci_tex)
draw('composite', image, bindings, u_debugMode=0, u_heatEnabled=0, u_time=0.)
base = [rgba(x, y) for x, y, _ in probes]
draw('composite', image, bindings, u_debugMode=3, u_heatEnabled=0, u_time=0.)
for x, y, color in probes:
    assert rgba(x, y) == color, ('scientific raw sample or orientation', x, y)
draw('composite', image, bindings, u_debugMode=4, u_heatEnabled=0, u_time=0.)
for (x, y, color), normal in zip(probes, base):
    result = rgba(x, y)
    for c in range(3):
        expected = normal[c] + (color[c] - normal[c]) * (color[3] / 255)
        assert abs(result[c] - expected) < 2, ('wind alpha composite', x, y, result, expected)
print('IR exact RGBA / orientation and signed-flow overlay alpha pass')
