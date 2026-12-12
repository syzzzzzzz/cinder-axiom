#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_lightMetaTex;
out vec4 outPixel;
void main(){
    ivec2 q=ivec2(gl_FragCoord.xy);
    vec4 m=texelFetch(u_lightMetaTex,q,0);
    bool opaque=m.a>200.5/255.;
    bool occupied=any(greaterThan(m,vec4(0)));
    // RG: nearest opaque seed; BA: nearest opaque/interactive X on this scanline.
    outPixel=vec4(opaque?vec2(q):vec2(-1),opaque?float(q.x):-1.,occupied?float(q.x):-1.);
}
