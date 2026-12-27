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
    float u_renderMode;   // 0 = Classic Waves, 1 = Cinematic Living, 2 = Ambient Mist
    float u_preset;       // 0 = Auto, 1 = Lavender & Ice-Blue, 2 = Aurora, 3 = Sunset
    float u_enableMotes;  // 0 or 1
    float u_matteFactor;  // 0..1
    float u_matteOpacity; // 0..0.6
    vec2  u_cursor;       // normalized mouse position [0..1]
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

// One soft point per moving cell. Keep the halo inside its cell and wrap the seed.
float dust(vec2 uv, float rows, float drift, float radius) {
    vec2 grid = uv * vec2(u_aspect, 1.0) * rows + vec2(0.0, drift * rows);
    vec2 cell = floor(grid);
    cell.y = mod(cell.y, rows);
    vec3 seed = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
    seed += dot(seed, seed.yzx + 33.33);
    seed = fract((seed.xxy + seed.yzz) * seed.zyx);
    float angle = TAU * (seed.z + drift);
    vec2 d = fract(grid) - 0.5 - (seed.xy - 0.5) * 0.58;
    d.x += 0.07 * sin(angle);
    float r = radius * (0.65 + 0.35 * seed.x);
    float glow = max(0.0, 1.0 - dot(d, d) / (r * r));
    return glow * glow * (0.62 + 0.38 * cos(angle * 2.0));
}

