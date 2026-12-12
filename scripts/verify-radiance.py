#!/usr/bin/env python3
"""Run production Radiance Cascades fragment shaders on a native ES3 context.
Usage: npm test; python3 scripts/verify-radiance.py
Requires Linux, libEGL/libGLESv2, Pillow and numpy. No browser or display needed.
All radiance assertions read actual GPU buffers, independent of the TS implementation.
"""
import argparse
import json
import subprocess
import tempfile
import time
from statistics import median
from PIL import Image, ImageDraw, ImageColor
import numpy as np
from egl_support import *  # standalone harness shared with 6B checks

root=shader_dir.parents[2]
args=argparse.ArgumentParser()
args.add_argument('--scene',type=pathlib.Path,help='existing capture-dungeon --crystal output, otherwise generated')
args.add_argument('--out',type=pathlib.Path,default=root/'artifacts')
args.add_argument('--only',choices=['fixture','scene'])
args.add_argument('--jfa', action='store_true', help='run the actual JFA GPU graph and assert zero opaque leakage')
args.add_argument('--tier2-wall', action='store_true', help='read back one-pixel occlusion on the reduced graph')
args.add_argument('--boot-scale', type=float, choices=[1.,.75,.5], help='verify 12C boot profile lattice')
args.add_argument('--profile',choices=['ULTRA','HIGH','BALANCED','LOW'],help='use the actual RC workload for this tier')
opt=args.parse_args()
if opt.profile:opt.boot_scale={'ULTRA':1.,'HIGH':1.,'BALANCED':.75,'LOW':.5}[opt.profile]
from jfa_fixture import JumpFloodFixture, exact_oracle, compare_tracing
opt.out.mkdir(parents=True,exist_ok=True)
for name in ['rc_normal','rc_trace','rc_merge','rc_average','rc_resolve']:
    programs[name]=program(name)
