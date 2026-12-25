// Cinematic Living v2 Shader — real flowing wallpaper illusion (< 1% GPU, 0% when covered)
// Features:
//   - Depth-parallax breathing zoom anchored by luminance
//   - Dual-phase looping flow-map advection along Rust-baked contour tangents
//   - Subtle chromatic glass-prism fringe on moving wave crests
//   - Full-spectrum 4-stop lavender-aqua gradient waves + dual counter-drifting light shafts
//   - 12 soft floating bokeh light motes drifting & twinkling lazily
//   - Smooth matte frosted Active Blur + interleaved gradient noise dithering

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_wallpaperTex; // full-res cached desktop wallpaper snapshot (baked on change)
uniform sampler2D u_flowField;    // 128x72 RG: continuous (cos, sin) phase, B: contour mask, A: luma
uniform sampler2D u_tangentFlow;  // 128x72 RG: smoothed unit tangent (tx, ty), B: zone, A: luma
uniform sampler2D u_gradientLut;  // 256x1 cyclic 4-stop gradient LUT

uniform vec2 u_timeVec;           // (cos(phase), sin(phase))
uniform float u_flowPhase;        // normalized looping phase in [0, 1)
uniform vec4 u_params;            // x: waveOpacity, y: edgeStrength, z: breath, w: gradShift
uniform vec2 u_matteParams;       // x: matteFactor (0..1), y: matteOpacity
uniform vec4 u_cursor;            // xy: cursor UV, z: glowStrength, w: aspect

vec3 softMote(vec2 uv, float aspect, float tNorm, float x0, float y0, float rad, float sway, float ph, float bright, vec3 col)
{
    float my = fract(y0 - tNorm);
    float mx = x0 + sin(tNorm * 6.2831853 + ph) * sway;
    float vis = pow(max(sin(my * 3.14159265), 0.0), 1.3);
    float twinkle = 0.68 + 0.32 * sin(tNorm * 12.5663706 + ph);
    vec2 d = (uv - vec2(mx, my)) * vec2(aspect, 1.0);
    float d2 = dot(d, d) / (rad * rad);
    return col * (exp(-d2 * 2.2) * vis * twinkle * bright);
}

