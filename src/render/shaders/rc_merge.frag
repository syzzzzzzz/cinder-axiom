#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_meta,u_near,u_far;
uniform float u_probeScale;
uniform int u_level;
uniform float u_boundary;
out vec4 outPixel;
const float TAU=6.28318530718;
bool solid(ivec2 q,ivec2 n){return all(greaterThanEqual(q,ivec2(0)))&&all(lessThan(q,n))&&texelFetch(u_meta,q,0).a>200.5/255.;}
bool visible(vec2 from,vec2 to,ivec2 n){
    // Parallel transport between ray endpoints must not cross an opaque barrier.
    // This tests visibility only, not another radiometric interval.
    vec2 delta=to-from;
    ivec2 q=ivec2(floor(from)), target=ivec2(floor(to)),s=ivec2(sign(delta));
    vec2 inv=1./max(abs(delta),vec2(1.e-12));
    vec2 next=abs(vec2(q)+step(vec2(0),delta)-from)*inv;
    if(s.x==0)next.x=1.e20;if(s.y==0)next.y=1.e20;
    ivec2 span=abs(target-q);
    int budget=min(64,1+span.x+span.y);
    for(int i=0;i<budget;i++){
        if(solid(q,n))return false;
        if(all(equal(q,target)))return true;
        bool cx=next.x<=next.y+.000001,cy=next.y<=next.x+.000001;
        if(cx&&cy&&(solid(q+ivec2(s.x,0),n)||solid(q+ivec2(0,s.y),n)))return false;
        if(cx){q.x+=s.x;next.x+=inv.x;}
        if(cy){q.y+=s.y;next.y+=inv.y;}
    }
    return false;
}
void main(){
    float scale=u_probeScale>0.?u_probeScale:1.;
    ivec2 a=ivec2(gl_FragCoord.xy), n=textureSize(u_meta,0);
    vec4 nearL=texelFetch(u_near,a,0);
    if(nearL.a<.002){outPixel=nearL;return;}
    int p=2<<u_level, pp=p*2;
    ivec2 probe=a/p, slot=a-probe*p;
    int ray=slot.x+slot.y*p;
    vec2 pos=min((vec2(probe)+.5)*float(p)/scale+.5,vec2(n)-.5);
    float angle=TAU*(float(ray)+.5)/float(p*p);
    vec2 seam=pos+vec2(cos(angle),sin(angle))*u_boundary;
    // The rectangular view is convex: once a segment exits, its forward
    // continuation cannot see another texel. Do not smear in a clamped parent.
    if(any(lessThan(seam,vec2(0)))||any(greaterThanEqual(seam,vec2(n)))){outPixel=nearL;return;}
    vec2 f=(pos-.5)*scale/float(pp)-.5;
    ivec2 base=ivec2(floor(f)), maxProbe=(ivec2(ceil(vec2(n)*scale))-1)/pp;
    vec2 w=fract(f);
    vec4 farL=vec4(0);
    vec2 offsets[4];
    for(int k=0;k<4;k++){
        float b=TAU*(float(ray*4+k)+.5)/float(pp*pp);
        offsets[k]=vec2(cos(b),sin(b))*u_boundary;
    }
    for(int j=0;j<2;j++)for(int i=0;i<2;i++){
        ivec2 parent=clamp(base+ivec2(i,j),ivec2(0),maxProbe);
        vec2 pp0=min((vec2(parent)+.5)*float(pp)/scale+.5,vec2(n)-.5);
        float weight=(i==0?1.-w.x:w.x)*(j==0?1.-w.y:w.y)*.25;
        for(int k=0;k<4;k++){
            int r=ray*4+k;
            vec4 v=texelFetch(u_far,parent*pp+ivec2(r%pp,r/pp),0);
            if(max(v.r,max(v.g,v.b))>.0001){
                vec2 join=pp0+offsets[k];
                if(!visible(seam,join,n))v=vec4(0);
            }
            farL+=weight*v;
        }
    }
    outPixel=vec4(nearL.rgb+nearL.a*farL.rgb,nearL.a*farL.a);
}
