#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float u_components;
};

layout(binding = 1) uniform sampler2D u_lowRes;

float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
    vec2 uv = qt_TexCoord0;
    // Use the two original sampling radii on the baked 64x36 structure map.
    vec2 step1 = vec2(0.032, 0.056);
    vec2 step2 = vec2(0.072, 0.125);

    float lC = luma(texture(u_lowRes, uv).rgb);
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

    // Opposing edges cancel in the gradient at the centre of narrow features.
    float relief = abs(lC - lMed) + abs(lMed - lWide);
    float contourMask = smoothstep(0.008, 0.19, gMag + 0.55 * relief + 0.32 * chromaEdge);

    if (u_components < 0.5) {
        fragColor = vec4(lC, lMed, lWide, contourMask);
    } else {
        fragColor = vec4(grad * 0.5 + 0.5, chromaEdge, relief);
    }
}
