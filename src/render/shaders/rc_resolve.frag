#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_meta,u_field; // field: pre-integrated probe texture
uniform float u_probeScale;
uniform int u_level,u_pointCount,u_debug;
uniform float u_ambient, u_ambientScale;
uniform vec4 u_ambientZone;
uniform vec4 u_pointPos[16],u_pointColor[16];
layout(location=0) out vec4 outPixel;
layout(location=1) out vec4 physicalIrradiance;
bool solid(ivec2 q){return texelFetch(u_meta,q,0).a>200.5/255.;}
float transmission(vec2 start,vec2 end){
    vec2 delta=end-start;
    float lengthPx=length(delta);
    ivec2 q=ivec2(floor(start)), target=ivec2(floor(end)), s=ivec2(sign(delta));
    vec2 inv=1./max(abs(delta),vec2(1.e-12));
    vec2 next=abs(vec2(q)+step(vec2(0),delta)-start)*inv;
    if(s.x==0)next.x=1.e20;if(s.y==0)next.y=1.e20;
    float density=0.,t=0.;
    // Only the receiver's and emitter's own cells can be ignored.
    ivec2 span=abs(target-q);
    int budget=min(144,1+span.x+span.y);
    for(int i=0;i<budget;i++){
        if(all(equal(q,target)))return exp(-.30*density);
        float until=min(next.x,next.y);
        if(i>0){
            float a=texelFetch(u_meta,q,0).a;
            if(a>200.5/255.)return 0.;
            density+=a*(until-t)*lengthPx;
        }
        bool cx=next.x<=next.y+.000001,cy=next.y<=next.x+.000001;
        if(cx&&cy&&(solid(q+ivec2(s.x,0))||solid(q+ivec2(0,s.y))))return 0.;
        if(cx){q.x+=s.x;next.x+=inv.x;}
        if(cy){q.y+=s.y;next.y+=inv.y;}
        t=until;
    }
    return 0.;
}
void main(){
    float scale=u_probeScale>0.?u_probeScale:1.;
    ivec2 n=textureSize(u_meta,0);
    vec2 pos=vec2(gl_FragCoord.x,float(n.y)-gl_FragCoord.y);
    vec4 local=texelFetch(u_meta,ivec2(pos),0);
    int spacing=2<<u_level;
    vec2 f=(pos-.5)*scale/float(spacing)-.5, w=fract(f);
    vec3 flux=vec3(0);
    for(int j=0;j<2;j++)for(int i=0;i<2;i++){
        ivec2 q=clamp(ivec2(floor(f))+ivec2(i,j),ivec2(0),(ivec2(ceil(vec2(n)*scale))-1)/spacing);
        vec2 c=min((vec2(q)+.5)*float(spacing)/scale+.5,vec2(n)-.5);
        vec3 val=texelFetch(u_field,q,0).rgb;
        if(max(val.r,max(val.g,val.b))>0.)flux+=val*transmission(pos,c)*
            (i==0?1.-w.x:w.x)*(j==0?1.-w.y:w.y);
    }
    physicalIrradiance=vec4(0);
    if(u_debug!=0){outPixel=vec4(flux*4.,1.);return;}
    bool inZone=all(greaterThanEqual(pos,u_ambientZone.xy))&&all(lessThan(pos,u_ambientZone.zw));
    float ambientValue=u_ambient*(inZone?u_ambientScale:1.);
    float daylight=smoothstep(.065,.115,ambientValue);
    vec3 ambient=vec3(.69,.83,1.)*ambientValue+daylight*vec3(.17,.18,.20);
    if(local.a<.01)ambient+=daylight*vec3(.07,.085,.11);
    vec3 direct=vec3(0);
    for(int k=0;k<16;k++){
        if(k>=u_pointCount)break;
        vec3 lamp=u_pointPos[k].xyz;
        float d=distance(lamp.xy,pos)/lamp.z;
        if(d>=1.)continue;
        direct+=u_pointColor[k].rgb*(2.15*transmission(pos,lamp.xy)*
            (1.-smoothstep(.06,1.,d))/(1.+1.4*d));
    }
    // History must not feed ambient, local emission or the artistic 1.58 display gain back in.
    physicalIrradiance=vec4(clamp(flux+direct,0.,4.),1.);
    outPixel=vec4(clamp(ambient+direct+1.58*flux+.52*local.rgb,0.,4.),local.a);
}
