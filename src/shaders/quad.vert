in vec4 position;
in vec2 texcoord;

uniform mat4 modelViewProjectionMatrix;

out vec2 v_uv;

void main()
{
    gl_Position = modelViewProjectionMatrix * position;
    v_uv = texcoord;
}
