/**
 * 源交互覆盖层
 * 透明 DOM 层叠加在 Canvas 上方，实现 OBS 风格的源交互
 * 
 * 功能：
 * 1. 点击命中检测：从顶层到底层遍历，选中第一个被点击的源
 * 2. 渲染选中框和手柄（TransformHandles）
 * 3. 处理拖拽开始事件，委托给 DragController
 * 4. 渲染吸附辅助线
 * 
 * 坐标系：
 * - 鼠标事件坐标 → 相对容器的屏幕坐标 → canvasToScreen/screenToCanvas 转换
 * - 命中检测使用 canvas 坐标（考虑旋转的反向投影）
 */

import { useRef, useEffect, useState, useCallback } from 'react';
import { SourceConfig, SourceTransform } from '@wbs/shared';
import { useSceneStore } from '@/stores/sceneStore';
import { screenToCanvas, canvasToScreen, getCanvasDisplayRect } from './coordinateUtils';
import { TransformHandles } from './TransformHandles';
import { DragController, HandleDirection } from './DragController';
import { SnapLine } from './SnapGuide';

/** Canvas 默认像素尺寸 */
const CANVAS_W = 1280;
const CANVAS_H = 720;

/**
 * 辅助函数：将部分 transform 更新合并到 store 中
 * DragController 返回 Partial<SourceTransform>，需要先读取当前完整 transform 再合并
 * 避免覆盖 transform 中未修改的字段
 */
function applyTransformUpdate(
  sceneId: string,
  sourceId: string,
  partial: Partial<SourceTransform>,
) {
  const store = useSceneStore.getState();
  const scene = store.scenes.find((s) => s.id === sceneId);
  const src = scene?.sources.find((s) => s.id === sourceId);
  if (src) {
    store.updateSource(sceneId, sourceId, {
      transform: { ...src.transform, ...partial },
    });
  }
}

interface SourceOverlayProps {
  /** 包裹 canvas 的容器 DOM 元素 */
  containerRef: React.RefObject<HTMLDivElement>;
}

/**
 * 命中检测：检查 canvas 坐标点是否在源的矩形范围内
 * 支持旋转：将点击坐标反向旋转后检查轴对齐矩形
 * 
 * @param cx canvas x 坐标
 * @param cy canvas y 坐标
 * @param t 源的变换属性
 * @returns true 如果命中
 */
function hitTestSource(cx: number, cy: number, t: SourceTransform): boolean {
  // 源的中心点
  const centerX = t.x + t.width / 2;
  const centerY = t.y + t.height / 2;
  // 将点击坐标反向旋转，转换到源的局部坐标系
  const dx = cx - centerX;
  const dy = cy - centerY;
  const cos = Math.cos(-t.rotation);
  const sin = Math.sin(-t.rotation);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;
  // 检查是否在轴对齐矩形内（半宽/半高）
  return Math.abs(localX) <= t.width / 2 && Math.abs(localY) <= t.height / 2;
}

/**
 * 源交互覆盖层组件
 */
