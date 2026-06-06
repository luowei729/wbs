/**
 * 基础 GLSL Shader 源码
 * 包含顶点着色器和片段着色器的基础实现
 */

/**
 * 基础顶点着色器
 * 接收顶点位置和纹理坐标，应用变换矩阵
 * u_matrix: 4x4 变换矩阵（包含位置、缩放、旋转）
 * u_opacity: 源不透明度
 */
export const QUAD_VERTEX_SHADER = `#version 300 es
precision highp float;

// 单位四边形顶点（-1 到 1），由 JS 端传入
in vec2 a_position;
// 纹理坐标（0 到 1）
in vec2 a_texCoord;

// 变换矩阵：将单位四边形变换到目标位置和尺寸
uniform mat4 u_matrix;
// 不透明度
uniform float u_opacity;

// 传递给片段着色器的纹理坐标
out vec2 v_texCoord;
// 传递给片段着色器的不透明度
out float v_opacity;

void main() {
  // 应用变换矩阵计算最终顶点位置
  gl_Position = u_matrix * vec4(a_position, 0.0, 1.0);
  // 传递纹理坐标
  v_texCoord = a_texCoord;
  // 传递不透明度
  v_opacity = u_opacity;
}
`;

/**
 * 基础纹理片段着色器
 * 从纹理采样颜色并应用不透明度
 */
export const TEXTURE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_texture;

out vec4 fragColor;

void main() {
  // 从纹理采样颜色并应用不透明度
  vec4 color = texture(u_texture, v_texCoord);
  fragColor = vec4(color.rgb, color.a * v_opacity);
}
`;

/**
 * 纯色片段着色器
 * 不使用纹理，直接输出指定颜色
 */
export const SOLID_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform vec4 u_color;

out vec4 fragColor;

void main() {
  fragColor = vec4(u_color.rgb, u_color.a * v_opacity);
}
`;
