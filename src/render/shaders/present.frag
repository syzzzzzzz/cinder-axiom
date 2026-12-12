#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_srcTex;
in vec2 v_uv;
out vec4 outPixel;
void main() {
    ivec2 dims=textureSize(u_srcTex,0);
    outPixel=vec4(texelFetch(u_srcTex,clamp(ivec2(v_uv*vec2(dims)),ivec2(0),dims-1),0).rgb,1.0);
}
