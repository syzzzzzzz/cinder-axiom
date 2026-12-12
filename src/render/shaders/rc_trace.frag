#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_meta;
uniform sampler2D u_sdfTex,u_gradient;
uniform int u_stepBudget;
uniform bool u_jfaAcceleration,u_skipRefraction;
uniform float u_probeScale;
uniform int u_level;
uniform sampler2D u_prevIrradianceTex,u_surfaceColor;
uniform float u_bounceRho;
uniform vec2 u_interval;
layout(location=0) out vec4 outPixel;
// Optical distance is measured in simulation pixels. Half-distance ~46px.
// The same coefficient applies to all disjoint intervals; it is never reapplied at merge.
const float AIR_EXTINCTION=.015;
const float TAU=6.28318530718;
bool inside(ivec2 q,ivec2 n){return all(greaterThanEqual(q,ivec2(0)))&&all(lessThan(q,n));}
bool solid(ivec2 q,ivec2 n){return inside(q,n)&&texelFetch(u_meta,q,0).a>200.5/255.;}
// History stores physical irradiance in GL display orientation, with no ambient or display gain.
vec3 incident(ivec2 q,ivec2 n){
    return texelFetch(u_prevIrradianceTex,ivec2(q.x,n.y-1-q.y),0).rgb;
}
vec3 surfaceBounce(ivec2 q,ivec2 n,vec2 hit,vec2 d){
    if(u_bounceRho<=0.)return vec3(0);
    // Select the entry face, never the brightest neighbour (that would leak through 1px walls).
    vec2 face=vec2(q)+step(d,vec2(0));
    vec2 dt=abs((hit-face)/max(abs(d),vec2(1.e-8)));
    if(min(dt.x,dt.y)>.002)return vec3(0); // interval starts inside solid
    ivec2 off=dt.x<dt.y?ivec2(int(sign(d.x)),0):ivec2(0,int(sign(d.y)));
    ivec2 air=q-off;
    if(!inside(air,n)||texelFetch(u_meta,air,0).a!=0.)return vec3(0);
    vec3 albedo=texelFetch(u_surfaceColor,q,0).rgb;
    return clamp(incident(air,n)*albedo*u_bounceRho,vec3(0),vec3(1.5));
}
vec3 mistInscatter(ivec2 q,ivec2 n,vec2 d,vec4 m){
    int densityByte=int(round(255.*m.a));
    if(u_bounceRho<=0.||(densityByte!=14&&densityByte!=24))return vec3(0);
    // Forward-biased, single-cell upstream lobe. Never gather through an intervening solid.
    ivec2 ahead=q+(abs(d.x)>abs(d.y)?ivec2(int(sign(d.x)),0):ivec2(0,int(sign(d.y))));
    vec3 energy=incident(q,n);
    if(inside(ahead,n)&&!solid(ahead,n))energy=mix(energy,incident(ahead,n),.72);
    return min(vec3(1.),energy)*(densityByte==14?.14:.10);
}
vec2 opticalDirection(vec2 grad,vec2 face,vec2 d,float ratio,out bool reflected){
    vec2 normal=dot(grad,grad)>.000001?normalize(grad):face;
    if(dot(d,normal)>0.)normal=-normal;
    vec2 bent=refract(d,normal,ratio);
    reflected=dot(bent,bent)<.001;
    if(reflected)return normalize(reflect(d,normal));
    // Discrete face crossed by this ray must agree with the smoothed normal.
    if(dot(bent,face)>=-.001)bent=refract(d,face,ratio);
    reflected=dot(bent,bent)<.001;
    return normalize(reflected?reflect(d,face):bent);
}

