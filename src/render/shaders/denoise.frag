#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_currentTex;
uniform sampler2D u_historyTex;
uniform sampler2D u_lightMetaTex;
uniform int u_historyValid;
in vec2 v_uv;
out vec4 outPixel;

float midOpacity(vec2 uv) {
    ivec2 dims=textureSize(u_lightMetaTex,0);
    return texelFetch(u_lightMetaTex,clamp(ivec2(vec2(uv.x,1.0-uv.y)*vec2(dims)),ivec2(0),dims-1),0).a;
}
void main() {
    ivec2 dims=textureSize(u_currentTex,0);
    ivec2 p=clamp(ivec2(v_uv*vec2(dims)),ivec2(0),dims-1);
    vec4 cur=texelFetch(u_currentTex,p,0);
    vec3 sum=vec3(0.0),lo=cur.rgb,hi=cur.rgb;
    float total=0.0;
    for(int dy=-1;dy<=1;++dy) for(int dx=-1;dx<=1;++dx) {
        ivec2 q=clamp(p+ivec2(dx,dy),ivec2(0),dims-1);
        vec4 n=texelFetch(u_currentTex,q,0);
        if((cur.a>0.95)!=(n.a>0.95))continue;
        if(cur.a<0.95 && (dx!=0 || dy!=0)) {
            vec2 between=(vec2(p+q)*0.5+0.5)/vec2(dims);
            if(midOpacity(between)>0.95)continue;
        }
        float w = float((dx==0?2:1)*(dy==0?2:1)) / (1.0+12.0*abs(cur.a-n.a));
        sum+=n.rgb*w;total+=w;lo=min(lo,n.rgb);hi=max(hi,n.rgb);
    }
    vec3 spatial=sum/max(1.0,total);
    if(u_historyValid!=0){
        vec4 history=texelFetch(u_historyTex,p,0);
        float mismatch=max(max(abs(history.r-spatial.r),abs(history.g-spatial.g)),abs(history.b-spatial.b));
        float retain=(1.0-smoothstep(0.04,0.24,mismatch))*0.70;
        if(abs(history.a-cur.a)>0.09)retain=0.0;
        // Bound afterglow in cells whose emitter or wall just disappeared.
        spatial=mix(spatial,clamp(history.rgb,lo-0.012,hi+0.012),retain);
    }
    outPixel=vec4(spatial,cur.a);
}
