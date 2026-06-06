/**
 * 滤镜 GLSL Shader 源码集合
 * 每个滤镜是一个 Fragment Shader，接受 u_texture 输入
 * 通过 FilterPipeline 串联多个滤镜实现多 Pass 渲染
 */

/**
 * 亮度/对比度/饱和度滤镜
 * u_brightness: -1 到 1（0 为原始）
 * u_contrast: -1 到 1（0 为原始）
 * u_saturation: -1 到 1（0 为原始）
 */
export const BCS_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_texture;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;

out vec4 fragColor;

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  // 亮度调整：直接加减 RGB 值
  color.rgb += u_brightness;

  // 对比度调整：以 0.5 为中心缩放
  color.rgb = (color.rgb - 0.5) * (1.0 + u_contrast) + 0.5;

  // 饱和度调整：基于灰度值插值
  float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  color.rgb = mix(vec3(gray), color.rgb, 1.0 + u_saturation);

  // 限制范围到 0-1
  color.rgb = clamp(color.rgb, 0.0, 1.0);
  fragColor = vec4(color.rgb, color.a * v_opacity);
}
`;

/**
 * 色度键（绿幕抠像）滤镜
 * u_keyColor: 要抠除的颜色（RGB，0-1）
 * u_threshold: 抠除阈值
 * u_smoothing: 边缘平滑度
 */
export const CHROMA_KEY_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_texture;
uniform vec3 u_keyColor;
uniform float u_threshold;
uniform float u_smoothing;

out vec4 fragColor;

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  // 计算像素颜色与键色的距离
  float dist = distance(color.rgb, u_keyColor);

  // 根据阈值和平滑度计算 alpha
  float alpha = smoothstep(u_threshold, u_threshold + u_smoothing, dist);

  fragColor = vec4(color.rgb, color.a * alpha * v_opacity);
}
`;

/**
 * 高斯模糊滤镜（水平 Pass）
 * u_resolution: 纹理分辨率
 * u_blurSize: 模糊半径
 */
export const GAUSSIAN_BLUR_H_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_blurSize;

out vec4 fragColor;

// 9 点高斯权重
const float weight[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);

void main() {
  vec2 texelSize = 1.0 / u_resolution;
  vec4 result = texture(u_texture, v_texCoord) * weight[0];

  for (int i = 1; i < 5; i++) {
    float offset = float(i) * u_blurSize * texelSize.x;
    result += texture(u_texture, v_texCoord + vec2(offset, 0.0)) * weight[i];
    result += texture(u_texture, v_texCoord - vec2(offset, 0.0)) * weight[i];
  }

  fragColor = vec4(result.rgb, result.a * v_opacity);
}
`;

/**
 * 高斯模糊滤镜（垂直 Pass）
 */
export const GAUSSIAN_BLUR_V_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_blurSize;

out vec4 fragColor;

const float weight[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);

void main() {
  vec2 texelSize = 1.0 / u_resolution;
  vec4 result = texture(u_texture, v_texCoord) * weight[0];

  for (int i = 1; i < 5; i++) {
    float offset = float(i) * u_blurSize * texelSize.y;
    result += texture(u_texture, v_texCoord + vec2(0.0, offset)) * weight[i];
    result += texture(u_texture, v_texCoord - vec2(0.0, offset)) * weight[i];
  }

  fragColor = vec4(result.rgb, result.a * v_opacity);
}
`;

/**
 * 锐化滤镜
 * u_sharpness: 锐化强度（0-1）
 */
export const SHARPEN_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in float v_opacity;

uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_sharpness;

out vec4 fragColor;

void main() {
  vec2 texelSize = 1.0 / u_resolution;

  // 3x3 锐化核
  vec4 center = texture(u_texture, v_texCoord);
  vec4 top = texture(u_texture, v_texCoord + vec2(0.0, -texelSize.y));
  vec4 bottom = texture(u_texture, v_texCoord + vec2(0.0, texelSize.y));
  vec4 left = texture(u_texture, v_texCoord + vec2(-texelSize.x, 0.0));
  vec4 right = texture(u_texture, v_texCoord + vec2(texelSize.x, 0.0));

  // 锐化 = 原始 + sharpness * (原始 - 周围平均)
  vec4 blurred = (top + bottom + left + right) * 0.25;
  vec4 result = center + u_sharpness * (center - blurred);

  fragColor = vec4(clamp(result.rgb, 0.0, 1.0), center.a * v_opacity);
}
`;