void main()
{
    vec2 uv = clamp(v_uv, 0.001, 0.999);
    vec4 flow = texture(u_flowField, clamp(uv, 0.004, 0.996));
    vec4 tflow = texture(u_tangentFlow, clamp(uv, 0.004, 0.996));

    vec2 phaseVec = normalize(flow.rg * 2.0 - 1.0 + vec2(1e-5, 0.0));
    vec2 tang = tflow.rg * 2.0 - 1.0;
    float zoneMask = max(flow.b, tflow.b);
    float smoothLuma = flow.a;
    float aspect = u_cursor.w;

    // 1. Subtle depth-parallax breathing zoom anchored by luminance
    float zoom = 1.0 - 0.008 * (0.5 + 0.5 * u_timeVec.y) * (0.35 + 0.65 * smoothLuma) * (1.0 - u_matteParams.x);
    vec2 zuv = (uv - 0.5) * zoom + 0.5;

    // Edge pin so pixels never pull away from screen borders
    vec2 ep = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(1.0), vec2(0.92), uv);
    float edgePin = ep.x * ep.y;
    float flowAmp = 0.011 * (0.35 + 0.65 * zoneMask) * edgePin * (1.0 - u_matteParams.x * 0.85);

    // 2. Dual-phase looping flow-map advection along real wallpaper contours
    // NOTE: GLFramebuffer::blitFromRenderTarget stores u_wallpaperTex with OpenGL Y-up,
    // while viewport projection has Y-down (v_uv.y = 0 at top). Flip Y when sampling!
    float p0 = u_flowPhase;
    float p1 = fract(u_flowPhase + 0.5);
    float blend = abs(2.0 * p0 - 1.0);

    vec2 uv0 = clamp(zuv - tang * flowAmp * (p0 - 0.5), 0.001, 0.999);
    vec2 uv1 = clamp(zuv - tang * flowAmp * (p1 - 0.5), 0.001, 0.999);
    vec3 movingBg = mix(
        texture(u_wallpaperTex, vec2(uv0.x, 1.0 - uv0.y)).rgb,
        texture(u_wallpaperTex, vec2(uv1.x, 1.0 - uv1.y)).rgb,
        blend
    );

    // 3. Primary + orthogonal contour wave via dot products
    float waveDot = dot(phaseVec, u_timeVec);
    float wave = clamp(waveDot * 0.5 + 0.5, 0.0, 1.0);
    float waveSmooth = wave * wave * (3.0 - 2.0 * wave);
    float crossDot = phaseVec.x * u_timeVec.y - phaseVec.y * u_timeVec.x;
    float crest = smoothstep(0.18, 0.95, crossDot * 0.5 + 0.5);

    // 4. Subtle chromatic glass-prism fringe strictly on wave crests
    float prismOff = 0.0028 * zoneMask * crest * (1.0 - u_matteParams.x);
    vec2 pUvR = clamp(zuv + tang * prismOff, 0.001, 0.999);
    vec2 pUvB = clamp(zuv - tang * prismOff, 0.001, 0.999);
    float rShift = texture(u_wallpaperTex, vec2(pUvR.x, 1.0 - pUvR.y)).r;
    float bShift = texture(u_wallpaperTex, vec2(pUvB.x, 1.0 - pUvB.y)).b;
    vec3 prismBg = vec3(mix(movingBg.r, rShift, 0.45), movingBg.g, mix(movingBg.b, bShift, 0.45));

    // 5. Cursor light-breathing halo on empty desktop
    vec2 cDelta = (uv - u_cursor.xy) * vec2(aspect, 1.0);
    float cursorHalo = exp(-dot(cDelta, cDelta) * 14.0) * u_cursor.z;

    // 6. Full-spectrum 4-stop gradient waves + dual counter-drifting light shafts
    float spatialSweep = uv.x * 0.42 + (1.0 - uv.y) * 0.30;
    float gradPos = fract(spatialSweep + waveSmooth * 0.38 + crest * 0.18 + u_params.w + cursorHalo * 0.10);
    vec3 gradColor = texture(u_gradientLut, vec2(gradPos, 0.5)).rgb;
    vec3 lightColor = mix(gradColor, vec3(0.88, 0.94, 1.0), 0.24 * crest + 0.14 * cursorHalo);

    float phRad = u_flowPhase * 6.2831853;
    float ray1 = smoothstep(0.32, 0.95, sin((uv.x * 2.0 - uv.y * 1.4) * 3.14159265 + phRad) * 0.5 + 0.5);
    float ray2 = smoothstep(0.42, 0.96, cos((uv.x * 1.5 + uv.y * 1.8) * 3.14159265 - phRad) * 0.5 + 0.5);
    float rays = (ray1 * 0.17 + ray2 * 0.12) * smoothstep(0.18, 0.72, smoothLuma) * (1.0 - u_matteParams.x);

    float zoneWeight = clamp(zoneMask * u_params.y + cursorHalo * 0.40, 0.0, 1.0);
    float lumaKeep = 0.68 + 0.32 * smoothLuma;
    float alpha = clamp(zoneWeight * (0.20 + 0.46 * waveSmooth + 0.30 * crest) * u_params.x * u_params.z * lumaKeep, 0.0, 0.76);
    vec3 lightLayer = lightColor * alpha + gradColor * rays;

    // 7. 12 soft floating bokeh light motes (lavender, glacier, aqua)
    vec3 lav = vec3(0.74, 0.64, 0.96);
    vec3 ice = vec3(0.76, 0.92, 0.99);
    vec3 aqa = vec3(0.48, 0.84, 0.90);
    vec3 motes = vec3(0.0);
    motes += softMote(uv, aspect, u_flowPhase, 0.14, 0.22, 0.036, 0.025, 0.4, 0.46, lav);
    motes += softMote(uv, aspect, u_flowPhase, 0.28, 0.74, 0.024, 0.032, 1.7, 0.42, ice);
    motes += softMote(uv, aspect, u_flowPhase, 0.43, 0.41, 0.046, 0.022, 2.9, 0.36, aqa);
    motes += softMote(uv, aspect, u_flowPhase, 0.59, 0.15, 0.028, 0.035, 3.6, 0.48, lav);
    motes += softMote(uv, aspect, u_flowPhase, 0.72, 0.62, 0.040, 0.028, 4.4, 0.40, ice);
    motes += softMote(uv, aspect, u_flowPhase, 0.86, 0.31, 0.032, 0.026, 5.2, 0.44, aqa);
    motes += softMote(uv, aspect, u_flowPhase, 0.21, 0.54, 0.022, 0.030, 0.9, 0.38, ice);
    motes += softMote(uv, aspect, u_flowPhase, 0.51, 0.85, 0.034, 0.024, 2.2, 0.42, lav);
    motes += softMote(uv, aspect, u_flowPhase, 0.66, 0.36, 0.026, 0.038, 3.1, 0.36, aqa);
    motes += softMote(uv, aspect, u_flowPhase, 0.79, 0.82, 0.044, 0.020, 4.9, 0.34, lav);
    motes += softMote(uv, aspect, u_flowPhase, 0.35, 0.18, 0.030, 0.028, 1.3, 0.40, aqa);
    motes += softMote(uv, aspect, u_flowPhase, 0.91, 0.69, 0.025, 0.030, 5.8, 0.38, ice);
    motes *= 0.62 * (1.0 - u_matteParams.x);

    // Screen-composite light waves + motes over flowing wallpaper
    vec3 sc = clamp(lightLayer + motes, 0.0, 1.0);
    vec3 outColor = clamp(sc + prismBg * (1.0 - sc), 0.0, 1.0);

    // 8. Smooth matte frosted veil for Active Blur behind windows
    float gLuma = dot(gradColor, vec3(0.2126, 0.7152, 0.0722));
    vec3 matteColor = mix(vec3(0.56, 0.58, 0.64), mix(vec3(gLuma), gradColor, 0.24), 0.45);
    outColor = mix(outColor, clamp(matteColor * u_matteParams.y + outColor * (1.0 - u_matteParams.y), 0.0, 1.0), u_matteParams.x);

    // 9. Anti-banding interleaved gradient noise dithering
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    outColor = clamp(outColor + dither * (1.5 / 255.0), 0.0, 1.0);

    fragColor = vec4(outColor, 1.0);
}