finish=gl('Finish',None)
def drawp(name,out,textures,**uniforms):
    prog=programs[name];fb,_,w,h=out
    gl('BindFramebuffer',None,U,U)(FB,fb);gl('Viewport',None,I,I,I,I)(0,0,w,h)
    gl('UseProgram',None,U)(prog)
    loc=lambda k:gl('GetUniformLocation',I,U,C.c_char_p)(prog,k.encode())
    for i,(k,t) in enumerate(textures.items()):
        gl('ActiveTexture',None,U)(0x84C0+i);gl('BindTexture',None,U,U)(TEX,t)
        gl('Uniform1i',None,I,I)(loc(k),i)
    for k,v in uniforms.items():
        l=loc(k)
        if l<0:continue
        if isinstance(v,int):gl('Uniform1i',None,I,I)(l,v)
        elif isinstance(v,tuple) and len(v)==2:gl('Uniform2f',None,I,F,F)(l,*v)
        elif isinstance(v,(list,tuple)):gl('Uniform4fv',None,I,I,P)(l,len(v)//4,(F*len(v))(*v))
        else:gl('Uniform1f',None,I,F)(l,v)
    gl('DrawArrays',None,U,I,I)(4,0,3)
    assert gl('GetError',U)()==0,name
def texture(data):
    h,w,c=data.shape
    return tex(w,h,R8,bytearray(data.tobytes()))
def read(out,floats=True):
    fb,_,w,h=out
    a=np.zeros((h,w,4),dtype=np.float32 if floats else np.uint8)
    gl('BindFramebuffer',None,U,U)(FB,fb)
    gl('ReadPixels',None,I,I,I,I,U,U,P)(0,0,w,h,0x1908,0x1406 if floats else 0x1401,a.ctypes.data)
    assert gl('GetError',U)()==0,'readPixels'
    return np.flipud(a).copy()
def delfbo(outputs):
    for fb,t,_,_ in outputs:
        gl('DeleteFramebuffers',None,I,P)(1,C.byref(U(fb)));deltex(t)
def deltex(t):
    gl('DeleteTextures',None,I,P)(1,C.byref(U(t)))
class Graph:
    def __init__(self,w,h,jfa=None):
        aw,ah=((i+31)//32*32 for i in (w,h))
        self.scale=opt.boot_scale or 1.
        if self.scale!=1.:
            aw,ah=(int(np.ceil(i*self.scale/32))*32 for i in (w,h))
        self.gradient=target(w,h,R16,False) # RGBA16F interface data
        self.buffers=[target(aw,ah,R16,False) for _ in range(3)]
        self.average=target(aw//2,ah//2,R16,False)
        self.result=target(w,h,R16,False)
        self.sdf=JumpFloodFixture(w,h,globals()) if (opt.jfa if jfa is None else jfa) else None
    def render(self,meta,ambient=0.,point=None,zone=None):
        trace,r0,r1=self.buffers
        drawp('rc_normal',self.gradient,{'u_meta':meta})
        binding={'u_meta': meta,'u_gradient':self.gradient[1]}
        if self.sdf:binding['u_sdfTex']=self.sdf.update(meta)
        first,last=(1,3) if opt.tier2_wall else (0,4)
        if opt.boot_scale is not None:first,last=0,2 if self.scale==.5 else 4
        self.work={'atlas':trace[2:],'traceFragments':0,'mergeFragments':0,'levels':0}
        area=trace[2]*trace[3]
        for lv in range(last,first-1,-1):
            ends=[0,2,10,42,170,682]
            self.work['traceFragments']+=area;self.work['levels']+=1
            drawp('rc_trace',r0 if lv==last else trace,binding,u_stepBudget=2*(ends[lv+1]-(0 if lv==first else ends[lv]))+4,u_probeScale=self.scale,u_skipRefraction=int(self.scale==.5 if opt.boot_scale else opt.tier2_wall),u_jfaAcceleration=int(bool(self.sdf)),u_level=lv,u_interval=(float(0 if lv==first else ends[lv]),float(ends[lv+1])))
            if lv<last:
                self.work['mergeFragments']+=area
                drawp('rc_merge',r1,{'u_meta':meta,'u_near':trace[1],'u_far':r0[1]},u_probeScale=self.scale,u_level=lv,u_boundary=float(ends[lv+1]))
                r0,r1=r1,r0
        drawp('rc_average',self.average,{'u_field':r0[1]},u_level=first)
        drawp('rc_resolve',self.result,{'u_meta':meta,'u_field':self.average[1]},u_probeScale=self.scale,u_level=first,u_ambient=float(ambient),
            u_ambientZone=zone or [0.,0.,0.,0.],u_ambientScale=.12 if zone else 1.,
            u_pointCount=point['pointCount'] if point else 0,
            **({'u_pointPos[0]':point['pointPos'],'u_pointColor[0]':point['pointColor']} if point else {}))
        return self.result
    def close(self):
        if self.sdf:self.sdf.close()
        delfbo([*self.buffers,self.average,self.result,self.gradient])
def diagnostics():
    cases=[]
    for w,h in [(128,96),(125,89)]:
        graph=Graph(w,h);cy=h//2
        for wx in [63,64,65]:
            ratios={};signals={}
            for label,width,opacity in [('open',1,0),('crystal',1,28),('ice',1,75),('thin',1,255),('thick',9,255)]:
                a=np.zeros((h,w,4),np.uint8)
                a[:,19:29,:3]=[255,134,52]
                a[:,wx:wx+width,3]=opacity
                m=texture(a);light=read(graph.render(m))[:,:,0];deltex(m)
                # Near includes the first air texel touching a one-pixel wall; far is 12px beyond it.
                signals[label]=[float(np.mean(light[cy-8:cy+8,x])) for x in (wx+width,wx+12)]
                if label=='open':
                    for xi in range(32,w-4,32):
                        assert np.min(light[cy-12:cy+12,xi-2:xi+3])>0,'zero-radiance seam'
            for label,vals in signals.items():
                ratios[label]=[round(v/max(o,1e-10),5) for v,o in zip(vals,signals['open'])]
            print('optical fixture',w,h,wx,signals,ratios,flush=True)
            cases.append(dict(viewport=[w,h],wallX=wx,signal=signals,relative=ratios))
            # Measure linear radiance without ambient, bloom, point lamps, history or display curves.
            for idx in range(2):
                assert signals['open'][idx]>0.005,'open room must receive emitter radiance'
                assert signals['open'][idx]>signals['crystal'][idx]>signals['ice'][idx]>signals['thin'][idx],('optical ordering',ratios)
                if opt.jfa:assert signals['thin'][idx]==signals['thick'][idx]==0.,('JFA thin wall leak',ratios)
                assert max(ratios['thin'][idx],ratios['thick'][idx])<.04,('solid thin wall leak',ratios)
        a=np.zeros((h,w,4),np.uint8);a[cy-2:cy+2,6:10,:3]=255
        m=texture(a);on=read(graph.render(m));deltex(m)
        a.fill(0);a[cy-2:cy+2,w-10:w-6,:3]=255;a[:,w//2,3]=255
        m=texture(a);moved=read(graph.render(m));deltex(m)
        old=float(moved[cy,8,0]);assert on[cy,8,0]>.05 and old<.004 and moved[cy,w-8,0]>.05,('history ghost',old)
        # Constant field has no physical gradients: compare boundary-centred pixels to adjacent probes.
        a[:,:,:3]=64;a[:,:,3]=0
        m=texture(a);uniform=read(graph.render(m))[:,:,0];deltex(m)
        seam=[]
        for axis,extent in [(0,h),(1,w)]:
            diffs=np.abs(np.diff(uniform,axis=axis));ys=slice(h//4,3*h//4);xs=slice(w//4,3*w//4)
            interior=diffs[ys,xs]
            boundary=np.array([i%8 in (0,7) for i in range(extent-1)])
            selected=interior[boundary[ys],:] if axis==0 else interior[:,boundary[xs]]
            seam.append(float(selected.max()/max(1.e-6,np.median(uniform[ys,xs]))))
        print('uniform interior relative seam jump, moved light old center',seam,old,flush=True)
        assert max(seam)<.12,('visible periodic seam',seam)
        cases.append(dict(viewport=[w,h],uniformInteriorRelativeSeamJump=seam,oldEmitterRadiance=old))
        graph.close()
    # Run a second full-sized viewport, including last incomplete probe at each padded edge.
    for w,h in [(426,240),(480,270)]:
        graph=Graph(w,h);a=np.zeros((h,w,4),np.uint8)
        a[h-42:h-32,w-38:w-10,:3]=[255,128,64]
        m=texture(a);opened=read(graph.render(m))[:,:,0];deltex(m)
        yy=h-17;a[yy,:,3]=255
        m=texture(a);closed=read(graph.render(m))[:,:,0];deltex(m)
        probes=[(w-18,yy+1),(w-18,h-1),(w-1,h-1)]
        for x,y in probes:
            if opt.jfa:assert closed[y,x]==0.,'padded JFA edge leak'
            assert opened[y,x]>.005 and closed[y,x]<opened[y,x]*.04,('padded lower-right edge',w,h,x,y,opened[y,x],closed[y,x])
        cases.append(dict(viewport=[w,h],paddedEdgeXY=probes,edgeOpen=[float(opened[y,x]) for x,y in probes],
                          edgeBlocked=[float(closed[y,x]) for x,y in probes]))
        graph.close()
    # With no analytic lamps or ambient, a strip excites every cascade. Far transport
    # should fade rather than filling both rooms, but not vanish at a cascade join.
    w,h=256,128;graph=Graph(w,h);a=np.zeros((h,w,4),np.uint8)
    a[:,16:24,:3]=[255,128,32];m=texture(a);L=read(graph.render(m))[:,:,0];deltex(m)
    distances=[8,24,48,80,128];signals=[float(L[48:80,23+x].mean()) for x in distances]
    assert all(v>0 and v<n for n,v in zip(signals,signals[1:])),('non-monotonic range decay',signals)
    assert signals[-1]/signals[0]<.21,('far fill dominates the room',signals)
    cases.append(dict(stripReceiverDistancePx=distances,linearRadiance=signals,
                      farToNear=signals[-1]/signals[0]))
    graph.close()
    # A landmark changes only its own ambient contribution, not transported or direct light.
    w,h=64,64
    zone=[32.,0.,64.,64.]
    m=texture(np.zeros((h,w,4),np.uint8))
    graph=Graph(w,h)
    radiance=read(graph.render(m,.06,zone=zone))[:,:,0]
    raw=target(w,h,R16,False)
    drawp('lighting',raw,{'u_lightMetaTex':m},u_ambient=.06,u_ambientZone=zone,u_ambientScale=.12,
          u_useLightBounds=1,u_lightBounds=[64.,64.,-1.,-1.])
    legacy=read(raw)[:,:,0]
    ratios=[float(img[24:40,40:50].mean()/img[24:40,12:22].mean()) for img in (radiance,legacy)]
    assert all(abs(r-.12)<.002 for r in ratios),('landmark ambient scaling is not spatial',ratios)
    cases.append(dict(landmarkAmbientInsideToOutside=dict(rc=ratios[0],legacy=ratios[1])))
    delfbo([raw]);graph.close();deltex(m)
    return cases
def scene_capture(folder):
    s=json.loads((folder/'scene.json').read_text())
    w,h=s['width'],s['height']
    assert s['biome']=='CRYSTAL_HALL' and s['fireballs'], 'must capture a live Crystal Hall fireball'
    def source(name):return tex(w,h,R8,bytearray((folder/name).read_bytes()))
    meta=source('meta.rgba');albedo=source('albedo.rgba')
    graph=Graph(w,h);graph.render(meta,s['ambient'],s);finish()
    times=[]
    for i in range(4):
        begin=time.perf_counter();rc=graph.render(meta,s['ambient'],s);finish()
        times.append(1000*(time.perf_counter()-begin))
    cw,ch=(w+1)//2,(h+1)//2
    raw=target(cw,ch,R16)
    hist=[target(cw,ch,R16) for _ in range(2)]
    for i in range(12):
        drawp('lighting',raw,{'u_lightMetaTex':meta},u_frameIndex=i,u_rayCount=24,u_ambient=s['ambient'],
              u_useLightBounds=1,u_lightBounds=s['bounds'],u_pointCount=s['pointCount'],
              **{'u_pointPos[0]':s['pointPos'],'u_pointColor[0]':s['pointColor']})
        drawp('denoise',hist[i%2],{'u_currentTex':raw[1],'u_historyTex':hist[1-i%2][1],'u_lightMetaTex':meta},u_historyValid=int(i>0))
    bloom=[target((w+i-1)//i,(h+i-1)//i,R16) for i in (2,4,8)]
    for source_i,i,mode,offset in [(meta,0,0,1.),(bloom[0][1],1,1,1.),(bloom[1][1],2,1,1.25),(bloom[2][1],1,2,1.25),(bloom[1][1],0,2,1.)]:
        drawp('bloom',bloom[i],{'u_srcTex':source_i},u_mode=mode,u_offset=offset)
    image=target(w,h,R8,False)
    bright=target((w+3)//4,(h+3)//4,R16)
    drawp('bloom',bright,{'u_srcTex':rc[1]},u_mode=3,u_offset=1.)
    bindings={'u_rcBloomTex':bright[1],'u_albedoTex':albedo,'u_lightMetaTex':meta,'u_lightTex':hist[1][1],'u_bloomTex':bloom[0][1],'u_rcTex':rc[1]}
    def capture(mode,split=.5):
        drawp('composite',image,bindings,u_debugMode=0,u_heatEnabled=1,u_time=s['tick']/60,u_backend=mode,u_split=split)
        return read(image,False)
    a,b,split=(capture(i) for i in (0,1,2));mid=w//2
    assert np.max(np.abs(a[:,:mid-2].astype(int)-split[:,:mid-2]))<=1 and np.max(np.abs(b[:,mid+2:].astype(int)-split[:,mid+2:]))<=1,'split does not match separate backends'
    split_errors={}
    for fraction in (.25,.50,.75):
        trial=split if fraction==.50 else capture(2,fraction)
        use_legacy=(np.arange(w)+.5)/w<fraction
        expected=np.where(use_legacy[None,:,None],a,b)
        error=int(np.max(np.abs(expected.astype(int)-trial.astype(int))))
        split_errors[str(fraction)]=error
        assert error<=1,('split boundary mismatch',fraction,error)
    assert np.mean(np.abs(a.astype(float)-b))>.25,'RC appears identical to legacy'
    overlay=Image.new('RGBA',(w,h));q=ImageDraw.Draw(overlay)
    for kind,color,*v in s['commands']:
        if color.startswith(('rgb(','rgba(')):
            vals=color[color.index('(')+1:-1].split(',')
            color=tuple(int(float(c)) for c in vals[:3])+(round(float(vals[3])*255) if len(vals)>3 else 255,)
        else:color=ImageColor.getcolor(color,'RGBA')
        if kind=='rect':
            x,y,sw,sh=v
            if sw>0 and sh>0:q.rectangle((round(x),round(y),max(round(x),round(x+sw)-1),max(round(y),round(y+sh)-1)),fill=color)
        elif kind=='polygon' and len(v)>2:q.polygon([tuple(p) for p in v],fill=color)
        elif kind=='ellipse':
            x,y,rx,ry=v;q.ellipse((x-rx,y-ry,x+rx,y+ry),outline=color)
    def with_entities(px):return Image.alpha_composite(Image.fromarray(px,'RGBA'),overlay).convert('RGB')
    png=with_entities(split).resize((w*2,h*2),Image.Resampling.NEAREST)
    # CSS chrome is drawn only after the raw production split has passed the 3 byte-exact tests.
    # This preview is 852 CSS pixels wide (2x nearest-neighbour logical viewport).
    controls=Image.new('RGBA',png.size); ink=(255,242,201,173); c=ImageDraw.Draw(controls)
    cx,cy=png.width//2,png.height//2
    c.line([(cx,0),(cx,png.height-1)],fill=ink,width=1)
    for sign in (-1,1):
        c.line([(cx+sign*5,cy-4),(cx+sign*9,cy),(cx+sign*5,cy+4)],fill=ink,width=1)
    png=Image.alpha_composite(png.convert('RGBA'),controls).convert('RGB')
    sheet=Image.new('RGB',(w*2,h*2+24),'#171c29');sheet.paste(png,(0,24))
    labels=ImageDraw.Draw(sheet);labels.text((8,5),'LEGACY',fill='#e5caa6');labels.text((w+8,5),'RADIANCE CASCADES',fill='#bcd9dd')
    sheet.save(opt.out/'04_rc_vs_legacy_split.png')
    with_entities(a).save(opt.out/'04a_legacy.png');with_entities(b).save(opt.out/'04b_rc.png')
    rcL=read(rc)[:,:,:3];assert np.isfinite(rcL).all()
    metrics=dict(viewport=[w,h],seed=s['seed'],depth=s['depth'],biome=s['biome'],tick=s['tick'],camera=[s['ox'],s['oy']],fireballs=s['fireballs'],
                 splitMaxByteError=split_errors,warmRCMs=times,medianRCMs=median(times),legacyVsRCMeanDisplayByteDiff=float(np.abs(a[:,:,:3].astype(float)-b[:,:,:3]).mean()),
                 rcFractionOver250AllChannels=float(np.mean((b[:,:,:3]>250).all(axis=2))),rcRadianceP95=np.percentile(rcL,95).item())
    print('scene metrics',metrics,flush=True)
    return metrics
report={'renderer':gl('GetString',C.c_char_p,U)(0x1F01).decode(),'api':'EGL/GLES 3; read back GPU fragment results, no browser','status':'measured'}
report['jfaAcceleration']=opt.jfa
if opt.tier2_wall:
    graph=Graph(125,89)
    samples=[]
    for x in (63,64,65):
        a=np.zeros((89,125,4),np.uint8)
        a[:,19:29,:3]=[255,134,52]
        t=texture(a);opened=read(graph.render(t))[36:52,x+1,0].mean();deltex(t)
        a[:,x,3]=255
        t=texture(a);blocked=read(graph.render(t))[36:52,x+1:x+12,0].max();deltex(t)
        assert opened>.005 and blocked==0.,(x,opened,blocked)
        samples.append(dict(wallX=x,openMean=float(opened),blockedMax=float(blocked)))
    graph.close()
    if opt.profile:
        expected={'ULTRA':(5,61440,49152),'HIGH':(5,61440,49152),'BALANCED':(5,46080,36864),'LOW':(3,12288,8192)}
        assert tuple(graph.work[k] for k in ('levels','traceFragments','mergeFragments'))==expected[opt.profile]
    report.update(tier=opt.profile or 2,probeScale=opt.boot_scale,samples=samples,relativeLeakage=0.,profile=opt.profile,work=graph.work)
    (opt.out/('rc-wall-'+opt.profile+'.json' if opt.profile else 'rc-tier2-wall.json')).write_text(json.dumps(report,indent=2)+'\n')
    print(report)
    raise SystemExit(0)
if opt.jfa:
    report['euclideanOracle']=exact_oracle(globals())
    report['sameSceneHybridVsDDA']=compare_tracing(globals())
if opt.only!='scene':report['fixtures']=diagnostics()
if opt.only!='fixture':
    with tempfile.TemporaryDirectory() as tmp:
        if not opt.scene:
            subprocess.run(['node',str(root/'scripts/capture-dungeon.cjs'),tmp,'MINI-6C-CRYSTAL','--crystal'],check=True,cwd=root)
        report['scene']=scene_capture(opt.scene or pathlib.Path(tmp)/'crystal')
(opt.out/('rc-'+(opt.only or 'verification')+'.json')).write_text(json.dumps(report,indent=2)+'\n')
