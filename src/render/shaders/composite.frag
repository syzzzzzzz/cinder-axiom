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
    vec3 display=pow(aces(color),vec3(1.0/2.2));
    if(u_debugMode==4){
        vec4 field=texelFetch(u_scienceTex,fieldPixel,0);
        display=mix(display,field.rgb,field.a);
    }
    outPixel=vec4(display,1.0);
}
