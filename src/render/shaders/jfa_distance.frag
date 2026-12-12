#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_sites;
out vec4 outPixel;
void main(){
    ivec2 q=ivec2(gl_FragCoord.xy),n=textureSize(u_sites,0);
    vec2 c=vec2(q);
    vec4 site=texelFetch(u_sites,q,0);
    vec2 delta=site.xy-c;
    bool hasWall=site.x>=0.;
    // A JFA seed gives an upper bound, not a certificate of an empty disk. Finish
    // the Euclidean transform using the exact nearest horizontal site on each row
    // whose vertical separation could beat that bound. Empty worlds have no rows to scan for R.
    float wall2=hasWall?dot(delta,delta):dot(vec2(n),vec2(n));
    float clear2=48.*48.;
    if(site.w>=0.)clear2=min(clear2,(site.w-c.x)*(site.w-c.x));
    for(int j=1;j<n.y;++j){
        float y2=float(j*j);
        if(y2>=max(hasWall?wall2:0.,clear2))break;
        for(int side=-1;side<=1;side+=2){
            int y=q.y+side*j;
            if(y<0||y>=n.y)continue;
            vec2 row=texelFetch(u_sites,ivec2(q.x,y),0).zw;
            vec2 x=row-c.x;
            if(row.x>=0.)wall2=min(wall2,x.x*x.x+y2);
            if(row.y>=0.)clear2=min(clear2,x.y*x.y+y2);
        }
    }
    if(site.z>=0.)wall2=min(wall2,(site.z-c.x)*(site.z-c.x));
    // R: centre-to-centre Euclidean wall distance (pixels); G: exact optical clearance, capped at 48.
    outPixel=vec4(sqrt(wall2),sqrt(clear2),hasWall?1.:0.,1.);
}
