#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D u_legacy, u_rc;
uniform vec2 u_uv[5];
uniform int u_backend;
uniform float u_split;
out vec4 outPixel;
void main(){
    int pixel=int(gl_FragCoord.x);
    vec2 uv=u_uv[pixel/2];
    bool useRC=u_backend==1 || (u_backend==2 && uv.x>=u_split);
    // Resolve attachment 1: linear incoming flux, not tonemapped light or locally emitted glow.
    ivec2 size=textureSize(u_rc,0);
    vec3 rgb=useRC?texelFetch(u_rc,clamp(ivec2(uv*vec2(size)),ivec2(0),size-1),0).rgb:
        4.*texture(u_legacy,uv).rgb;
    vec4 linear=vec4(rgb,dot(rgb,vec3(.2126,.7152,.0722)));
    vec4 q=floor(clamp(linear,0.,4.)*(65535./4.)+.5);
    outPixel=(pixel%2==0?floor(q/256.):mod(q,256.))/255.;
}