export function SourceOverlay({ containerRef }: SourceOverlayProps) {
  const scenes = useSceneStore((s) => s.scenes);
  const activeSceneId = useSceneStore((s) => s.activeSceneId);
  const selectedSourceId = useSceneStore((s) => s.selectedSourceId);
  const selectSource = useSceneStore((s) => s.selectSource);

  const activeScene = scenes.find((s) => s.id === activeSceneId);
  const sources = activeScene?.sources ?? [];
  const selectedSource = sources.find((s) => s.id === selectedSourceId);

  // 拖拽控制器引用（用于清理）
  const dragRef = useRef<DragController | null>(null);
  // 实时吸附辅助线
  const [guides, setGuides] = useState<SnapLine[]>([]);
  // 容器尺寸变化时重新计算显示区域
  const [, setContainerSize] = useState({ w: 0, h: 0 });

  // 监听容器尺寸变化（object-contain 下影响坐标映射）
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      setContainerSize({ w: container.clientWidth, h: container.clientHeight });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);

  // 组件卸载时清理拖拽
  useEffect(() => {
    return () => { dragRef.current?.cancel(); };
  }, []);

  // 场景或选中源变化时清除残留的拖拽状态
  useEffect(() => {
    setGuides([]);
  }, [activeSceneId, selectedSourceId]);

  /**
   * 获取鼠标相对于容器的屏幕坐标
   */
  const getLocalPos = useCallback((e: React.MouseEvent | MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, [containerRef]);

  /**
   * 容器鼠标按下：命中检测 + 开始移动拖拽
   */
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return; // 只处理左键
    const container = containerRef.current;
    if (!container || !activeSceneId) return;

    const localPos = getLocalPos(e);
    const canvasPos = screenToCanvas(localPos.x, localPos.y, container, CANVAS_W, CANVAS_H);

    // 从最上层（数组末尾）向下遍历，找到第一个命中的源
    let hitId: string | null = null;
    for (let i = sources.length - 1; i >= 0; i--) {
      const src = sources[i];
      if (!src.visible || src.locked) continue;
      if (hitTestSource(canvasPos.x, canvasPos.y, src.transform)) {
        hitId = src.id;
        break;
      }
    }

    if (hitId) {
      selectSource(hitId);
      const src = sources.find((s) => s.id === hitId)!;

      // 启动移动拖拽
      dragRef.current?.cancel();
      dragRef.current = new DragController(
        'move', null,
        hitId, activeSceneId,
        { ...src.transform },
        localPos,
        {
          onUpdate: (t, g) => {
            applyTransformUpdate(activeSceneId, hitId!, t);
            setGuides(g);
          },
          onFinish: (t) => {
            applyTransformUpdate(activeSceneId, hitId!, t);
            setGuides([]);
          },
        },
        container, CANVAS_W, CANVAS_H, sources,
      );
    } else {
      // 点击空白区域取消选中
      selectSource(null);
    }
  }, [containerRef, activeSceneId, sources, selectSource, getLocalPos]);

  /**
   * 缩放手柄 mousedown：启动缩放拖拽
   */
  const handleResizeStart = useCallback((e: React.MouseEvent, direction: HandleDirection) => {
    if (!selectedSource || !activeSceneId || !containerRef.current) return;
    const localPos = getLocalPos(e);

    dragRef.current?.cancel();
    dragRef.current = new DragController(
      'resize', direction,
      selectedSource.id, activeSceneId,
      { ...selectedSource.transform },
      localPos,
      {
        onUpdate: (t, g) => {
          applyTransformUpdate(activeSceneId, selectedSource.id, t);
          setGuides(g);
        },
        onFinish: (t) => {
          applyTransformUpdate(activeSceneId, selectedSource.id, t);
          setGuides([]);
        },
      },
      containerRef.current, CANVAS_W, CANVAS_H, sources,
    );
  }, [selectedSource, activeSceneId, containerRef, sources, getLocalPos]);

  /**
   * 旋转手柄 mousedown：启动旋转拖拽
   */
  const handleRotateStart = useCallback((e: React.MouseEvent) => {
    if (!selectedSource || !activeSceneId || !containerRef.current) return;
    const localPos = getLocalPos(e);

    dragRef.current?.cancel();
    dragRef.current = new DragController(
      'rotate', null,
      selectedSource.id, activeSceneId,
      { ...selectedSource.transform },
      localPos,
      {
        onUpdate: (t) => {
          applyTransformUpdate(activeSceneId, selectedSource.id, t);
        },
        onFinish: (t) => {
          applyTransformUpdate(activeSceneId, selectedSource.id, t);
        },
      },
      containerRef.current, CANVAS_W, CANVAS_H, sources,
    );
  }, [selectedSource, activeSceneId, containerRef, sources, getLocalPos]);

  // 计算选中源的屏幕坐标（用于 TransformHandles）
  let handlesProps = null;
  if (selectedSource && containerRef.current) {
    const t = selectedSource.transform;
    const topLeft = canvasToScreen(t.x, t.y, containerRef.current, CANVAS_W, CANVAS_H);
    const bottomRight = canvasToScreen(
      t.x + t.width, t.y + t.height, containerRef.current, CANVAS_W, CANVAS_H,
    );
    handlesProps = {
      transform: t,
      screenX: topLeft.x,
      screenY: topLeft.y,
      screenWidth: bottomRight.x - topLeft.x,
      screenHeight: bottomRight.y - topLeft.y,
    };
  }

  // 辅助线渲染：canvas 坐标 → 屏幕坐标
  const displayRect = containerRef.current
    ? getCanvasDisplayRect(containerRef.current, CANVAS_W, CANVAS_H)
    : null;
  const scale = displayRect ? displayRect.width / CANVAS_W : 1;

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        pointerEvents: 'auto',
        overflow: 'hidden',
      }}
      onMouseDown={handleMouseDown}
    >
      {/* 选中手柄和边框 */}
      {handlesProps && (
        <TransformHandles
          {...handlesProps}
          onResizeStart={handleResizeStart}
          onRotateStart={handleRotateStart}
        />
      )}

      {/* 吸附辅助线 */}
      {guides.length > 0 && displayRect && (
        <svg
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            overflow: 'visible',
          }}
        >
          {guides.map((g, i) => {
            if (g.direction === 'vertical') {
              const sx = displayRect.x + g.position * scale;
              return (
                <line
                  key={i}
                  x1={sx} y1={displayRect.y}
                  x2={sx} y2={displayRect.y + displayRect.height}
                  stroke="#f43f5e" strokeWidth={1} strokeDasharray="4 3"
                />
              );
            } else {
              const sy = displayRect.y + g.position * scale;
              return (
                <line
                  key={i}
                  x1={displayRect.x} y1={sy}
                  x2={displayRect.x + displayRect.width} y2={sy}
                  stroke="#f43f5e" strokeWidth={1} strokeDasharray="4 3"
                />
              );
            }
          })}
        </svg>
      )}
    </div>
  );
}