void main(){
    float scale=u_probeScale>0.?u_probeScale:1.;
    ivec2 a=ivec2(gl_FragCoord.xy), n=textureSize(u_meta,0);
    int p=2<<u_level;
    ivec2 probe=a/p, slot=a-probe*p;
    float angle=TAU*(float(slot.x+p*slot.y)+.5)/float(p*p);
    vec2 d=vec2(cos(angle),sin(angle));
    // Clamp the last partial probe to the domain, including at coarse levels.
    vec2 origin=min((vec2(probe)+.5)*float(p)/scale+.5,vec2(n)-.5);
    vec2 start=origin+d*u_interval.x;
    float end=u_interval.y-u_interval.x;
    ivec2 q=ivec2(floor(start+sign(d)*.00001)), s=ivec2(sign(d));
    vec2 stepT=1./max(abs(d),vec2(1.e-12));
    vec2 next=(vec2(q)+step(vec2(0),d)-start)/d;
    float t=0., walked=0., lastInteraction=0., T=1.;
    vec3 L=vec3(0);bool bentPath=false;
    // Every crossed cell, finite segment length; hard corners count as closed.
    // The longest interval is 512px; two axis crossings per pixel are a conservative bound.
    // Keep a constant syntactic ceiling for translators; the per-cascade limit still exits early.
    const int MAX_STEPS=1028;
    int budget=min(u_stepBudget,MAX_STEPS), i=0;
    for(;i<MAX_STEPS;++i){
        if(i>=budget)break;
        if(!inside(q,n)||t>=end)break;
        if(u_jfaAcceleration){
            vec2 radii=texelFetch(u_sdfTex,q,0).rg;
            // Both disks are certified empty. Source and destination may each be
            // sqrt(0.5) away from its texel centre. Never skip translucent media or emission.
            float safe=min(radii.x,radii.y)-1.415;
            if(safe>1.5){
                vec2 edge=(mix(vec2(0),vec2(n),step(vec2(0),d))-start)
                    *sign(d)/max(abs(d),vec2(1.e-12));
                if(d.x==0.)edge.x=1.e30;if(d.y==0.)edge.y=1.e30;
                float limit=min(end,min(edge.x,edge.y));
                t=min(t+safe,limit);
                walked=t;
                if(t>=limit)break;
                q=ivec2(floor(start+d*t));
                next=(vec2(q)+step(vec2(0),d)-start)*sign(d)/max(abs(d),vec2(1.e-12));
                if(d.x==0.)next.x=1.e30;if(d.y==0.)next.y=1.e30;
                continue;
            }
        }
        float until=min(end,min(next.x,next.y)), len=max(0.,until-t);
        vec4 m=texelFetch(u_meta,q,0);
        float e=max(m.r,max(m.g,m.b));
        walked=max(t,until);
        // Empty stretches have no source term. Factor their exact optical depth
        // once at the next interaction (or exit) instead of an exp per air cell.
        if(m.a>0.||e>0.){
            T*=exp(-AIR_EXTINCTION*max(t-lastInteraction,0.));
            if(m.a>200.5/255.){
                // Opaque liquid/loose powder extinguishes the ray but is not a structural reflector.
                vec3 bounce=m.a>.97?surfaceBounce(q,n,start+d*t,d):vec3(0);
                L+=T*(m.rgb+bounce);T=0.;break;
            }
            // Beer-Lambert through an actual pixel chord, not a charge per DDA step.
            // Emissive media also self-absorb, bounding an arbitrarily deep lava lake.
            float k=AIR_EXTINCTION+.30*m.a+.85*e;
            float chord=exp(-k*len);
            if(e>0.)L+=T*m.rgb*((1.-chord)/k);
            L+=T*(1.-chord)*mistInscatter(q,n,d,m);
            T*=chord;
            lastInteraction=walked;
        }
        if(T<.002||until>=end)break;
        bool cx=next.x<=next.y+.00001, cy=next.y<=next.x+.00001;
        if(cx&&cy&&(solid(q+ivec2(s.x,0),n)||solid(q+ivec2(0,s.y),n))){T=0.;break;}
        ivec2 before=q;
        if(cx){q.x+=s.x;next.x+=stepT.x;}
        if(cy){q.y+=s.y;next.y+=stepT.y;}
        if(!u_skipRefraction&&inside(q,n)){
            vec4 toData=texelFetch(u_gradient,q,0);
            vec4 fromData=texelFetch(u_gradient,before,0);
            ivec2 face=q-before;
            vec4 slab=fromData.b>100.?fromData:toData;
            int axis=face.y==0?1:(face.x==0?2:(face.x==face.y?4:8));
            bool sheet=min(fromData.b,toData.b)==100.&&(int(slab.a)&axis)!=0;
            if(fromData.b!=toData.b&&!sheet){
                bentPath=true;
                vec2 hit=start+d*until;
                vec2 incidentFace=normalize(-vec2(face));
                bool reflected;
                d=opticalDirection(toData.rg,incidentFace,d,fromData.b/toData.b,reflected);
                if(reflected)q=before;
                hit=clamp(hit,vec2(q)+.0001,vec2(q+1)-.0001);
                s=ivec2(sign(d));stepT=1./max(abs(d),vec2(1.e-12));
                start=hit-d*until;
                next=vec2(until)+abs(vec2(q)+step(vec2(0),d)-hit)*stepT;
                if(s.x==0)next.x=1.e20;if(s.y==0)next.y=1.e20;
            }
        }
        t=until;
    }
    // Straight-interval far probes have no bent endpoint. Keep local radiance, suppress
    // the straight far term. The independent forward pass carries caustics across intervals.
    // A pathological reflected orbit can exhaust the distance-based guard. Fail closed, never leak far flux.
    if(i==budget)T=0.;
    outPixel=vec4(L,(bentPath?0.:T)*exp(-AIR_EXTINCTION*max(walked-lastInteraction,0.)));
}
