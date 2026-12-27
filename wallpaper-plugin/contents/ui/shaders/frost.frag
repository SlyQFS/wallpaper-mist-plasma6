#version 440
#extension GL_GOOGLE_include_directive : require

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float u_phase;
    float u_aspect;
    float u_renderMode;
    float u_preset;
    float u_enableMotes;
    float u_strength;
};

layout(binding = 1) uniform sampler2D u_source;
layout(binding = 2) uniform sampler2D u_lowRes;
#include "light.glsl"

void main() {
    vec2 uv = qt_TexCoord0;
    vec3 base = texture(u_source, uv).rgb;
    float y = luma(base);
    float t = TAU * u_phase;
    // Follow the smooth glass itself. Keep the original palette between light passes.
    float shape = TAU * y;
    float hue = u_phase + 0.55 * y + 0.26 * uv.x;
    float light;
    vec3 fringe = vec3(1.0);
    if (u_renderMode < 0.5) {
        float wave = 0.5 + 0.5 * cos(1.5 * shape + uv.x - 4.0 * t);
        light = 0.52 * wave * wave;
    } else if (u_renderMode < 1.5) {
        float ray1 = smoothstep(0.32, 0.95, sin((uv.x * 2.2 - uv.y * 1.4) * PI + 2.0 * t) * 0.5 + 0.5);
        float ray2 = smoothstep(0.40, 0.96, cos((uv.x * 1.6 + uv.y * 1.9) * PI - 3.0 * t) * 0.5 + 0.5);
        light = (0.31 * ray1 + 0.22 * ray2) * smoothstep(0.08, 0.52, y);
        if (u_enableMotes > 0.5) {
            light += 0.46 * dust(uv, 3.0, u_phase, 0.17)
                   + 0.58 * dust(uv, 5.0, u_phase * 2.0, 0.085);
        }
    } else if (u_renderMode < 2.5) {
        float wind = 1.4 * sin(2.0 * t + 3.0 * uv.y);
        float mist = 0.5 + 0.3 * sin(shape * 0.60 + wind + 2.0 * t)
                         + 0.2 * cos(4.0 * uv.x - wind - 3.0 * t);
        light = 0.56 * mist * mist;
    } else {
        // The same split reflection as Nacre, with no uniform tint or image displacement.
        float tilt = dot(uv - 0.5, vec2(cos(t), sin(t))) * 3.0;
        float angle = shape * 0.62 + 1.65 * tilt - 3.0 * t;
        fringe = 0.5 + 0.5 * cos(vec3(angle) + vec3(-0.32, 0.28, 0.0));
        fringe *= fringe;
        fringe *= fringe;
        fringe.b = max(fringe.b, max(fringe.r, fringe.g));
        hue = angle / TAU + u_phase + 0.35 * y;
        light = 0.70;
    }
    vec3 color = samplePalette(hue, u_preset);
    // Retain a colored highlight, without washing out the underlying glass.
    color -= 0.62 * min(color.r, min(color.g, color.b));
    vec3 glow = color * fringe * (u_strength * light * smoothstep(0.025, 0.38, y));
    fragColor = vec4(base + (1.0 - base) * glow, 1.0) * qt_Opacity;
}
