#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_sites;
uniform int u_stride;
out vec4 outPixel;
void main(){
    ivec2 q=ivec2(gl_FragCoord.xy),n=textureSize(u_sites,0);
    vec2 center=vec2(q);
    vec4 keep=texelFetch(u_sites,q,0);
    vec2 delta=keep.xy-center;
    float best=keep.x<0.?1.e30:dot(delta,delta);
    for(int y=-1;y<=1;++y)for(int x=-1;x<=1;++x){
        if(x==0&&y==0)continue;
        ivec2 p=q+ivec2(x,y)*u_stride;
        if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,n)))continue;
        vec4 v=texelFetch(u_sites,p,0);
        vec2 dv=v.xy-center;
        float dd=dot(dv,dv);
        if(v.x>=0.&&dd<best){best=dd;keep.xy=v.xy;}
        // On one axis, nearest sites from the two adjacent stride classes suffice.
        // Retain these independent exact scanline candidates to correct JFA Voronoi errors.
        if(y==0){
            if(v.z>=0.&&(keep.z<0.||abs(v.z-center.x)<abs(keep.z-center.x)))keep.z=v.z;
            if(v.w>=0.&&(keep.w<0.||abs(v.w-center.x)<abs(keep.w-center.x)))keep.w=v.w;
        }
    }
    outPixel=keep;
}
