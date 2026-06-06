import { useRef, useEffect } from 'react';
import { WebGLRenderer } from '@/renderer';
import { useSceneStore } from '@/stores/sceneStore';
import { SourceManager } from '@/sources/SourceManager';
import { RenderLayer } from '@/renderer/Compositor';
import { SourceOverlay } from './SourceOverlay';

/**
 * 预览画布组件
 * 核心预览区域，使用 WebGL 渲染引擎合成所有源
 * 通过 requestAnimationFrame 循环持续渲染
 * 
 * 布局结构：
 * - 外层相对定位容器（作为 overlay 的定位基准）
 * - Canvas 元素（WebGL 渲染）
 * - SourceOverlay（透明 DOM 层，处理交互）
 */
export function PreviewCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const sourceManagerRef = useRef<SourceManager>(new SourceManager());
  const animFrameRef = useRef<number>(0);
  // 跟踪创建失败的源 ID，避免渲染循环中无限重试
  const failedSourcesRef = useRef<Set<string>>(new Set());

  // 使用 ref 存储最新 store 数据，解决渲染循环闭包问题
  const scenesRef = useRef(useSceneStore.getState().scenes);
  const activeSceneIdRef = useRef(useSceneStore.getState().activeSceneId);

  // 订阅 store 变化，同步更新 ref
  useEffect(() => {
    const unsub = useSceneStore.subscribe((state) => {
      scenesRef.current = state.scenes;
      activeSceneIdRef.current = state.activeSceneId;
    });
    return unsub;
  }, []);

  /** 初始化 WebGL 渲染器 + 启动渲染循环 */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // 设置 Canvas 像素分辨率
    canvas.width = 1280;
    canvas.height = 720;

    try {
      rendererRef.current = new WebGLRenderer(canvas);
    } catch (e) {
      console.error('WebGL 初始化失败:', e);
    }

    // 启动渲染循环 - 通过 ref 读取最新 store 状态
    const renderLoop = () => {
      const renderer = rendererRef.current;
      if (renderer) {
        const activeScene = scenesRef.current.find((s) => s.id === activeSceneIdRef.current);
        if (activeScene) {
          const layers = buildRenderLayers(
            activeScene.sources,
            renderer,
            sourceManagerRef.current,
            failedSourcesRef.current,
          );
          renderer.render(layers);
        }
      }
      animFrameRef.current = requestAnimationFrame(renderLoop);
    };
    animFrameRef.current = requestAnimationFrame(renderLoop);

    // 清理时销毁所有源实例和失败记录
    return () => {
      cancelAnimationFrame(animFrameRef.current);
      rendererRef.current?.dispose();
      sourceManagerRef.current.destroyAll();
      failedSourcesRef.current.clear();
    };
  }, []);

  /** 响应画布大小变化 */
  useEffect(() => {
    const handleResize = () => {
      rendererRef.current?.resize();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    // 相对定位容器：Canvas + Overlay 叠加
    <div ref={containerRef} className="relative w-full h-full flex items-center justify-center">
      <canvas
        ref={canvasRef}
        className="w-full h-full object-contain"
        width={1280}
        height={720}
      />
      {/* 交互覆盖层：叠加在 Canvas 上方，处理选中/拖拽/缩放/旋转 */}
      <SourceOverlay containerRef={containerRef} />
    </div>
  );
}

/**
 * 从场景源配置构建 WebGL 渲染图层列表
 * 每个源对应一个 RenderLayer，按数组顺序排列（后面的在上面）
 * 
 * 源实例创建策略：
 * - 首次遇到新源时异步创建（SourceManager.createSource）
 * - 创建失败时记录到 failedSources，避免渲染循环无限重试
 * - 源列表变化时（删除/重新添加）会重置失败记录
 */
function buildRenderLayers(
  sources: import('@wbs/shared').SourceConfig[],
  renderer: WebGLRenderer,
  sourceManager: SourceManager,
  failedSources: Set<string>,
): RenderLayer[] {
  return sources
    .filter((s) => s.visible)
    .map((source, index) => {
      // 获取或创建源实例
      let instance = sourceManager.get(source.id);
      if (!instance && !failedSources.has(source.id) && !sourceManager.isPending(source.id)) {
        // 异步创建源实例，pending 追踪防止重复调用
        sourceManager.createSource(source.id, source.type, source.properties)
          .catch((err) => {
            console.warn(`源 "${source.name}" 创建失败:`, err?.message || err);
            failedSources.add(source.id);
          });
      }

      // 获取视频帧用于上传纹理
      const frame = instance?.getFrame();
      let texture: WebGLTexture | null = null;

      if (frame) {
        const size = instance!.getIntrinsicSize();
        texture = renderer.textureManager.createOrUpdate(source.id, frame, size.width, size.height);
      }

      return {
        id: source.id,
        texture,
        color: source.type === 'color'
          ? [0.2, 0.2, 0.3, 1.0] as [number, number, number, number]
          : undefined,
        transform: source.transform,
        visible: source.visible,
        zIndex: index,
      };
    });
}
