#!/usr/bin/env python3
"""Optional Linux GL ES 3 smoke test via Mesa/EGL. No browser/profile or network needed."""
import ctypes as C
import os
import pathlib

os.environ.setdefault('EGL_PLATFORM','surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
os.environ.setdefault('MESA_SHADER_CACHE_DISABLE','true')
E=C.CDLL('libEGL.so.1');G=C.CDLL('libGLESv2.so.2')
I,U,F,P=C.c_int,C.c_uint,C.c_float,C.c_void_p
W,H=480,270
def bind(lib,name,result,*args):
    fn=getattr(lib,name); fn.restype=result; fn.argtypes=args; return fn
def egl(name,result,*args): return bind(E,'egl'+name,result,*args)
def gl(name,result,*args): return bind(G,'gl'+name,result,*args)

d=egl('GetDisplay',P,P)(None)
assert egl('Initialize',U,P,P,P)(d,None,None),'EGL unavailable'
assert egl('BindAPI',U,U)(0x30A0)
cfg=P();num=I()
attrs=(I*15)(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,0,0x3038)
assert egl('ChooseConfig',U,P,P,P,I,P)(d,attrs,C.byref(cfg),1,C.byref(num)) and num.value
pbuf=(I*5)(0x3057,W,0x3056,H,0x3038)
surface=egl('CreatePbufferSurface',P,P,P,P)(d,cfg,pbuf)
ctx=egl('CreateContext',P,P,P,P,P)(d,cfg,None,(I*3)(0x3098,3,0x3038))
assert egl('MakeCurrent',U,P,P,P,P)(d,surface,surface,ctx)

shader_dir=pathlib.Path(__file__).resolve().parent.parent/'src/render/shaders'
def check(handle,parameter,program=False):
    ok=I();length=I();base='Program' if program else 'Shader'
    gl('Get'+base+'iv',None,U,U,P)(handle,parameter,C.byref(ok))
    if not ok.value:
        gl('Get'+base+'iv',None,U,U,P)(handle,0x8B84,C.byref(length))
        info=C.create_string_buffer(max(1,length.value))
        gl('Get'+base+'InfoLog',None,U,I,P,P)(handle,len(info),None,info)
        raise RuntimeError(info.value.decode())
def shader(path,kind):
    handle=gl('CreateShader',U,U)(kind)
    data=C.c_char_p(path.read_bytes())
    gl('ShaderSource',None,U,I,P,P)(handle,1,C.byref(data),None)
    gl('CompileShader',None,U)(handle);check(handle,0x8B81)
    return handle

vert=shader(shader_dir/'fullscreen.vert',0x8B31)
def program(name):
    p=gl('CreateProgram',U)()
    gl('AttachShader',None,U,U)(p,vert)
    gl('AttachShader',None,U,U)(p,shader(shader_dir/(name+'.frag'),0x8B30))
    gl('LinkProgram',None,U)(p);check(p,0x8B82,True)
    return p
programs={key:program(key) for key in ('lighting','denoise','bloom','composite','present')}
vao=U();gl('GenVertexArrays',None,I,P)(1,C.byref(vao));gl('BindVertexArray',None,U)(vao.value)
TEX=0x0DE1;FB=0x8D40;R8=0x8058;R16=0x881A
def tex(w,h,fmt,data=None,linear=False):
    t=U();gl('GenTextures',None,I,P)(1,C.byref(t));gl('BindTexture',None,U,U)(TEX,t.value)
    pf=gl('TexParameteri',None,U,U,I);sampling=0x2601 if linear else 0x2600
    for k,v in [(0x2800,sampling),(0x2801,sampling),(0x2802,0x812F),(0x2803,0x812F)]:pf(TEX,k,v)
    gl('TexStorage2D',None,U,I,U,I,I)(TEX,1,fmt,w,h)
    if data is not None:
        buffer=(C.c_ubyte*len(data)).from_buffer(data)
        gl('TexSubImage2D',None,U,I,I,I,I,I,U,U,P)(TEX,0,0,0,w,h,0x1908,0x1401,buffer)
    return t.value
def target(w,h,fmt,linear=True):
    t=tex(w,h,fmt,linear=linear);f=U()
    gl('GenFramebuffers',None,I,P)(1,C.byref(f));gl('BindFramebuffer',None,U,U)(FB,f.value)
    gl('FramebufferTexture2D',None,U,U,U,U,I)(FB,0x8CE0,TEX,t,0)
    assert gl('CheckFramebufferStatus',U,U)(FB)==0x8CD5,'incomplete FBO'
    return (f.value,t,w,h)
def draw(name,out,textures,**uniforms):
    p=programs[name];f,_,w,h=out
    gl('BindFramebuffer',None,U,U)(FB,f);gl('Viewport',None,I,I,I,I)(0,0,w,h)
    gl('UseProgram',None,U)(p);loc=gl('GetUniformLocation',I,U,C.c_char_p)
    for i,(name,t) in enumerate(textures.items()):
        gl('ActiveTexture',None,U)(0x84C0+i);gl('BindTexture',None,U,U)(TEX,t)
        gl('Uniform1i',None,I,I)(loc(p,name.encode()),i)
    for name,v in uniforms.items():
        i=loc(p,name.encode())
        if isinstance(v,tuple):gl('Uniform4f',None,I,F,F,F,F)(i,*v)
        elif isinstance(v,int):gl('Uniform1i',None,I,I)(i,v)
        else:gl('Uniform1f',None,I,F)(i,v)
    gl('DrawArrays',None,U,I,I)(4,0,3)
    assert gl('GetError',U)()==0
def rgba(x,y):
    b=(C.c_ubyte*4)()
    gl('ReadPixels',None,I,I,I,I,U,U,P)(x,H-1-y,1,1,0x1908,0x1401,b)
    return tuple(b)
