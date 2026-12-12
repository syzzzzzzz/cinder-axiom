#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_albedoTex;
uniform sampler2D u_lightMetaTex;
uniform sampler2D u_lightTex;
uniform sampler2D u_bloomTex;
uniform sampler2D u_scienceTex;
uniform sampler2D u_rcTex;
uniform sampler2D u_rcBloomTex,u_caustics;
uniform int u_hasCaustics, u_sdfAvailable;
uniform sampler2D u_sdfTex;
uniform int u_backend; // 0 stochastic, 1 RC, 2 left stochastic / right RC
uniform float u_split;
uniform int u_debugMode; // 0 final, 1 light, 2 albedo, 3 IR, 4 flow overlay
uniform int u_skipBloom;
uniform int u_heatEnabled, u_ssrSteps;
uniform float u_time;
uniform int u_postTier,u_gradeBiome;
// Top-left scene UV, radius / scene height, amplitude [0..1].
uniform vec4 u_shock;
in vec2 v_uv;
out vec4 outPixel;
float peak(vec3 v){return max(v.r,max(v.g,v.b));}
vec3 aces(vec3 x){
    x=max(x,vec3(0.0));
    return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);
}
float hotAt(ivec2 p,ivec2 sz) {
    vec3 e=texelFetch(u_lightMetaTex,clamp(p,ivec2(0),sz-1),0).rgb;
    return e.r*smoothstep(0.15,0.52,e.r-max(e.g,e.b));
}
vec3 lightAt(vec2 uv) {
    if (u_backend==1 || (u_backend==2 && v_uv.x>=u_split)) return texture(u_rcTex,uv).rgb;
    return texture(u_lightTex,uv).rgb*4.0;
}
// Optical-density bytes 44/88/249 distinguish WATER, OIL and opaque MERCURY in light metadata.
int medium(ivec2 p,ivec2 n){
    if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,n)))return -1;
    return int(round(texelFetch(u_lightMetaTex,p,0).a*255.));
}
float fillAt(ivec2 p,ivec2 n,int id){return medium(p,n)==id?1.:0.;}
vec3 surfaceReflection(ivec2 p,ivec2 n,int id,vec3 under){
    int depth=0;
    ivec2 s=p;
    // Only exposed menisci reflect. A sealed pipe or deep fluid stays unchanged.
    for(int k=0;k<24;k++){
        s=p-ivec2(0,k+1);
        int above=medium(s,n);
        if(above!=id){if(above<0||above>24)return under;break;}
        depth++;
        if(depth>=u_ssrSteps)return under;
    }
    ivec2 rim=s+ivec2(0,1);
    float dx=fillAt(rim+ivec2(1,0),n,id)-fillAt(rim-ivec2(1,0),n,id)
            +fillAt(s+ivec2(1,0),n,id)-fillAt(s-ivec2(1,0),n,id);
    float dy=fillAt(rim+ivec2(0,1),n,id)-fillAt(s,n,id);
    float phase=float(p.x)*.17+float(rim.y)*.053;
    float wave=.075*sin(phase+u_time*2.1)+.035*sin(phase*1.91-u_time*1.37);
    vec2 normal=normalize(vec2(clamp(-dx*.35+wave,-.55,.55),-max(.6,dy)));
    vec2 ray=reflect(vec2(0.,1.),normal);
    int reach=min(u_ssrSteps,2+depth*2);
    ivec2 q=s;
    // Unit steps, conservative corner test; do not reflect emitters behind solid scenery.
    for(int i=1;i<=24;i++){
        if(i>reach)break;
        ivec2 next=ivec2(floor(vec2(s)+.5+float(i)*ray));
        int a=medium(next,n);
        if(a<0)return under;
        if(next.x!=q.x&&next.y!=q.y){
            ivec2 xFace=ivec2(next.x,q.y),yFace=ivec2(q.x,next.y);
            if(medium(xFace,n)>200){q=xFace;break;}
            if(medium(yFace,n)>200){q=yFace;break;}
        }
        q=next;
        if(a>200)break;
    }
    vec2 uv=(vec2(q)+.5)/vec2(n);
    vec3 lamp=lightAt(vec2(uv.x,1.-uv.y));
    vec3 pigment=texelFetch(u_albedoTex,q,0).rgb;
    vec3 emission=texelFetch(u_lightMetaTex,q,0).rgb;
    vec3 reflected=pow(pigment,vec3(1.76))*lamp+.84*emission;
    float weight=(id==249?.88:id==88?.51:.36)*exp(-float(depth)*.047);
    vec3 tint=id==249?vec3(.96,.985,1.):id==88?vec3(1.,.78,.58):vec3(.72,.88,1.);
    float glint=depth==0?.075*(.5+.5*sin(phase*1.6+u_time)):0.;
    return mix(under,reflected*tint,weight)+glint*min(lamp,vec3(1.));
}
// AgX-inspired log exposure and sigmoid, not the calibrated OCIO transform.
// One gain for all three components preserves hue through the shoulder.
vec3 filmic(vec3 linear){
    vec3 c=max(linear,vec3(0.));
    float y=dot(c,vec3(.2126,.7152,.0722));
    float key=mix(y,peak(c),.74);
    float ev=log2(1.+key*20.);
    float t=min(1.,ev/log2(121.));
    float tone=t*t*(3.-2.*t);
    vec3 shoulder=c*(tone/max(key,1.e-7));
    shoulder/=max(1.,peak(shoulder));
    return mix(shoulder,vec3(1.),smoothstep(2.8,10.,key));
}
vec3 grade(vec3 c){
    vec3 gain=vec3(1.);
    if(u_gradeBiome==1)gain=vec3(1.13,1.01,.86);
    if(u_gradeBiome==2)gain=vec3(.83,1.09,1.15);
    if(u_gradeBiome==3)gain=vec3(.91,1.17,.88);
    if(u_gradeBiome==4)gain=vec3(1.24,.92,.82);
    if(u_gradeBiome==5)gain=vec3(.88,1.03,1.24);
    if(u_gradeBiome==6)gain=vec3(1.13,.88,1.21);
    return c*mix(gain,vec3(1.),smoothstep(.4,2.,peak(c)));
}
// Only sample adjacent unobstructed texels; reject diagonals past a solid corner.
bool openFace(ivec2 p,ivec2 stepPx,ivec2 n){
    int a=medium(p+stepPx,n);
    if(a<0||a>200)return false;
    if(stepPx.x==0||stepPx.y==0)return true;
    return medium(p+ivec2(stepPx.x,0),n)<=200&&medium(p+ivec2(0,stepPx.y),n)<=200;
}
vec3 fringeTap(ivec2 q,ivec2 n){
    vec2 uv=(vec2(q)+.5)/vec2(n);
    vec3 pigment=texelFetch(u_albedoTex,q,0).rgb;
    vec4 m=texelFetch(u_lightMetaTex,q,0);
    float backing=1.-smoothstep(0.,.16,m.a);
    vec3 tint=pow(pigment,vec3(mix(2.,1.76,backing)))+.028*(1.-m.a);
    return tint*lightAt(vec2(uv.x,1.-uv.y))+m.rgb*vec3(.79,.72,.64);
}
vec3 disperse(vec3 c,ivec2 p,ivec2 n,int id,float burst,vec2 axis,float ring){
    bool facet=id==28||id==75;
    if(!facet&&burst<=0.&&ring<=0.)return c;
    if(ring<=0.){
        float dx=fillAt(p-ivec2(1,0),n,id)-fillAt(p+ivec2(1,0),n,id);
        float dy=fillAt(p-ivec2(0,1),n,id)-fillAt(p+ivec2(0,1),n,id);
        axis=(dx==0.&&dy==0.)?vec2(1.,0.):vec2(dx,dy);
    }
    ivec2 off=ivec2(round(axis));
    float weight=max(ring,max(.32*burst,facet?(id==28?.36:.23):0.));
    if(openFace(p,off,n))c.r=mix(c.r,fringeTap(p+off,n).r,weight);
    if(openFace(p,-off,n))c.b=mix(c.b,fringeTap(p-off,n).b,weight);
    return c;
}
// Two advected ridges, driven by received light only (no ambient emission).
float causticNet(vec2 p){
    float u=p.x*.19+.66*sin(.22*p.y+u_time);
    float v=p.y*.28+.78*sin(.18*p.x-u_time*.82);
    float fold=sin(u+v+u_time*.61)+sin(u-v-u_time*.77);
    if(u_postTier==1)fold+=.56*sin(v*1.81+u*.74+u_time*.56);
    return 1.-smoothstep(.025,.24,abs(fold));
}
void main() {
    ivec2 dims=textureSize(u_albedoTex,0);
    ivec2 p=clamp(ivec2(vec2(v_uv.x,1.0-v_uv.y)*vec2(dims)),ivec2(0),dims-1);
    ivec2 fieldPixel=p;
    if(u_debugMode==6){
        float d=texelFetch(u_sdfTex,p,0).r;
        vec3 c=mix(vec3(.09,.23,.38),vec3(.63,.85,.69),clamp(d/64.,0.,1.));
        c*=mix(.63,1.,smoothstep(0.,1.,mod(d,8.)));
        if(d<.5)c=vec3(.035,.046,.072);
        outPixel=vec4(u_sdfAvailable!=0?c:vec3(.08),1.);
        return;
    }
    if(u_debugMode==3 || u_debugMode==5){outPixel=texelFetch(u_scienceTex,p,0);return;}
    vec4 m=texelFetch(u_lightMetaTex,p,0);
    if(u_debugMode==2){outPixel=vec4(texelFetch(u_albedoTex,p,0).rgb,1);return;}
    if(u_debugMode==1){
        vec3 light=lightAt(v_uv);
        outPixel=vec4(pow(aces(light),vec3(1.0/2.2)),1);return;
    }
    if(u_heatEnabled!=0 && m.a<0.90){
        // Scene y increases down: hot cells below typically disturb air above
        // them. A smaller above contribution covers an overhead burning ledge.
        float heat=0.0;
        for(int j=1;j<=4;++j){
            int dy=j*j;
            heat=max(heat,hotAt(p+ivec2(0,dy),dims)*(1.03-float(j)*0.09));
            if(j<3)heat=max(heat,hotAt(p-ivec2(0,dy),dims)*0.60);
        }
        float wobble=0.78*sin(float(p.y)*0.49+u_time*7.0)
                   +0.22*sin(float(p.x+p.y)*0.21-u_time*4.0);
        p=clamp(p+ivec2(int(round(wobble*heat*0.86)),0),ivec2(0),dims-1);
        m=texelFetch(u_lightMetaTex,p,0);
    }
    bool optics=u_debugMode==0&&(u_postTier==1||u_postTier==2);
    float ring=0.;
    vec2 axis=vec2(0.);
    if(optics&&u_shock.w>0.&&m.a<.78){
        vec2 delta=vec2(p)+.5-u_shock.xy*vec2(dims);
        float d=length(delta);
        float band=abs(d-u_shock.z*float(dims.y));
        ring=clamp(u_shock.w,0.,1.)*(1.-smoothstep(.4,4.2,band));
        if(ring>0.&&d>.1){
            axis=delta/d;
            ivec2 stride=ivec2(round(axis));
            if(ring>.28&&openFace(p,stride,dims)){
                p+=stride;
                if(u_postTier==1&&ring>.79&&openFace(p,stride,dims))p+=stride;
                m=texelFetch(u_lightMetaTex,p,0);
            }
        }
    }
    vec2 gameUV=(vec2(p)+0.5)/vec2(dims);
    vec2 screen=vec2(gameUV.x,1.0-gameUV.y);
    vec3 base=texelFetch(u_albedoTex,p,0).rgb;
    vec3 light=lightAt(screen);
    vec3 halo=u_skipBloom!=0?vec3(0):texture(u_bloomTex,screen).rgb;
    if(u_skipBloom==0 && (u_backend==1 || (u_backend==2 && v_uv.x>=u_split)))
        halo+=0.12*texture(u_rcBloomTex,screen).rgb;
    float chroma=peak(light)-min(light.r,min(light.g,light.b));
    // Lens glow is visible in air but cannot fill an unlit chamber simply
    // because a bright lava pool is a few pixels away behind a wall.
    float haloGate=max(smoothstep(0.015,0.45,chroma),smoothstep(0.04,0.40,peak(m.rgb)));
    haloGate=mix(haloGate,haloGate*0.23,m.a);
    // Decode dark background pigments a little more gently; do not add
    // constant grey to black pixels or a white rim to low-opacity glass.
    float backing=1.0-smoothstep(.0,.16,m.a);
    vec3 color=pow(base,vec3(mix(2.0,1.76,backing)))*light
              + 0.028*(1.0-m.a)*light
              + m.rgb*vec3(0.79,0.72,0.64)
              + halo*(0.39*haloGate);
    if(u_hasCaustics!=0 && (u_backend==1 || (u_backend==2 && v_uv.x>=u_split))){
        float flux=texture(u_caustics,gameUV).r;
        color+=vec3(.95,.58,.21)*flux*(.12+1.1*flux);
    }
    int id=int(round(m.a*255.));
    if(u_debugMode==0&&u_ssrSteps>0&&(id==44||id==88||id==249))
        color=surfaceReflection(p,dims,id,color);
    if(optics&&id<=200){
        if(id==44){
            float gain=u_postTier==1?.27:.15;
            color+=light*vec3(.24,.78,1.)*causticNet(vec2(p))*gain;
        }
        if(u_postTier==1){
            float burst=id<=24?smoothstep(.72,.98,peak(m.rgb)):0.;
            color=disperse(color,p,dims,id,burst,axis,ring*.64);
        }
    }
    vec3 mapped=u_postTier>0&&u_debugMode==0?filmic(grade(color)):aces(color);
    vec3 display=pow(mapped,vec3(1.0/2.2));
    if(u_debugMode==4){
        vec4 field=texelFetch(u_scienceTex,fieldPixel,0);
        display=mix(display,field.rgb,field.a);
    }
    outPixel=vec4(display,1.0);
}
