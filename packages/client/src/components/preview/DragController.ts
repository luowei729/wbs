/**
 * 拖拽控制器
 * 统一处理源的移动、缩放、旋转三种拖拽交互
 * 使用 document-level 的 mousemove/mouseup 确保拖拽不丢失事件
 * 
 * 工作流程：
 * 1. mousedown 时调用 start()，记录初始状态
 * 2. mousemove 时实时计算并更新 sourceStore 中的 transform
 * 3. mouseup 时调用 finish() 提交最终值，清理事件监听
 */

import { SourceTransform } from '@wbs/shared';
import { SourceConfig } from '@wbs/shared';
import { screenToCanvas } from './coordinateUtils';
import { computeMoveSnap } from './SnapGuide';
import { SnapLine } from './SnapGuide';

/** 拖拽操作类型 */
export type DragType = 'move' | 'resize' | 'rotate';

/** 缩放手柄方向（8 个） */
export type HandleDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** 拖拽过程中的实时回调 */
export interface DragCallbacks {
  /** 每帧更新时回调：当前 transform + 吸附辅助线 */
  onUpdate: (transform: Partial<SourceTransform>, guides: SnapLine[]) => void;
  /** 拖拽结束回调：最终 transform */
  onFinish: (transform: Partial<SourceTransform>) => void;
}

/** Canvas 默认尺寸常量 */
const CANVAS_W = 1280;
const CANVAS_H = 720;

export class DragController {
  private dragType: DragType;
  private handleDir: HandleDirection | null;
  private sourceId: string;
  private sceneId: string;
  private startTransform: SourceTransform;
  private startMouseScreen: { x: number; y: number };
  private callbacks: DragCallbacks;
  private containerEl: HTMLElement;
  private canvasWidth: number;
  private canvasHeight: number;
  private initialAspectRatio: number;
  private otherSources: SourceConfig[];
  private shiftKey: boolean = false;

  // document-level 事件引用（用于移除）
  private onMouseMove: (e: MouseEvent) => void;
  private onMouseUp: (e: MouseEvent) => void;

  constructor(
    dragType: DragType,
    handleDir: HandleDirection | null,
    sourceId: string,
    sceneId: string,
    initialTransform: SourceTransform,
    startMouseScreen: { x: number; y: number },
    callbacks: DragCallbacks,
    containerEl: HTMLElement,
    canvasWidth: number = CANVAS_W,
    canvasHeight: number = CANVAS_H,
    otherSources: SourceConfig[] = [],
  ) {
    this.dragType = dragType;
    this.handleDir = handleDir;
    this.sourceId = sourceId;
    this.sceneId = sceneId;
    this.startTransform = { ...initialTransform };
    this.startMouseScreen = { ...startMouseScreen };
    this.callbacks = callbacks;
    this.containerEl = containerEl;
    this.canvasWidth = canvasWidth;
    this.canvasHeight = canvasHeight;
    this.initialAspectRatio = initialTransform.width / initialTransform.height;
    this.otherSources = otherSources;

    // 绑定 document 级别事件（确保鼠标移出元素后仍能跟踪）
    this.onMouseMove = this.handleMouseMove.bind(this);
    this.onMouseUp = this.handleMouseUp.bind(this);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mouseup', this.onMouseUp);
  }

  /** 处理鼠标移动 */
  private handleMouseMove(e: MouseEvent): void {
    this.shiftKey = e.shiftKey;
    const currentScreen = {
      x: e.clientX - this.containerEl.getBoundingClientRect().left,
      y: e.clientY - this.containerEl.getBoundingClientRect().top,
    };

    let newTransform: Partial<SourceTransform>;
    let guides: SnapLine[] = [];

    switch (this.dragType) {
      case 'move':
        ({ transform: newTransform, guides } = this.computeMove(currentScreen));
        break;
      case 'resize':
        ({ transform: newTransform, guides } = this.computeResize(currentScreen));
        break;
      case 'rotate':
        newTransform = this.computeRotate(currentScreen);
        break;
      default:
        return;
    }

    this.callbacks.onUpdate(newTransform, guides);
  }

  /** 处理鼠标松开：提交最终值 */
  private handleMouseUp(e: MouseEvent): void {
    const currentScreen = {
      x: e.clientX - this.containerEl.getBoundingClientRect().left,
      y: e.clientY - this.containerEl.getBoundingClientRect().top,
    };

    let finalTransform: Partial<SourceTransform>;
    switch (this.dragType) {
      case 'move':
        finalTransform = this.computeMove(currentScreen).transform;
        break;
      case 'resize':
        finalTransform = this.computeResize(currentScreen).transform;
        break;
      case 'rotate':
        finalTransform = this.computeRotate(currentScreen);
        break;
      default:
        finalTransform = {};
    }

    this.callbacks.onFinish(finalTransform);
    this.cleanup();
  }

