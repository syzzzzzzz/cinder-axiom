#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_srcTex;
uniform int u_mode;  // 0: emissive extraction, 1: downsample, 2: upsample, 3: RC HDR bright-pass
uniform float u_offset;
uniform int u_postTier;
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
            if(u_postTier>0){
                float sat=(b-min(e.r,min(e.g,e.b)))/max(b,.001);
                bright=e*smoothstep(.28,.83,b)*(.74+.66*sat);
                // Select the brightest whole sample, never a white RGB component union.
                if(max(bright.r,max(bright.g,bright.b))>max(hi.r,max(hi.g,hi.b)))hi=bright;
            }else hi=max(hi,bright);
            avg+=bright;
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
        if(u_postTier>0){
            float sat=(p-min(hdr.r,min(hdr.g,hdr.b)))/max(p,.001);
            float knee=mix(1.65,.85,sat);
            outPixel=vec4(hdr*(max(p-knee,0.)/max(p,.001)),1.);
            return;
        }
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
