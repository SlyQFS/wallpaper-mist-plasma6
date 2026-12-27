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
