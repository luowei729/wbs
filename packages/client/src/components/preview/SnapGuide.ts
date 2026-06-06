/**
 * 吸附对齐辅助线
 * 在拖拽移动/缩放源时，检测画布边缘、中心线、其他源边缘的对齐关系
 * 当偏差在阈值内时自动吸附，并返回需要显示的辅助线
 */

import { SourceConfig } from '@wbs/shared';

/** 吸附阈值（canvas 像素） */
export const SNAP_THRESHOLD = 5;

/** 画布默认尺寸 */
const CANVAS_W = 1280;
const CANVAS_H = 720;

/** 辅助线方向 */
export type SnapLineDirection = 'horizontal' | 'vertical';

/** 单条辅助线 */
export interface SnapLine {
  direction: SnapLineDirection;
  position: number;       // canvas 坐标（px）
  start: number;          // 辅助线起始点（垂直线为 y 范围，水平线为 x 范围）
  end: number;
}

/** 吸附计算结果 */
export interface SnapResult {
  x: number;              // 修正后的 x
  y: number;              // 修正后的 y
  guides: SnapLine[];     // 需要渲染的辅助线列表
}

/**
 * 计算移动源时的吸附修正
 * 检测源的 4 条边（left/right/top/bottom）与画布边缘、中心线、其他源边缘的对齐
 * @param x 源的新 x 坐标（canvas px）
 * @param y 源的新 y 坐标（canvas px）
 * @param w 源的宽度
 * @param h 源的高度
 * @param sourceId 当前操作的源 ID（排除自身）
 * @param otherSources 场景中其他可见源列表
 */
export function computeMoveSnap(
  x: number,
  y: number,
  w: number,
  h: number,
  sourceId: string,
  otherSources: SourceConfig[],
): SnapResult {
  const guides: SnapLine[] = [];
  let snappedX = x;
  let snappedY = y;
  let minDx = SNAP_THRESHOLD + 1;
  let minDy = SNAP_THRESHOLD + 1;

  // 当前源的 4 条边和中心坐标
  const srcLeft = x;
  const srcRight = x + w;
  const srcTop = y;
  const srcBottom = y + h;
  const srcCenterX = x + w / 2;
  const srcCenterY = y + h / 2;

  // 所有需要检测的垂直参考线（x 坐标）：画布边缘 + 中心
  const verticalTargets = [0, CANVAS_W / 2, CANVAS_W];
  // 所有需要检测的水平参考线（y 坐标）：画布边缘 + 中心
  const horizontalTargets = [0, CANVAS_H / 2, CANVAS_H];

  // 加入其他源的边缘
  for (const other of otherSources) {
    if (other.id === sourceId || !other.visible) continue;
    const { x: ox, y: oy, width: ow, height: oh } = other.transform;
    verticalTargets.push(ox, ox + ow, ox + ow / 2);
    horizontalTargets.push(oy, oy + oh, oy + oh / 2);
  }

  // 检测垂直吸附（x 方向）：源的 left/right/center 与参考线对齐
  for (const target of verticalTargets) {
    // 左边缘吸附
    const dLeft = Math.abs(srcLeft - target);
    if (dLeft < minDx) {
      minDx = dLeft;
      snappedX = target;
    }
    // 右边缘吸附
    const dRight = Math.abs(srcRight - target);
    if (dRight < minDx) {
      minDx = dRight;
      snappedX = target - w;
    }
    // 中心线吸附
    const dCenter = Math.abs(srcCenterX - target);
    if (dCenter < minDx) {
      minDx = dCenter;
      snappedX = target - w / 2;
    }
  }

  // 检测水平吸附（y 方向）：源的 top/bottom/center 与参考线对齐
  for (const target of horizontalTargets) {
    const dTop = Math.abs(srcTop - target);
    if (dTop < minDy) {
      minDy = dTop;
      snappedY = target;
    }
    const dBottom = Math.abs(srcBottom - target);
    if (dBottom < minDy) {
      minDy = dBottom;
      snappedY = target - h;
    }
    const dCenterY = Math.abs(srcCenterY - target);
    if (dCenterY < minDy) {
      minDy = dCenterY;
      snappedY = target - h / 2;
    }
  }

  // 生成辅助线（仅在发生吸附时）
  if (minDx <= SNAP_THRESHOLD) {
    guides.push({
      direction: 'vertical',
      position: snappedX,  // 辅助线 x = 吸附后的左边缘
      start: 0,
      end: CANVAS_H,
    });
  }
  if (minDy <= SNAP_THRESHOLD) {
    guides.push({
      direction: 'horizontal',
      position: snappedY,
      start: 0,
      end: CANVAS_W,
    });
  }

  return { x: snappedX, y: snappedY, guides };
}

/**
 * 计算缩放源时的边缘吸附（仅吸附位置，不改变宽高逻辑）
 * 用于缩放手柄拖拽后对结果位置进行吸附修正
 */
export function computeResizeSnap(
  x: number,
  y: number,
  w: number,
  h: number,
  sourceId: string,
  otherSources: SourceConfig[],
): SnapResult {
  // 缩放时只对边缘做吸附，不做中心吸附
  const guides: SnapLine[] = [];
  let snappedX = x;
  let snappedY = y;
  let snappedW = w;
  let snappedH = h;
  let minDx = SNAP_THRESHOLD + 1;
  let minDy = SNAP_THRESHOLD + 1;

  const edges = [
    { x: 0 }, { x: CANVAS_W },
    { y: 0 }, { y: CANVAS_H },
  ];

  // 其他源边缘
  for (const other of otherSources) {
    if (other.id === sourceId || !other.visible) continue;
    const { x: ox, y: oy, width: ow, height: oh } = other.transform;
    edges.push({ x: ox }, { x: ox + ow }, { y: oy }, { y: oy + oh });
  }

  // 右边/下边吸附
  for (const edge of edges) {
    if (edge.x !== undefined) {
      const dRight = Math.abs((x + w) - edge.x);
      if (dRight < minDx) {
        minDx = dRight;
        snappedW = edge.x - x;
      }
      const dLeft = Math.abs(x - edge.x);
      if (dLeft < minDx) {
        minDx = dLeft;
        snappedX = edge.x;
        snappedW = w + (x - edge.x);
      }
    }
    if (edge.y !== undefined) {
      const dBottom = Math.abs((y + h) - edge.y);
      if (dBottom < minDy) {
        minDy = dBottom;
        snappedH = edge.y - y;
      }
      const dTop = Math.abs(y - edge.y);
      if (dTop < minDy) {
        minDy = dTop;
        snappedY = edge.y;
        snappedH = h + (y - edge.y);
      }
    }
  }

  if (minDx <= SNAP_THRESHOLD) {
    guides.push({ direction: 'vertical', position: snappedX, start: 0, end: CANVAS_H });
  }
  if (minDy <= SNAP_THRESHOLD) {
    guides.push({ direction: 'horizontal', position: snappedY, start: 0, end: CANVAS_W });
  }

  return { x: snappedX, y: snappedY, guides };
}
