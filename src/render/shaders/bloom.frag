#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_srcTex;
uniform int u_mode;  // 0: emissive extraction, 1: downsample, 2: upsample, 3: RC HDR bright-pass
uniform float u_offset;
in vec2 v_uv;
out vec4 outPixel;
vec3 tap(vec2 off) { return texture(u_srcTex,v_uv+off).rgb; }
void main() {
    ivec2 dims=textureSize(u_srcTex,0);
    if(u_mode==0){
        // Never lose a lone 1-pixel ember during the first 2x reduction.
        ivec2 base=ivec2(floor(vec2(v_uv.x,1.0-v_uv.y)*vec2(dims)-vec2(0.5)));
        vec3 hi=vec3(0.0),avg=vec3(0.0);
        for(int y=0;y<2;++y)for(int x=0;x<2;++x){
            vec3 e=texelFetch(u_srcTex,clamp(base+ivec2(x,y),ivec2(0),dims-1),0).rgb;
            float b=max(e.r,max(e.g,e.b));
            vec3 bright=e*smoothstep(0.055,0.34,b);
            hi=max(hi,bright);avg+=bright;
        }
        outPixel=vec4(mix(avg*0.25,hi,0.46),1.0);
        return;
    }
    vec2 h=vec2(max(u_offset,0.5))/vec2(dims);
    if(u_mode==3){
        // Quarter-size Kawase bright pass, separate from legacy. Thresholded
        // linear HDR prevents ambient light from blooming into the whole room.
        vec3 hdr=(4.0*tap(vec2(0))+tap(-h)+tap(h)+tap(vec2(-h.x,h.y))+tap(vec2(h.x,-h.y)))*0.125;
        float p=max(hdr.r,max(hdr.g,hdr.b));
        outPixel=vec4(hdr*(max(p-1.0,0.0)/max(p,0.001)),1.0);return;
    }
    vec3 v;
    if(u_mode==1){
        v=(4.0*tap(vec2(0)) + tap(vec2(-h.x,-h.y)) + tap(vec2(h.x,-h.y))
                             + tap(vec2(-h.x,h.y)) + tap(h))*0.125;
    }else{
        v=(tap(vec2(-2.0*h.x,0)) + tap(vec2(2.0*h.x,0))
         + tap(vec2(0,-2.0*h.y)) + tap(vec2(0,2.0*h.y))
         + 2.0*(tap(-h)+tap(h)+tap(vec2(-h.x,h.y))+tap(vec2(h.x,-h.y))))/12.0;
    }
    outPixel=vec4(v,1.0);
}
