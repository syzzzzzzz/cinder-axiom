#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_field;
uniform int u_level;
out vec4 outPixel;
void main(){
    int side=2<<u_level, count=side*side;
    ivec2 probe=ivec2(gl_FragCoord.xy);
    vec4 sum=vec4(0);
    for(int i=0;i<count;++i){
        sum+=texelFetch(u_field,probe*side+ivec2(i%side,i/side),0);
    }
    outPixel=sum/float(count);
}