void main() {
    vec2 uv = qt_TexCoord0;
    bool cinematic = u_renderMode > 0.5 && u_renderMode < 1.5;
    bool ambient = u_renderMode > 1.5;
    // Four wave passes per slow orbit, with independent breathing and dust.
    float orbit = u_phase * TAU;
    float phRad = orbit * 4.0;
    float phRad2 = phRad * 2.0;

    // 1. Sample guaranteed-smooth baked 64x36 structure map (zero mipmap bugs!)
    vec2 step1 = vec2(0.032, 0.056);
    vec2 step2 = vec2(0.072, 0.125);

    float lC  = luma(texture(u_lowRes, uv).rgb);
    vec3 left = texture(u_lowRes, uv - vec2(step1.x, 0.0)).rgb;
    vec3 right = texture(u_lowRes, uv + vec2(step1.x, 0.0)).rgb;
    vec3 up = texture(u_lowRes, uv - vec2(0.0, step1.y)).rgb;
    vec3 down = texture(u_lowRes, uv + vec2(0.0, step1.y)).rgb;
    float lL1 = luma(left), lR1 = luma(right);
    float lU1 = luma(up), lD1 = luma(down);
    // Include boundaries with equal luminance but different hues.
    vec3 dx = right - left - vec3(lR1 - lL1);
    vec3 dy = down - up - vec3(lD1 - lU1);
    float chromaEdge = sqrt(dot(dx, dx) + dot(dy, dy));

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
    vec2 tang = normalize(mix(baseDir, rawTang * alignSign, 0.82 * smoothstep(0.01, 0.14, gMag)));

    // Opposing edges cancel in the gradient at the centre of narrow features.
    float relief = abs(lC - lMed) + abs(lMed - lWide);
    float contourMask = smoothstep(0.008, 0.19, gMag + 0.55 * relief + 0.32 * chromaEdge);
    float zoneMask = mix(0.12, 1.0, contourMask);

    // Gentle depth-parallax mouse tilt (NO radial color spot around cursor!)
    vec2 mouseOffset = (u_cursor - vec2(0.5)) * (1.0 - u_matteFactor);

    vec3 outBg;
    // Reversible focus transition, including Classic mode.
    float focusZoom = 1.0 - 0.016 * u_matteFactor;
    vec2 zuv = (uv - 0.5) * focusZoom + 0.5;

    if (cinematic || ambient) {
        // 2. Single-sample organic breathing + silky contour sway (ZERO double-exposure ghost spots!)
        float breath = 0.5 + 0.5 * sin(orbit * 2.0);
        float zoom = 1.0 - (ambient ? 0.024 : 0.014) * breath * (0.28 + 0.72 * lMed) * (1.0 - u_matteFactor);
        vec2 ep = smoothstep(vec2(0.0), vec2(0.09), uv) * smoothstep(vec2(0.0), vec2(0.09), 1.0 - uv);
        float swayAmp = (0.0055 * u_flowStrength) * (0.35 + 0.65 * zoneMask) * ep.x * ep.y * (1.0 - u_matteFactor);
        // Smooth travelling sine displacement along contours — razor-sharp, zero smudges!
        vec2 waveSway = tang * (sin((ambient ? orbit * 2.0 : phRad) + lWide * 4.5 + uv.x * 3.0 - uv.y * 2.0) * swayAmp * (ambient ? 1.12 : 1.0));
        vec2 breezeSway = vec2(sin(orbit + uv.y * 2.8), cos(orbit + uv.x * 2.2)) * (0.0022 * u_flowStrength * ep.x * ep.y * (1.0 - u_matteFactor));
        vec2 parallaxVec = mouseOffset * ep * ((ambient ? 0.008 : 0.009) * (0.25 + 0.75 * lMed));
        zuv = clamp((uv - 0.5) * zoom * focusZoom + 0.5 + waveSway + breezeSway - parallaxVec, 0.001, 0.999);
        outBg = texture(u_source, zuv).rgb;
    } else {
        outBg = texture(u_source, zuv).rgb;
    }

    vec3 lightLayer = vec3(0.0);
    vec3 motes = vec3(0.0);
    if (ambient) {
        // Two drifting sheets of light, warped by the wallpaper's coarse contours.
        float shadowProtect = smoothstep(0.015, 0.19, luma(outBg));
        float shape = TAU * (lWide * 0.85 + lMed * 0.44 + chromaEdge * 0.15);
        float wind = 1.6 * sin(uv.y * 3.4 + orbit) + 0.9 * cos(uv.x * 4.6 - orbit * 2.0);
        float mistPhase = shape + orbit * 2.0 + wind + uv.x * 2.2 - uv.y * 1.5;
        float sheet = smoothstep(0.26, 0.96, cos(mistPhase) * 0.5 + 0.5);
        float cloudPhase = shape * 0.68 - orbit * 3.0 + uv.x * 3.2 + uv.y * 1.6 + 0.7 * wind;
        float cloud = smoothstep(0.22, 0.95, sin(cloudPhase) * 0.5 + 0.5);
        float silver = pow(cos(mistPhase + 0.65 + 0.32 * sin(cloudPhase)) * 0.5 + 0.5, 4.0);
        float rim = silver * mix(0.22, 1.0, contourMask);
        float mist = clamp(sheet * 0.62 + cloud * 0.46 + rim * 0.25, 0.0, 1.0);
        vec3 color = samplePalette(uv.x * 0.38 + (1.0 - uv.y) * 0.32 + u_phase + mist * 0.19, u_preset);
        vec3 pearl = mix(color, vec3(0.90, 0.94, 1.0), rim * 0.45);
        float amt = clamp(u_waveOpacity * shadowProtect * mist * mix(0.66, 1.0, contourMask), 0.0, 0.78);
        lightLayer = pearl * amt * (1.0 - 0.78 * u_matteFactor);
        if (u_enableMotes > 0.5) {
            float nearMotes = dust(uv - mouseOffset * 0.022, 3.0, u_phase, 0.18);
            float farMotes = dust(uv - mouseOffset * 0.008, 6.0, u_phase * 2.0, 0.068);
            float glow = 0.32 * nearMotes + 0.42 * farMotes;
            motes = mix(color, vec3(0.90, 0.94, 1.0), 0.64) * glow
                  * shadowProtect * (0.48 + 0.52 * mist) * (1.0 - u_matteFactor);
        }
    } else {
        // 3. Dual-harmonic contour-guided waves (1x majestic ribbon + 2x shimmering caustic ripple!)
        float contPhase1 = (lMed * 1.35 + lWide * 0.85 + 0.24 * chromaEdge + uv.x * 0.21 + uv.y * 0.14) * TAU;
        vec2 phaseVec1 = vec2(cos(contPhase1), sin(contPhase1));
        vec2 timeVec1 = vec2(cos(phRad), sin(phRad));

        float wave1 = clamp(dot(phaseVec1, timeVec1) * 0.5 + 0.5, 0.0, 1.0);
        float wave1S = wave1 * wave1 * (3.0 - 2.0 * wave1);
        float crest1 = smoothstep(0.72, 1.0, wave1);

        // Secondary faster harmonic riding along finer contours (exact 2x integer cycle -> seamless!)
        float contPhase2 = (lMed * 1.65 + relief * 0.72 + 0.42 * chromaEdge + uv.x * 0.32 - uv.y * 0.24) * TAU;
        vec2 phaseVec2 = vec2(cos(contPhase2), sin(contPhase2));
        vec2 timeVec2 = vec2(cos(phRad2), sin(phRad2));
        float ripple2 = smoothstep(0.62, 0.99, dot(phaseVec2, timeVec2) * 0.5 + 0.5);

        float combinedWave = clamp(wave1S * 0.72 + ripple2 * 0.28, 0.0, 1.0);
        float combinedCrest = clamp(crest1 * 0.82 + ripple2 * wave1S * 0.34, 0.0, 1.0);

        float shadowProtect = smoothstep(0.015, 0.26, luma(outBg));

        // Subtle glass-prism chromatic refraction on bright wave crests (protected on blacks)
        if (cinematic) {
            float prismOff = 0.0014 * shadowProtect * zoneMask * combinedCrest * (1.0 - u_matteFactor);
            float rS = texture(u_source, clamp(zuv + tang * prismOff, 0.001, 0.999)).r;
            float bS = texture(u_source, clamp(zuv - tang * prismOff, 0.001, 0.999)).b;
            outBg = vec3(mix(outBg.r, rS, 0.42), outBg.g, mix(outBg.b, bS, 0.42));
        }

        // 4. Seamless 4-stop lavender-ice gradient + unmistakable living light ribbons
        float spatialSweep = uv.x * 0.48 + (1.0 - uv.y) * 0.34;
        float gradPos = fract(spatialSweep + combinedWave * 0.42 + combinedCrest * 0.22 + u_phase);
        vec3 gradColor = samplePalette(gradPos, u_preset);

        // Distinct traveling ribbon crest so wave motion is clearly visible even on bright white/sky areas
        float sharpCrest = combinedCrest * combinedCrest;
        vec3 lightColor = mix(gradColor, vec3(0.90, 0.94, 1.0), 0.26 * sharpCrest * shadowProtect);

        float ray1 = smoothstep(0.32, 0.95, sin((uv.x * 2.2 - uv.y * 1.4) * PI + orbit) * 0.5 + 0.5);
        float ray2 = smoothstep(0.40, 0.96, cos((uv.x * 1.6 + uv.y * 1.9) * PI - orbit * 2.0) * 0.5 + 0.5);
        float rays = (ray1 * 0.10 + ray2 * 0.07) * smoothstep(0.16, 0.72, lMed) * shadowProtect * float(cinematic) * (1.0 - u_matteFactor);

        // Gentle color-tint on bright/midtone wave bands + luminous Screen glow -> unmistakably alive!
        float waveAmt = clamp(zoneMask * (0.14 + 0.44 * combinedWave + 0.42 * sharpCrest) * u_waveOpacity * shadowProtect, 0.0, 0.78);
        // A contour glint passes through the midtones and vanishes at both endpoints.
        float focusBand = 1.0 - smoothstep(0.0, 0.36, abs(lMed - u_matteFactor));
        float pulse = 4.0 * u_matteFactor * (1.0 - u_matteFactor);
        waveAmt *= 1.0 - 0.66 * u_matteFactor;
        waveAmt += 0.10 * pulse * shadowProtect * focusBand * zoneMask * u_waveOpacity;
        lightLayer = lightColor * (waveAmt * 0.78) + gradColor * rays;

        // 5. Two-depth bokeh & stardust light field (uses adaptive palette colors when Auto!)
        if (cinematic && u_enableMotes > 0.5) {
            float bokeh = dust(uv - mouseOffset * 0.018, 3.0, u_phase, 0.13);
            float sparks = dust(uv - mouseOffset * 0.006, 5.0, u_phase * 2.0, 0.052);
            motes = mix(gradColor, vec3(0.88, 0.93, 1.0), 0.55)
                  * (0.24 * bokeh + 0.48 * sparks) * (0.65 + 0.35 * combinedCrest)
                  * shadowProtect * (1.0 - u_matteFactor);
        }
    }

    // Screen composite
    vec3 sc = clamp(lightLayer + motes, 0.0, 1.0);
    vec3 outColor = clamp(sc + outBg * (1.0 - sc), 0.0, 1.0);

    // 6. Clean, bright frosted Active Blur
    vec3 brightFrost = outColor + (1.0 - outColor) * vec3(0.48, 0.66, 1.0) * (u_matteOpacity * 0.08);
    outColor = mix(outColor, brightFrost, u_matteFactor);

    // 7. Interleaved gradient noise dithering (eliminates 8-bit banding)
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    outColor = clamp(outColor + dither * (1.5 / 255.0), 0.0, 1.0);

    fragColor = vec4(outColor, 1.0) * qt_Opacity;
}
