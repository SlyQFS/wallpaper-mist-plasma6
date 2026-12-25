// Seam-free, zero-trig luminous contour-guided wave shader (< 0.4% GPU)
// Features:
//   - Continuous unit-circle vector phase (cos, sin) from Rust -> ZERO wrap seams
//   - Full-spectrum spatial + temporal 4-stop gradient LUT sweep
//   - Subtle cursor light-breathing on empty desktop
//   - Matte frosted glass veil for frozen Active Blur state
//   - Interleaved gradient noise dithering (eliminates 8-bit banding)

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_flowField;   // 128x72 RGBA8 from Rust (RG: unit phase vec, B: contour mask, A: luma)
uniform sampler2D u_gradientLut; // 256x1 RGBA8 cyclic 4-stop gradient

uniform vec2 u_timeVec;          // (cos(phase), sin(phase)) smoothly eased on CPU
uniform vec4 u_params;           // x: waveOpacity, y: edgeStrength, z: breath, w: gradShift
uniform vec2 u_matteParams;      // x: matteFactor (0..1), y: matteOpacity (0..0.6)
uniform vec4 u_cursor;           // xy: normalized cursor UV, z: glowStrength, w: aspect

void main()
{
    vec4 flow = texture(u_flowField, clamp(v_uv, 0.004, 0.996));
    vec2 phaseVec = normalize(flow.rg * 2.0 - 1.0 + vec2(1e-5, 0.0));
    float zoneMask = flow.b;
    float smoothLuma = flow.a;

    // 1. Primary contour wave via dot product (ZERO sin/cos/atan per pixel!)
    float waveDot = dot(phaseVec, u_timeVec);
    float wave = clamp(waveDot * 0.5 + 0.5, 0.0, 1.0);
    float waveSmooth = wave * wave * (3.0 - 2.0 * wave);

    // 2. Orthogonal gentle secondary crest riding smoothly along the same contour
    float crossDot = phaseVec.x * u_timeVec.y - phaseVec.y * u_timeVec.x;
    float crest = smoothstep(0.16, 0.95, crossDot * 0.5 + 0.5);

    // 3. Subtle cursor light-breathing (only active on empty desktop)
    vec2 cDelta = (v_uv - u_cursor.xy) * vec2(u_cursor.w, 1.0);
    float cDist = dot(cDelta, cDelta);
    float cursorHalo = exp(-cDist * 14.0) * u_cursor.z;

    // 4. Full-spectrum spatial + temporal gradient sweep
    float spatialSweep = v_uv.x * 0.42 + (1.0 - v_uv.y) * 0.30;
    float gradPos = fract(spatialSweep + waveSmooth * 0.38 + crest * 0.18 + u_params.w + cursorHalo * 0.12);
    vec3 gradColor = texture(u_gradientLut, vec2(gradPos, 0.5)).rgb;
    vec3 lightColor = mix(gradColor, vec3(0.86, 0.93, 0.99), 0.22 * crest + 0.16 * cursorHalo);

    float zoneWeight = clamp(zoneMask * u_params.y + cursorHalo * 0.45, 0.0, 1.0);
    float lumaKeep = 0.68 + 0.32 * smoothLuma;
    float alpha = clamp(zoneWeight * (0.24 + 0.48 * waveSmooth + 0.28 * crest) * u_params.x * u_params.z * lumaKeep, 0.0, 0.78);

    // 5. Matte frosted veil for Active Blur behind windows
    float gLuma = dot(gradColor, vec3(0.2126, 0.7152, 0.0722));
    vec3 matteColor = mix(vec3(0.56, 0.58, 0.64), mix(vec3(gLuma), gradColor, 0.26), 0.45);
    float matteF = u_matteParams.x;
    float matteOp = u_matteParams.y;
    vec3 outColor = mix(lightColor * alpha, matteColor * matteOp, matteF);
    float outAlpha = mix(alpha, matteOp, matteF);

    // 6. Lightweight interleaved gradient noise dithering (eliminates 8-bit banding)
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    outColor = clamp(outColor + dither * (1.5 / 255.0), 0.0, 1.0);

    fragColor = vec4(outColor, outAlpha);
}
