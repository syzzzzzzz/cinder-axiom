#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D u_incident;
uniform ivec2 u_pixel[32];
out vec4 packedDose;
void main(){
    // Exactly one texel at the receiver, never a filtered neighbor across a one-pixel wall.
    vec3 incoming=texelFetch(u_incident,u_pixel[int(gl_FragCoord.x)],0).rgb;
    float energy=clamp(dot(incoming,vec3(.2126,.7152,.0722)),0.,4.);
    float code=floor(energy*(65535./4.)+.5);
    packedDose=vec4(floor(code/256.)/255.,mod(code,256.)/255.,0.,1.);
}
