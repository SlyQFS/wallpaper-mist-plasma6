#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float u_phase;        // seamless looping phase [0, 1) — ALL terms use integer multiples!
    float u_aspect;       // width / height
    float u_waveOpacity;  // 0..1
    float u_flowStrength; // 0..1
    float u_renderMode;   // 0 = Classic Waves, 1 = Cinematic Living v3
    float u_preset;       // 0 = Lavender & Ice-Blue, 1 = Aurora, 2 = Sunset
    float u_enableMotes;  // 0 or 1
    float u_matteFactor;  // 0..1
    float u_matteOpacity; // 0..0.6
    vec2  u_cursor;       // normalized mouse position [0..1]
    float u_cursorActive; // 0..1 smooth hover factor
};

layout(binding = 1) uniform sampler2D u_source; // full-res crisp wallpaper (baked once)
layout(binding = 2) uniform sampler2D u_lowRes; // baked 64x36 silky smooth structure map (9 KB)

const float PI = 3.14159265;
const float TAU = 6.28318530;

float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 liftVibrant(vec3 c) {
    float y = luma(c);
    // Enrich chroma and lift dark samples into a luminous atmospheric range
    vec3 sat = clamp(mix(vec3(y), c, 1.32), 0.0, 1.0);
    float targetY = clamp(y * 0.65 + 0.36, 0.42, 0.92);
    float curY = max(luma(sat), 0.05);
    return clamp(sat * (targetY / curY), 0.0, 1.0);
}

vec3 samplePalette(float t, float preset) {
    float p = fract(t) * 4.0;
    float seg = floor(p);
    float f = p - seg;
    float s = f * f * (3.0 - 2.0 * f);

    vec3 c0, c1, c2, c3;
    if (preset < 0.5) {
        // Auto (Adaptive from current wallpaper's baked 64x36 map!)
        c0 = liftVibrant(texture(u_lowRes, vec2(0.22, 0.28)).rgb);
        c1 = liftVibrant(texture(u_lowRes, vec2(0.78, 0.28)).rgb);
        c2 = mix(liftVibrant(texture(u_lowRes, vec2(0.50, 0.42)).rgb), vec3(0.88, 0.93, 0.99), 0.28);
        c3 = liftVibrant(texture(u_lowRes, vec2(0.30, 0.74)).rgb * 0.5 + texture(u_lowRes, vec2(0.72, 0.74)).rgb * 0.5);
    } else if (preset < 1.5) {
        // Lavender & Ice-Blue (signature palette: luminous, zero green tint)
        c0 = vec3(0.365, 0.482, 0.895); // #5D7BE4 periwinkle
        c1 = vec3(0.725, 0.545, 0.915); // #B98BE9 soft lavender
        c2 = vec3(0.785, 0.890, 0.990); // #C8E3FC radiant glacier light
        c3 = vec3(0.415, 0.655, 0.915); // #6AA7E9 cool sky-blue
    } else if (preset < 2.5) {
        // Aurora (cool sapphire -> soft violet -> ice cyan, zero harsh green)
        c0 = vec3(0.310, 0.430, 0.875); // #4F6EDF deep sapphire
        c1 = vec3(0.580, 0.540, 0.910); // #948AE8 soft violet
        c2 = vec3(0.700, 0.875, 0.980); // #B3DFFA ice cyan
        c3 = vec3(0.360, 0.690, 0.890); // #5CB0E3 glacier blue
    } else {
        // Sunset (plum -> rose -> warm peach -> soft lilac)
        c0 = vec3(0.478, 0.376, 0.698); // #7A60B2
        c1 = vec3(0.878, 0.525, 0.659); // #E086A8
        c2 = vec3(0.965, 0.776, 0.675); // #F6C6AC
        c3 = vec3(0.839, 0.580, 0.769); // #D694C4
    }

    if (seg < 0.5) return mix(c0, c1, s);
    if (seg < 1.5) return mix(c1, c2, s);
    if (seg < 2.5) return mix(c2, c3, s);
    return mix(c3, c0, s);
}

