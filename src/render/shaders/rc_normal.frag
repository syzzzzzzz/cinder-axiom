#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_meta;
out vec4 outInterface;
int mediumCode(ivec2 q,ivec2 n){
    if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,n)))return 100;
    int a=int(floor(texelFetch(u_meta,q,0).a*255.+.5));
    return a==44?133:(a==75?131:(a==28?155:100));
}
float indexOfMedium(ivec2 q,ivec2 n){return float(mediumCode(q,n))*.01;}
int isSheet(ivec2 q,ivec2 axis,ivec2 n){
    return int(mediumCode(q-axis,n)==100&&mediumCode(q+axis,n)==100);
}
void main(){
    ivec2 to=ivec2(gl_FragCoord.xy), n=textureSize(u_meta,0);
    // A symmetric density stencil estimates a curved interface normal rather than a pixel stair.
    vec2 grad=vec2(0);
    for(int k=-2;k<=2;k++){
        float w=float(3-abs(k));
        grad+=w*vec2(indexOfMedium(to+ivec2(2,k),n)-indexOfMedium(to+ivec2(-2,k),n),
                     indexOfMedium(to+ivec2(k,2),n)-indexOfMedium(to+ivec2(k,-2),n));
    }
    int code=mediumCode(to,n), sheet=0;
    if(code!=100){
        sheet=isSheet(to,ivec2(1,0),n)+2*isSheet(to,ivec2(0,1),n)
            +4*isSheet(to,ivec2(1,1),n)+8*isSheet(to,ivec2(1,-1),n);
    }
    // All medium codes and flags have exact half-float representations.
    outInterface=vec4(grad,float(code),float(sheet));
}
