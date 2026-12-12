#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_meta;
uniform vec4 u_beam;
uniform int u_trails;
uniform vec4 u_setup; // aperture radius, packet weight, coarse grid width and height
flat out vec4 packet;
float indexOfMedium(ivec2 q,ivec2 n){
    if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,n)))return 1.;
    int a=int(floor(texelFetch(u_meta,q,0).a*255.+.5));
    return a==44?1.33:(a==75?1.31:(a==28?1.55:1.));
}
vec2 opticalDirection(ivec2 from,ivec2 to,ivec2 n,vec2 d,float n1,float n2,out bool reflected){
    // A symmetric density stencil estimates a curved interface normal rather than a pixel stair.
    vec2 grad=vec2(0);
    for(int k=-2;k<=2;k++){
        float w=float(3-abs(k));
        grad+=w*vec2(indexOfMedium(to+ivec2(2,k),n)-indexOfMedium(to+ivec2(-2,k),n),
                     indexOfMedium(to+ivec2(k,2),n)-indexOfMedium(to+ivec2(k,-2),n));
    }
    vec2 face=normalize(vec2(from-to)), normal=dot(grad,grad)>.000001?normalize(grad):face;
    if(dot(d,normal)>0.)normal=-normal;
    vec2 bent=refract(d,normal,n1/n2);
    reflected=dot(bent,bent)<.001;
    if(reflected)return normalize(reflect(d,normal));
    // Discrete face crossed by this ray must agree with the smoothed normal.
    if(dot(bent,face)>=-.001)bent=refract(d,face,n1/n2);
    reflected=dot(bent,bent)<.001;
    return normalize(reflected?reflect(d,face):bent);
}

// Witness only: nearby interface normals vary along the tangent on a genuine curved refractor.
vec2 roughNormal(ivec2 q,ivec2 n){
    vec2 g=vec2(0.);
    for(int k=-2;k<=2;k++) g+=vec2(indexOfMedium(q+ivec2(2,k),n)-indexOfMedium(q+ivec2(-2,k),n),
        indexOfMedium(q+ivec2(k,2),n)-indexOfMedium(q+ivec2(k,-2),n));
    return length(g)>.001?normalize(g):vec2(0);
}
bool curved(ivec2 q,ivec2 n){
    vec2 normal=roughNormal(q,n);
    ivec2 tang=ivec2(round(vec2(-normal.y,normal.x)*3.));
    vec2 a=roughNormal(q+tang,n),b=roughNormal(q-tang,n);
    return length(a)>.5 && length(b)>.5 && dot(a,b)<.997;
}
void main(){
    // An isotropic room lamp never enters this pass: only explicitly collimated game sources do.
    vec2 d=normalize(u_beam.zw);
    int packets=u_trails==0?128:64;
    float h=((float(gl_VertexID%packets)+.5)/float(packets)*2.-1.)*u_setup.x;
    vec2 pos=u_beam.xy+vec2(-d.y,d.x)*h;
    ivec2 n=textureSize(u_meta,0);
    float prev=1., weight=u_setup.y, traveled=0.;
    float sampleDist=(float(gl_VertexID/packets)*4.+.5);
    ivec2 q=ivec2(floor(pos)); bool found=false,bent=false;
    gl_PointSize=1.;gl_Position=vec4(2,2,0,1);packet=vec4(0);
    // Interface reconstructions are identical on forward and backward optical paths.
    for(int k=0;k<1024;k++){
        if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,n)))return;
        float a=texelFetch(u_meta,q,0).a;
        // Stratified absorption: one packet in eight terminates in ice. It never
        // also appears on the far receiver; this is a loss from transmitted power.
        if(u_trails==0 && abs(a*255.-75.)<.5 && (gl_VertexID%8)==0){found=true;break;}
        if(a>200./255.){if(u_trails!=0)return;found=true;break;}
        vec2 inv=1./max(abs(d),vec2(1.e-9));
        vec2 reach=abs(vec2(q)+step(vec2(0),d)-pos)*inv;
        if(abs(d.x)<1.e-9)reach.x=1.e20;if(abs(d.y)<1.e-9)reach.y=1.e20;
        float dist=min(reach.x,reach.y);
        if(u_trails!=0&&sampleDist<=traveled+dist){found=true;break;}
        traveled+=dist;
        weight*=exp(-dist*(.00035+a*.012));
        ivec2 old=q,s=ivec2(sign(d));
        bool cx=reach.x<=reach.y+.00001,cy=reach.y<=reach.x+.00001;
        if(cx&&cy){
            ivec2 f=clamp(q+ivec2(s.x,0),ivec2(0),n-1),g=clamp(q+ivec2(0,s.y),ivec2(0),n-1);
            if(texelFetch(u_meta,f,0).a>200./255.){q=f;found=true;break;}
            if(texelFetch(u_meta,g,0).a>200./255.){q=g;found=true;break;}
        }
        if(cx)q.x+=s.x;if(cy)q.y+=s.y;
        pos+=dist*d;
        float next=indexOfMedium(q,n);
        if(next!=prev){
            bool reflected;vec2 incoming=d;d=opticalDirection(old,q,n,d,prev,next,reflected);
            if(!reflected && dot(incoming,d)<.99999 && curved(q,n))bent=true;
            if(reflected)q=old;else prev=next;
        }
        pos=clamp(pos,vec2(q)+.0001,vec2(q+1)-.0001);
    }
    if(!found||weight<=0.)return;
    vec2 tile=floor(vec2(q)/4.);
    vec2 sub=vec2(q)-tile*4.;
    gl_Position=vec4(2.*(tile+.5)/u_setup.zw-1.,0,1);
    packet=vec4(weight,weight*(sub+.5)/4.,(u_trails!=0||bent)?weight:0.);
}
