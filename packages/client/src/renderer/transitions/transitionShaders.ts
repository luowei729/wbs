/**
 * 转场效果 GLSL Shader 源码
 * 每个转场接受两个纹理（u_textureA, u_textureB）和进度值（u_progress 0-1）
 */

/**
 * 淡入淡出转场
 * 两个纹理按 alpha 值线性混合
 */
export const FADE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_textureA;
uniform sampler2D u_textureB;
uniform float u_progress;

out vec4 fragColor;

void main() {
  vec4 colorA = texture(u_textureA, v_texCoord);
  vec4 colorB = texture(u_textureB, v_texCoord);
  fragColor = mix(colorA, colorB, u_progress);
}
`;

/**
 * 滑动转场（左右/上下）
 * u_direction: 滑动方向 (x, y)
 */
export const SLIDE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_textureA;
uniform sampler2D u_textureB;
uniform float u_progress;
uniform vec2 u_direction;

out vec4 fragColor;

void main() {
  vec2 offsetA = u_direction * u_progress;
  vec2 offsetB = u_direction * (u_progress - 1.0);

  vec2 coordA = v_texCoord + offsetA;
  vec2 coordB = v_texCoord + offsetB;

  // 边界检查：超出范围显示另一侧
  if (coordA.x < 0.0 || coordA.x > 1.0 || coordA.y < 0.0 || coordA.y > 1.0) {
    if (coordB.x >= 0.0 && coordB.x <= 1.0 && coordB.y >= 0.0 && coordB.y <= 1.0) {
      fragColor = texture(u_textureB, coordB);
    } else {
      fragColor = vec4(0.0);
    }
  } else {
    fragColor = texture(u_textureA, coordA);
  }
}
`;

/**
 * 擦除转场
 * 从左到右（或从上到下）逐渐擦除 A 显示 B
 */
export const WIPE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_textureA;
uniform sampler2D u_textureB;
uniform float u_progress;

out vec4 fragColor;

void main() {
  vec4 colorA = texture(u_textureA, v_texCoord);
  vec4 colorB = texture(u_textureB, v_texCoord);

  // 根据 X 坐标和进度决定显示哪个纹理
  if (v_texCoord.x < u_progress) {
    fragColor = colorB;
  } else {
    fragColor = colorA;
  }
}
`;

/**
 * 缩放转场
 * A 缩小消失，B 放大出现
 */
export const ZOOM_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_textureA;
uniform sampler2D u_textureB;
uniform float u_progress;

out vec4 fragColor;

void main() {
  // A 缩放：从 1 放大到 2（超出屏幕消失）
  float scaleA = 1.0 + u_progress;
  vec2 center = vec2(0.5);
  vec2 coordA = (v_texCoord - center) / scaleA + center;

  // B 缩放：从 2 缩小到 1
  float scaleB = 2.0 - u_progress;
  vec2 coordB = (v_texCoord - center) / scaleB + center;

  vec4 colorA = (coordA.x >= 0.0 && coordA.x <= 1.0 && coordA.y >= 0.0 && coordA.y <= 1.0)
    ? texture(u_textureA, coordA) : vec4(0.0);
  vec4 colorB = (coordB.x >= 0.0 && coordB.x <= 1.0 && coordB.y >= 0.0 && coordB.y <= 1.0)
    ? texture(u_textureB, coordB) : vec4(0.0);

  fragColor = mix(colorA, colorB, u_progress);
}
`;