  /** 移动计算：屏幕 delta → canvas delta → 吸附修正 */
  private computeMove(currentScreen: { x: number; y: number }): {
    transform: Partial<SourceTransform>;
    guides: SnapLine[];
  } {
    // 起点和当前点的 canvas 坐标
    const startCanvas = screenToCanvas(
      this.startMouseScreen.x, this.startMouseScreen.y,
      this.containerEl, this.canvasWidth, this.canvasHeight,
    );
    const currentCanvas = screenToCanvas(
      currentScreen.x, currentScreen.y,
      this.containerEl, this.canvasWidth, this.canvasHeight,
    );

    // canvas 坐标偏移量
    const dx = currentCanvas.x - startCanvas.x;
    const dy = currentCanvas.y - startCanvas.y;

    const newX = this.startTransform.x + dx;
    const newY = this.startTransform.y + dy;

    // 吸附检测
    const snap = computeMoveSnap(
      newX, newY,
      this.startTransform.width, this.startTransform.height,
      this.sourceId, this.otherSources,
    );

    return {
      transform: { x: snap.x, y: snap.y },
      guides: snap.guides,
    };
  }

  /** 缩放计算：根据手柄方向调整宽高，Shift 保持宽高比 */
  private computeResize(currentScreen: { x: number; y: number }): {
    transform: Partial<SourceTransform>;
    guides: SnapLine[];
  } {
    const startCanvas = screenToCanvas(
      this.startMouseScreen.x, this.startMouseScreen.y,
      this.containerEl, this.canvasWidth, this.canvasHeight,
    );
    const currentCanvas = screenToCanvas(
      currentScreen.x, currentScreen.y,
      this.containerEl, this.canvasWidth, this.canvasHeight,
    );

    // 鼠标移动的 canvas delta
    const dxCanvas = currentCanvas.x - startCanvas.x;
    const dyCanvas = currentCanvas.y - startCanvas.y;

    // 将 delta 投影到源的局部坐标系（处理旋转）
    const rotation = this.startTransform.rotation;
    const cosR = Math.cos(-rotation);
    const sinR = Math.sin(-rotation);
    const localDx = dxCanvas * cosR - dyCanvas * sinR;
    const localDy = dxCanvas * sinR + dyCanvas * cosR;

    let newW = this.startTransform.width;
    let newH = this.startTransform.height;
    let newX = this.startTransform.x;
    let newY = this.startTransform.y;

    const dir = this.handleDir!;

    // 根据手柄方向分配局部 delta 到宽高
    if (dir.includes('e')) newW += localDx;
    if (dir.includes('w')) { newW -= localDx; }
    if (dir.includes('s')) newH += localDy;
    if (dir.includes('n')) { newH -= localDy; }

    // Shift 保持宽高比
    if (this.shiftKey) {
      if (dir === 'n' || dir === 's') {
        newW = newH * this.initialAspectRatio;
      } else if (dir === 'e' || dir === 'w') {
        newH = newW / this.initialAspectRatio;
      } else {
        // 角手柄：按较大的变化量等比缩放
        const wRatio = newW / this.startTransform.width;
        const hRatio = newH / this.startTransform.height;
        if (Math.abs(wRatio - 1) > Math.abs(hRatio - 1)) {
          newH = newW / this.initialAspectRatio;
        } else {
          newW = newH * this.initialAspectRatio;
        }
      }
    }

    // 最小尺寸限制
    newW = Math.max(10, newW);
    newH = Math.max(10, newH);

    // 计算位置偏移，保持对侧边缘固定
    const wDelta = newW - this.startTransform.width;
    const hDelta = newH - this.startTransform.height;

    // 在 canvas 坐标系中计算位置偏移（考虑旋转）
    const cosRot = Math.cos(rotation);
    const sinRot = Math.sin(rotation);

    if (dir.includes('w')) {
      // 左边缩放：右侧固定，位置向左移动
      const posDxCanvas = -wDelta * cosRot;
      const posDyCanvas = -wDelta * sinRot;
      newX = this.startTransform.x + posDxCanvas;
      newY = this.startTransform.y + posDyCanvas;
    }
    if (dir.includes('n')) {
      // 上边缩放：底部固定，位置向上移动
      const posDxCanvas = hDelta * sinRot;
      const posDyCanvas = -hDelta * cosRot;
      newX = newX + posDxCanvas;
      newY = newY + posDyCanvas;
    }

    return {
      transform: { x: newX, y: newY, width: newW, height: newH },
      guides: [],
    };
  }

  /** 旋转计算：鼠标相对源中心的角度 */
  private computeRotate(currentScreen: { x: number; y: number }): Partial<SourceTransform> {
    const currentCanvas = screenToCanvas(
      currentScreen.x, currentScreen.y,
      this.containerEl, this.canvasWidth, this.canvasHeight,
    );

    // 源中心在 canvas 中的坐标
    const centerX = this.startTransform.x + this.startTransform.width / 2;
    const centerY = this.startTransform.y + this.startTransform.height / 2;

    // 鼠标相对中心的角度（atan2: 正右 = 0，顺时针增加）
    const dx = currentCanvas.x - centerX;
    const dy = currentCanvas.y - centerY;
    let angle = Math.atan2(dy, dx);

    // 按住 Shift 时以 15° 步进吸附
    if (this.shiftKey) {
      const step = (15 * Math.PI) / 180;
      angle = Math.round(angle / step) * step;
    }

    return { rotation: angle };
  }

  /** 清理事件监听 */
  private cleanup(): void {
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseup', this.onMouseUp);
  }

  /** 外部强制中止拖拽 */
  cancel(): void {
    this.cleanup();
  }
}
