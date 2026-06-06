import { ShaderManager } from './ShaderManager';
import { TextureManager } from './TextureManager';
import { QuadRenderer } from './QuadRenderer';
import { FramebufferManager } from './FramebufferManager';
import { Compositor, RenderLayer } from './Compositor';
import { FilterPipeline } from './filters/FilterPipeline';
import { TransitionManager } from './transitions/TransitionManager';

/**
 * WebGL 2.0 渲染引擎主类
 * 整合所有子系统，提供统一的渲染接口
 * 
 * 使用方式：
 * 1. 创建引擎实例（传入 canvas）
 * 2. 通过 textureManager 管理纹理
 * 3. 调用 render(layers) 渲染一帧
 */
export class WebGLRenderer {
  /** WebGL 2.0 上下文 */
  public readonly gl: WebGL2RenderingContext;
  /** Shader 管理器 */
  public readonly shaderManager: ShaderManager;
  /** 纹理管理器 */
  public readonly textureManager: TextureManager;
  /** 四边形渲染器 */
  public readonly quadRenderer: QuadRenderer;
  /** 帧缓冲管理器 */
  public readonly framebufferManager: FramebufferManager;
  /** 多图层合成器 */
  public readonly compositor: Compositor;
  /** 滤镜管线 */
  public readonly filterPipeline: FilterPipeline;
  /** 转场管理器 */
  public readonly transitionManager: TransitionManager;

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    // 获取 WebGL 2.0 上下文
    const gl = canvas.getContext('webgl2', {
      alpha: true,          // 支持透明
      premultipliedAlpha: false,
      antialias: true,      // 抗锯齿
      preserveDrawingBuffer: true, // 允许 captureStream 读取
    });
    if (!gl) throw new Error('WebGL 2.0 不可用，请使用 Chrome/Edge 浏览器');
    this.gl = gl;

    // 初始化各子系统
    this.shaderManager = new ShaderManager(gl);
    this.textureManager = new TextureManager(gl);
    this.quadRenderer = new QuadRenderer(gl);
    this.framebufferManager = new FramebufferManager(gl);
    this.compositor = new Compositor(gl, this.shaderManager, this.quadRenderer);
    this.filterPipeline = new FilterPipeline(gl, this.shaderManager, this.quadRenderer, this.framebufferManager);
    this.transitionManager = new TransitionManager(gl, this.shaderManager, this.quadRenderer, this.framebufferManager);

    // 设置初始视口
    this.resize();
  }

  /**
   * 调整画布尺寸和视口
   * 在窗口大小变化时调用
   */
  resize(): void {
    const gl = this.gl;
    const width = this.canvas.width;
    const height = this.canvas.height;
    gl.viewport(0, 0, width, height);
    this.compositor.setCanvasSize(width, height);
  }

  /**
   * 渲染一帧
   * 1. 清屏
   * 2. 如果有转场正在进行，渲染到 FBO 并混合
   * 3. 否则直接渲染所有图层
   */
  render(layers: RenderLayer[]): void {
    const gl = this.gl;

    // 清除颜色缓冲
    gl.clearColor(0.12, 0.12, 0.18, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 检查是否正在进行转场
    if (this.transitionManager.isTransitioning()) {
      this.renderWithTransition(layers);
    } else {
      // 直接渲染所有图层
      this.compositor.render(layers);
    }
  }

  /**
   * 带转场的渲染
   * 将当前场景和下一场景分别渲染到 FBO，然后用转场 Shader 混合
   */
  private renderWithTransition(currentLayers: RenderLayer[]): void {
    const width = this.canvas.width;
    const height = this.canvas.height;

    // 获取两个 FBO
    const currentFBO = this.framebufferManager.getOrCreate('transition-current', width, height);
    const nextFBO = this.framebufferManager.getOrCreate('transition-next', width, height);

    // 渲染当前场景到 FBO
    this.framebufferManager.bind(currentFBO);
    this.gl.clearColor(0.12, 0.12, 0.18, 1.0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    this.compositor.render(this.transitionManager.getCurrentLayers());
    this.framebufferManager.unbind(width, height);

    // 渲染下一场景到 FBO
    this.framebufferManager.bind(nextFBO);
    this.gl.clearColor(0.12, 0.12, 0.18, 1.0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    this.compositor.render(this.transitionManager.getNextLayers());
    this.framebufferManager.unbind(width, height);

    // 用转场 Shader 混合两个 FBO 的纹理到屏幕
    this.transitionManager.render(currentFBO.texture, nextFBO.texture, width, height);
  }

  /**
   * 销毁引擎，释放所有 GPU 资源
   */
  dispose(): void {
    this.textureManager.dispose();
    this.quadRenderer.dispose();
    this.framebufferManager.dispose();
    this.shaderManager.dispose();
    this.filterPipeline.dispose();
    this.transitionManager.dispose();
  }
}
