import { SourceTransform } from '@wbs/shared';

/**
 * 2D 变换矩阵工具
 * 将源的 position/size/rotation/scale 转换为 WebGL 4x4 变换矩阵
 * 
 * 变换顺序：先缩放 -> 再旋转 -> 最后平移
 * 注意：WebGL 使用列主序矩阵
 */

/**
 * 创建 4x4 单位矩阵
 */
export function identityMatrix(): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

/**
 * 根据源变换属性计算 WebGL 变换矩阵
 * @param transform 源变换属性
 * @param canvasWidth 画布宽度（像素）
 * @param canvasHeight 画布高度（像素）
 * @returns 4x4 列主序变换矩阵
 */
export function computeTransformMatrix(
  transform: SourceTransform,
  canvasWidth: number,
  canvasHeight: number,
): Float32Array {
  // 将像素坐标转换为 NDC 坐标（-1 到 1）
  const ndcX = (transform.x / canvasWidth) * 2 - 1;
  const ndcY = 1 - (transform.y / canvasHeight) * 2; // Y 轴翻转
  const ndcW = (transform.width / canvasWidth) * 2;
  const ndcH = (transform.height / canvasHeight) * 2;

  // 缩放（将单位四边形缩放到目标尺寸的 NDC 比例）
  const sx = (ndcW / 2) * transform.scaleX;
  const sy = (ndcH / 2) * transform.scaleY;

  const cos = Math.cos(transform.rotation);
  const sin = Math.sin(transform.rotation);

  // 组合变换矩阵（列主序）
  // M = Translation * Rotation * Scale
  return new Float32Array([
    sx * cos,       sx * sin,       0, 0,
    -sy * sin,      sy * cos,       0, 0,
    0,              0,              1, 0,
    ndcX + ndcW / 2 - 1, ndcY - ndcH / 2 + 1, 0, 1,
  ]);
}