// Soft depth-layered bokeh / stardust mote (integer speedMult guarantees seamless loop!)
vec3 bokehMote(vec2 uv, float aspect, float tNorm, float speedMult, float x0, float y0, float rad, float sway, float ph, float bright, vec3 col, float waveBoost) {
    float my = fract(y0 - tNorm * speedMult);
    float mx = x0 + sin(tNorm * TAU * speedMult + ph) * sway;
    float vis = pow(max(sin(my * PI), 0.0), 1.25);
    float twinkle = 0.58 + 0.42 * sin(tNorm * TAU * (speedMult * 2.0) + ph * 1.7);
    vec2 d = (uv - vec2(mx, my)) * vec2(aspect, 1.0);
    float d2 = dot(d, d) / (rad * rad);
    float core = exp(-d2 * 4.2) * 0.55 + exp(-d2 * 1.6) * 0.45;
    return col * (core * vis * twinkle * bright * (0.85 + 0.45 * waveBoost));
}

void main() {
    vec2 uv = clamp(qt_TexCoord0, 0.001, 0.999);
    float phRad = u_phase * TAU;       // 1x seamless cycle
    float phRad2 = u_phase * TAU * 2.0; // 2x seamless harmonic cycle

    // 1. Sample guaranteed-smooth baked 64x36 structure map (zero mipmap bugs!)
    vec2 step1 = vec2(0.032, 0.056);
    vec2 step2 = vec2(0.072, 0.125);

    float lC  = luma(texture(u_lowRes, uv).rgb);
    float lL1 = luma(texture(u_lowRes, clamp(uv - vec2(step1.x, 0.0), 0.01, 0.99)).rgb);
    float lR1 = luma(texture(u_lowRes, clamp(uv + vec2(step1.x, 0.0), 0.01, 0.99)).rgb);
    float lU1 = luma(texture(u_lowRes, clamp(uv - vec2(0.0, step1.y), 0.01, 0.99)).rgb);
    float lD1 = luma(texture(u_lowRes, clamp(uv + vec2(0.0, step1.y), 0.01, 0.99)).rgb);

    float lL2 = luma(texture(u_lowRes, clamp(uv - vec2(step2.x, 0.0), 0.01, 0.99)).rgb);
    float lR2 = luma(texture(u_lowRes, clamp(uv + vec2(step2.x, 0.0), 0.01, 0.99)).rgb);
    float lU2 = luma(texture(u_lowRes, clamp(uv - vec2(0.0, step2.y), 0.01, 0.99)).rgb);
    float lD2 = luma(texture(u_lowRes, clamp(uv + vec2(0.0, step2.y), 0.01, 0.99)).rgb);

    float lMed  = (lC + lL1 + lR1 + lU1 + lD1) * 0.2;
    float lWide = (lMed + lL2 + lR2 + lU2 + lD2) * 0.2;

    vec2 grad = vec2((lR1 - lL1) * 0.5 + (lR2 - lL2) * 0.5,
                     (lD1 - lU1) * 0.5 + (lD2 - lU2) * 0.5);
    float gMag = length(grad);

    // Smooth vortex-free tangent aligned to upper-right half-plane (ZERO swirling or pinches!)
    vec2 baseDir = vec2(0.7071, -0.7071);
    vec2 rawTang = vec2(-grad.y, grad.x) / max(gMag, 0.025);
    float alignSign = smoothstep(-0.30, 0.30, dot(rawTang, baseDir)) * 2.0 - 1.0;
    vec2 tang = normalize(mix(baseDir, rawTang * alignSign, 0.58 * smoothstep(0.01, 0.14, gMag)));

    float contourMask = smoothstep(0.016, 0.18, gMag);
    vec2 ec = (uv - 0.5) * 2.0;
    float borderHint = smoothstep(0.30, 1.06, mix(max(abs(ec.x), abs(ec.y)), length(ec * vec2(0.88, 1.0)), 0.55)) * 0.60;
    float zoneMask = clamp(contourMask * 1.50 + borderHint, 0.0, 1.0);

    // Gentle depth-parallax mouse tilt (NO radial color spot around cursor!)
    vec2 mouseOffset = (u_cursor - vec2(0.5)) * (u_cursorActive * (1.0 - u_matteFactor));

    vec3 outBg;
    vec2 zuv = uv;

    if (u_renderMode > 0.5) {
        // 2. Single-sample organic breathing + silky contour sway (ZERO double-exposure ghost spots!)
        float breath = 0.5 + 0.5 * sin(phRad);
        float zoom = 1.0 - 0.014 * breath * (0.28 + 0.72 * lMed) * (1.0 - u_matteFactor);
        vec2 ep = smoothstep(vec2(0.0), vec2(0.09), uv) * smoothstep(vec2(1.0), vec2(0.91), uv);
        float swayAmp = (0.0055 * u_flowStrength) * (0.35 + 0.65 * zoneMask) * ep.x * ep.y * (1.0 - u_matteFactor);
        // Smooth travelling sine displacement along contours — razor-sharp, zero smudges!
        vec2 waveSway = tang * (sin(phRad + lWide * 4.5 + uv.x * 3.0 - uv.y * 2.0) * swayAmp);
        vec2 breezeSway = vec2(sin(phRad + uv.y * 2.8), cos(phRad + uv.x * 2.2)) * (0.0022 * u_flowStrength * ep.x * ep.y * (1.0 - u_matteFactor));
        vec2 parallaxVec = mouseOffset * (0.009 * (0.25 + 0.75 * lMed));
        zuv = clamp((uv - 0.5) * zoom + 0.5 + waveSway + breezeSway - parallaxVec, 0.001, 0.999);
        outBg = texture(u_source, zuv).rgb;
    } else {
        outBg = texture(u_source, uv).rgb;
    }

    // 3. Dual-harmonic contour-guided waves (1x majestic ribbon + 2x shimmering caustic ripple!)
    float contPhase1 = (lMed * 1.50 + lWide * 1.15 + uv.x * 0.55 + uv.y * 0.40) * TAU;
    vec2 phaseVec1 = vec2(cos(contPhase1), sin(contPhase1));
    vec2 timeVec1 = vec2(cos(phRad), sin(phRad));

    float wave1 = clamp(dot(phaseVec1, timeVec1) * 0.5 + 0.5, 0.0, 1.0);
    float wave1S = wave1 * wave1 * (3.0 - 2.0 * wave1);
    float crest1 = smoothstep(0.18, 0.95, (phaseVec1.x * timeVec1.y - phaseVec1.y * timeVec1.x) * 0.5 + 0.5);

    // Secondary faster harmonic riding along finer contours (exact 2x integer cycle -> seamless!)
    float contPhase2 = (lMed * 2.40 - lWide * 0.80 + uv.x * 0.85 - uv.y * 0.70) * TAU;
    vec2 phaseVec2 = vec2(cos(contPhase2), sin(contPhase2));
    vec2 timeVec2 = vec2(cos(phRad2), sin(phRad2));
    float ripple2 = smoothstep(0.28, 0.96, dot(phaseVec2, timeVec2) * 0.5 + 0.5);

    float combinedWave = clamp(wave1S * 0.72 + ripple2 * 0.28, 0.0, 1.0);
    float combinedCrest = clamp(crest1 * 0.75 + ripple2 * 0.40, 0.0, 1.0);

    // Subtle glass-prism chromatic refraction on bright wave crests (protected on blacks)
    if (u_renderMode > 0.5) {
        float prismOff = 0.0022 * zoneMask * combinedCrest * (1.0 - u_matteFactor);
        float rS = texture(u_source, clamp(zuv + tang * prismOff, 0.001, 0.999)).r;
        float bS = texture(u_source, clamp(zuv - tang * prismOff, 0.001, 0.999)).b;
        outBg = vec3(mix(outBg.r, rS, 0.42), outBg.g, mix(outBg.b, bS, 0.42));
    }

    // 4. Seamless 4-stop lavender-ice gradient + unmistakable living light ribbons
    float spatialSweep = uv.x * 0.48 + (1.0 - uv.y) * 0.34;
    float gradPos = fract(spatialSweep + combinedWave * 0.42 + combinedCrest * 0.22 + u_phase);
    vec3 gradColor = samplePalette(gradPos, u_preset);

    // Shadow protection based on ACTUAL crisp pixel luminance (keeps black eyes/clothes deep & crisp!)
    float bgLuma = luma(outBg);
    float shadowProtect = smoothstep(0.06, 0.34, bgLuma);

    // Distinct traveling ribbon crest so wave motion is clearly visible even on bright white/sky areas
    float sharpCrest = combinedCrest * combinedCrest;
    vec3 lightColor = mix(gradColor, vec3(0.90, 0.94, 1.0), 0.26 * sharpCrest * shadowProtect);

    float ray1 = smoothstep(0.32, 0.95, sin((uv.x * 2.2 - uv.y * 1.4) * PI + phRad) * 0.5 + 0.5);
    float ray2 = smoothstep(0.40, 0.96, cos((uv.x * 1.6 + uv.y * 1.9) * PI - phRad) * 0.5 + 0.5);
    float rays = (ray1 * 0.22 + ray2 * 0.16) * smoothstep(0.16, 0.72, lMed) * shadowProtect * u_renderMode * (1.0 - u_matteFactor);

    // Gentle color-tint on bright/midtone wave bands + luminous Screen glow -> unmistakably alive!
    float waveAmt = clamp(zoneMask * (0.14 + 0.44 * combinedWave + 0.42 * sharpCrest) * u_waveOpacity * shadowProtect, 0.0, 0.78);
    vec3 tintedBg = mix(outBg, gradColor, waveAmt * 0.26 * smoothstep(0.28, 0.85, bgLuma));
    vec3 lightLayer = lightColor * (waveAmt * 0.78) + gradColor * rays;

    // 5. Two-depth bokeh & stardust light field (uses adaptive palette colors when Auto!)
    vec3 motes = vec3(0.0);
    if (u_renderMode > 0.5 && u_enableMotes > 0.5) {
        vec3 lav = u_preset < 0.5 ? samplePalette(0.25, 0.0) : vec3(0.76, 0.62, 0.98);
        vec3 ice = u_preset < 0.5 ? samplePalette(0.55, 0.0) : vec3(0.82, 0.92, 1.00);
        vec3 sky = u_preset < 0.5 ? samplePalette(0.85, 0.0) : vec3(0.54, 0.75, 0.99);

        // Foreground dreamy bokeh (1x speed)
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.12, 0.22, 0.042, 0.026, 0.4, 0.46, lav, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.28, 0.74, 0.032, 0.032, 1.7, 0.44, ice, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.44, 0.41, 0.050, 0.022, 2.9, 0.38, sky, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.61, 0.15, 0.034, 0.034, 3.6, 0.48, lav, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.74, 0.62, 0.044, 0.028, 4.4, 0.42, ice, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.88, 0.31, 0.036, 0.024, 5.2, 0.44, sky, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.52, 0.86, 0.038, 0.026, 2.2, 0.42, lav, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 1.0, 0.80, 0.82, 0.046, 0.020, 4.9, 0.36, ice, combinedCrest);

        // Crisp faster stardust specks (2x integer speed -> still 100% seamless loop!)
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.19, 0.54, 0.014, 0.020, 0.9, 0.58, ice, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.35, 0.18, 0.012, 0.018, 1.3, 0.56, lav, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.49, 0.64, 0.015, 0.022, 2.5, 0.54, sky, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.66, 0.36, 0.013, 0.024, 3.1, 0.58, ice, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.77, 0.12, 0.011, 0.019, 4.1, 0.55, lav, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.91, 0.69, 0.014, 0.020, 5.8, 0.54, sky, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.08, 0.84, 0.013, 0.018, 0.2, 0.52, ice, combinedCrest);
        motes += bokehMote(uv, u_aspect, u_phase, 2.0, 0.58, 0.48, 0.012, 0.021, 3.8, 0.56, lav, combinedCrest);

        motes *= 0.85 * (0.25 + 0.75 * shadowProtect) * (1.0 - u_matteFactor);
    }

    // Pure Screen composite over tintedBg (luminous, crisp, zero ghosting, protected blacks!)
    vec3 sc = clamp(lightLayer + motes, 0.0, 1.0);
    vec3 outColor = clamp(sc + tintedBg * (1.0 - sc), 0.0, 1.0);

    // 6. Clean, bright frosted Active Blur
    vec3 brightFrost = mix(outColor, vec3(0.92, 0.95, 0.99), u_matteOpacity * 0.22);
    outColor = mix(outColor, brightFrost, u_matteFactor);

    // 7. Interleaved gradient noise dithering (eliminates 8-bit banding)
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    outColor = clamp(outColor + dither * (1.5 / 255.0), 0.0, 1.0);

    fragColor = vec4(outColor, 1.0) * qt_Opacity;
}
