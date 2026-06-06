/**
 * 坐标映射工具
 * 在 Canvas 像素坐标和屏幕 DOM 坐标之间进行转换
 * Canvas 使用 object-contain 缩放，需要计算实际显示区域和缩放比
 */

/** 矩形区域 */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 获取 Canvas 在容器中的实际显示区域
 * 模拟 object-contain 的缩放逻辑：保持宽高比居中显示
 * @param container 包裹 canvas 的容器元素
 * @param canvasWidth canvas 内部像素宽度（如 1280）
 * @param canvasHeight canvas 内部像素高度（如 720）
 */
export function getCanvasDisplayRect(
  container: HTMLElement,
  canvasWidth: number = 1280,
  canvasHeight: number = 720,
): Rect {
  const cw = container.clientWidth;
  const ch = container.clientHeight;
  // 容器与 canvas 的宽高比
  const containerRatio = cw / ch;
  const canvasRatio = canvasWidth / canvasHeight;

  let displayW: number, displayH: number;
  // 根据宽高比决定约束方向：容器更"窄"则按宽度缩放，否则按高度
  if (containerRatio > canvasRatio) {
    // 高度约束：显示高度等于容器高度，宽度按比例缩放
    displayH = ch;
    displayW = ch * canvasRatio;
  } else {
    // 宽度约束：显示宽度等于容器宽度，高度按比例缩放
    displayW = cw;
    displayH = cw / canvasRatio;
  }

  // 居中偏移量（letterbox/pillarbox 区域）
  const offsetX = (cw - displayW) / 2;
  const offsetY = (ch - displayH) / 2;

  return { x: offsetX, y: offsetY, width: displayW, height: displayH };
}

/**
 * Canvas 像素坐标 → 屏幕 DOM 坐标（相对于容器左上角）
 * 用于将源的位置/尺寸映射到 overlay 上渲染手柄和边框
 */
export function canvasToScreen(
  canvasX: number,
  canvasY: number,
  container: HTMLElement,
  canvasWidth: number = 1280,
  canvasHeight: number = 720,
): { x: number; y: number } {
  const rect = getCanvasDisplayRect(container, canvasWidth, canvasHeight);
  const scaleX = rect.width / canvasWidth;
  const scaleY = rect.height / canvasHeight;
  return {
    x: rect.x + canvasX * scaleX,
    y: rect.y + canvasY * scaleY,
  };
}

/**
 * 屏幕 DOM 坐标（相对于容器左上角）→ Canvas 像素坐标
 * 用于将鼠标点击位置映射回 canvas 坐标进行命中检测
 */
export function screenToCanvas(
  screenX: number,
  screenY: number,
  container: HTMLElement,
  canvasWidth: number = 1280,
  canvasHeight: number = 720,
): { x: number; y: number } {
  const rect = getCanvasDisplayRect(container, canvasWidth, canvasHeight);
  const scaleX = rect.width / canvasWidth;
  const scaleY = rect.height / canvasHeight;
  return {
    x: (screenX - rect.x) / scaleX,
    y: (screenY - rect.y) / scaleY,
  };
}

/**
 * 获取 canvas 显示区域的缩放比例（1 canvas 像素 = 多少 screen 像素）
 * 用于在 DragController 中将屏幕鼠标 delta 转换为 canvas delta
 */
export function getDisplayScale(
  container: HTMLElement,
  canvasWidth: number = 1280,
  canvasHeight: number = 720,
): number {
  const rect = getCanvasDisplayRect(container, canvasWidth, canvasHeight);
  return rect.width / canvasWidth;
}
