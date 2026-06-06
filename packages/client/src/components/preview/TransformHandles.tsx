/**
 * 变换手柄组件
 * 选中源时渲染：矩形边框 + 8 个缩放手柄 + 1 个旋转手柄
 * 使用 SVG 渲染，所有坐标基于容器像素（与 Canvas 显示坐标对齐）
 * 
 * 手柄类型：
 * - 4 个角手柄 (nw/ne/sw/se)：同时调整宽和高
 * - 4 个边手柄 (n/s/e/w)：只调整一个维度
 * - 1 个旋转手柄：顶部中央上方
 */

import { SourceTransform } from '@wbs/shared';
import { HandleDirection } from './DragController';

/** 手柄配置 */
interface HandleInfo {
  id: HandleDirection;
  /** 归一化位置 (0-1) 相对于源矩形 */
  nx: number;
  ny: number;
  cursor: string;
}

/** 8 个缩放手柄定义 */
const HANDLES: HandleInfo[] = [
  { id: 'nw', nx: 0,    ny: 0,    cursor: 'nwse-resize' },
  { id: 'n',  nx: 0.5,  ny: 0,    cursor: 'ns-resize' },
  { id: 'ne', nx: 1,    ny: 0,    cursor: 'nesw-resize' },
  { id: 'e',  nx: 1,    ny: 0.5,  cursor: 'ew-resize' },
  { id: 'se', nx: 1,    ny: 1,    cursor: 'nwse-resize' },
  { id: 's',  nx: 0.5,  ny: 1,    cursor: 'ns-resize' },
  { id: 'sw', nx: 0,    ny: 1,    cursor: 'nesw-resize' },
  { id: 'w',  nx: 0,    ny: 0.5,  cursor: 'ew-resize' },
];

/** 手柄尺寸（px） */
const HANDLE_SIZE = 8;
const HANDLE_HALF = HANDLE_SIZE / 2;

/** 旋转手柄距离源上边缘的距离（px） */
const ROTATE_OFFSET = 24;

interface TransformHandlesProps {
  /** 源的变换属性 */
  transform: SourceTransform;
  /** 源矩形左上角在容器中的屏幕坐标 */
  screenX: number;
  screenY: number;
  /** 源在屏幕上显示的宽高 */
  screenWidth: number;
  screenHeight: number;
  /** 旋转手柄 mousedown 回调 */
  onRotateStart: (e: React.MouseEvent) => void;
  /** 缩放手柄 mousedown 回调 */
  onResizeStart: (e: React.MouseEvent, direction: HandleDirection) => void;
}

/**
 * 变换手柄渲染组件
 * 根据源的位置、尺寸和旋转角度渲染选框和手柄
 */
export function TransformHandles({
  transform,
  screenX,
  screenY,
  screenWidth,
  screenHeight,
  onRotateStart,
  onResizeStart,
}: TransformHandlesProps) {
  // 旋转中心 = 源矩形中心
  const cx = screenX + screenWidth / 2;
  const cy = screenY + screenHeight / 2;
  const rotationDeg = (transform.rotation * 180) / Math.PI;

  // 旋转手柄屏幕坐标：从中心向"上方"偏移（考虑旋转）
  const rotRad = transform.rotation;
  const rotateHandleX = cx + (-(screenHeight / 2 + ROTATE_OFFSET)) * Math.sin(rotRad);
  const rotateHandleY = cy - (screenHeight / 2 + ROTATE_OFFSET) * Math.cos(rotRad);

  return (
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
      {/* 旋转组：以源中心为原点旋转 */}
      <g transform={`rotate(${rotationDeg}, ${cx}, ${cy})`}>

        {/* 选中矩形边框 */}
        <rect
          x={screenX}
          y={screenY}
          width={screenWidth}
          height={screenHeight}
          fill="none"
          stroke="#6366f1"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          opacity={0.9}
        />

        {/* 8 个缩放手柄 */}
        {HANDLES.map((h) => {
          const hx = screenX + h.nx * screenWidth - HANDLE_HALF;
          const hy = screenY + h.ny * screenHeight - HANDLE_HALF;
          return (
            <rect
              key={h.id}
              x={hx}
              y={hy}
              width={HANDLE_SIZE}
              height={HANDLE_SIZE}
              fill="white"
              stroke="#6366f1"
              strokeWidth={1.5}
              style={{ cursor: h.cursor, pointerEvents: 'auto' }}
              onMouseDown={(e) => {
                e.stopPropagation();
                onResizeStart(e, h.id);
              }}
            />
          );
        })}

        {/* 旋转手柄连接线：从顶部中点向上延伸 */}
        <line
          x1={screenX + screenWidth / 2}
          y1={screenY}
          x2={screenX + screenWidth / 2}
          y2={screenY - ROTATE_OFFSET + 4}
          stroke="#6366f1"
          strokeWidth={1}
          opacity={0.7}
        />
      </g>

      {/* 旋转手柄（圆形，独立于旋转组以保持圆形外观） */}
      <circle
        cx={rotateHandleX}
        cy={rotateHandleY}
        r={6}
        fill="#6366f1"
        stroke="white"
        strokeWidth={1.5}
        style={{ cursor: 'grab', pointerEvents: 'auto' }}
        onMouseDown={(e) => {
          e.stopPropagation();
          onRotateStart(e);
        }}
      />
      {/* 旋转图标：在圆内画一个小箭头 */}
      <text
        x={rotateHandleX}
        y={rotateHandleY + 1}
        textAnchor="middle"
        dominantBaseline="middle"
        fill="white"
        fontSize={9}
        style={{ pointerEvents: 'none', userSelect: 'none' }}
      >
        ↻
      </text>
    </svg>
  );
}
