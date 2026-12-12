#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D u_lightMetaTex;
uniform int u_frameIndex;
uniform int u_pointCount;
uniform vec4 u_pointPos[16];
uniform vec4 u_pointColor[16];
uniform int u_rayCount;
uniform float u_ambient, u_ambientScale;
uniform vec4 u_ambientZone;
uniform int u_useLightBounds;
uniform vec4 u_lightBounds; // top-origin x0,y0,x1,y1
in vec2 v_uv;
out vec4 outPixel;

const float TAU = 6.28318530718;
const float LIGHT_SCALE = 4.0;
float peak(vec3 v) { return max(v.r, max(v.g, v.b)); }

// Coarse search may step across narrow walls. Check the actual pixel cells only
// on rays that found a light; this avoids doing a full-resolution walk on empty rays.
// Start and source cells are excluded so solid surfaces can cast and receive light.
float transmission(vec2 p, ivec2 source) {
    ivec2 cell = ivec2(floor(p));
    if (all(equal(cell, source))) return 1.0;
    vec2 delta = vec2(source) + 0.5 - p;
    ivec2 s = ivec2(sign(delta));
    vec2 inv = 1.0 / max(abs(delta), vec2(0.000001));
    vec2 face = vec2(cell) + step(vec2(0.0), delta);
    vec2 t = abs(face - p) * inv;
    if (s.x == 0) t.x = 1e20;
    if (s.y == 0) t.y = 1e20;
    float through = 1.0;
    for (int j = 0; j < 138; ++j) {
        if (abs(t.x - t.y) < 0.000001) { cell += s; t += inv; }
        else if (t.x < t.y) { cell.x += s.x; t.x += inv.x; }
        else { cell.y += s.y; t.y += inv.y; }
        if (all(equal(cell, source))) return through;
        float a = texelFetch(u_lightMetaTex, cell, 0).a;
        if (a > 0.97) return 0.0;
        // Semi-transparent media reduce flux continuously over the path.
        through *= 1.0 - 0.24 * a;
        if (through < 0.015) return 0.0;
    }
    return 0.0;
}

void main() {
    ivec2 dims = textureSize(u_lightMetaTex, 0);
    ivec2 home = clamp(ivec2(vec2(v_uv.x, 1.0-v_uv.y) * vec2(dims)), ivec2(0), dims-1);
    vec2 p = vec2(home) + 0.5;
    vec4 local = texelFetch(u_lightMetaTex, home, 0);
    // The abyss's deliberate .04 blackout is kept separate from normal skylight.
    bool inZone=all(greaterThanEqual(p,u_ambientZone.xy))&&all(lessThan(p,u_ambientZone.zw));
    float ambientValue=u_ambient*(inZone?u_ambientScale:1.);
    float daylight = smoothstep(.065,.115,ambientValue);
    vec3 ambient = vec3(.69,.83,1.0)*ambientValue
                 + daylight * vec3(.17,.18,.20);
    if(local.a<.01) ambient += daylight*vec3(.07,.085,.11);
    vec2 toBounds=max(max(u_lightBounds.xy-p,p-u_lightBounds.zw),vec2(0.0));
    if(u_useLightBounds!=0&&(u_lightBounds.x>u_lightBounds.z||dot(toBounds,toBounds)>9409.0)){
        outPixel=vec4(ambient/LIGHT_SCALE,local.a);
        return;
    }
    int rays = clamp(u_rayCount, 8, 32);
    float interleaved = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float jitter = fract(interleaved + float(u_frameIndex % 256) * 0.61803399);
    float turn = TAU / float(rays);
    vec2 dir = vec2(cos(turn*jitter), sin(turn*jitter));
    mat2 rotate = mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
    vec3 flux = vec3(0.0);
    for (int ray=0; ray<32; ++ray) {
        if (ray >= rays) break;
        float d = 1.0;
        float resid = 1.0;
        for (int i=0; i<29; ++i) {
            ivec2 q = ivec2(floor(p + d*dir));
            if (any(lessThan(q,ivec2(0))) || any(greaterThanEqual(q,dims))) break;
            vec4 src = texelFetch(u_lightMetaTex,q,0);
            float intensity = peak(src.rgb);
            if (intensity > 0.025) {
                float v = transmission(p,q);
                if (v<=0.0) break;
                float distanceFalloff = 1.0/(1.0+d*(0.013+d*0.00017));
                flux += src.rgb * (v * resid * distanceFalloff);
                // The nearest bright surface dominates; faint glowing gas may
                // share the ray with a stronger source farther away.
                if (intensity > 0.27 || resid < 0.24) break;
                resid *= 0.48;
            }
            if (src.a > 0.97) break;
            d += min(4.8, 1.05 + d*0.085);
            if (d>(rays<16?54.0:69.0)) break;
        }
        dir = rotate * dir;
    }

    vec3 lamps=vec3(0.0);
    for(int i=0;i<16;++i){
        if(i>=u_pointCount)break;
        vec3 lamp=u_pointPos[i].xyz;
        vec2 delta=lamp.xy-p;
        float d2=dot(delta,delta);
        if(d2>=lamp.z*lamp.z)continue;
        float d=sqrt(d2)/lamp.z;
        float v=transmission(p,ivec2(lamp.xy));
        float strength=(1.0-smoothstep(.06,1.0,d))/(1.0+1.4*d);
        lamps+=u_pointColor[i].rgb * (2.15*v*strength);
    }
    vec3 light = ambient + lamps + flux * (6.5/float(rays)) + local.rgb*0.52;
    // Same bounded linear radiance representation works in RGBA8 and RGBA16F.
    outPixel = vec4(clamp(light/LIGHT_SCALE,0.0,1.0),local.a);
}
