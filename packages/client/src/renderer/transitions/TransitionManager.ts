import { TransitionConfig, TransitionType } from '@wbs/shared';
import { ShaderManager } from '../ShaderManager';
import { QuadRenderer } from '../QuadRenderer';
import { FramebufferManager } from '../FramebufferManager';
import { QUAD_VERTEX_SHADER } from '../shaders';
import { RenderLayer } from '../Compositor';
import {
  FADE_FRAGMENT_SHADER,
  SLIDE_FRAGMENT_SHADER,
  WIPE_FRAGMENT_SHADER,
  ZOOM_FRAGMENT_SHADER,
} from './transitionShaders';

/**
 * 转场管理器
 * 管理场景切换时的转场动画
 * 
 * 工作方式：
 * 1. 调用 start() 开始转场
 * 2. 每帧 render() 中检查 isTransitioning()
 * 3. 如果正在转场，将两个场景渲染到 FBO 再用转场 Shader 混合
 * 4. 转场结束后自动调用回调
 */
export class TransitionManager {
  private gl: WebGL2RenderingContext;
  private shaderManager: ShaderManager;
  private quadRenderer: QuadRenderer;
  private fboManager: FramebufferManager;

  // 转场状态
  private active: boolean = false;
  private config: TransitionConfig | null = null;
  private startTime: number = 0;
  private currentLayers: RenderLayer[] = [];
  private nextLayers: RenderLayer[] = [];
  private onComplete: (() => void) | null = null;

  constructor(
    gl: WebGL2RenderingContext,
    shaderManager: ShaderManager,
    quadRenderer: QuadRenderer,
    fboManager: FramebufferManager,
  ) {
    this.gl = gl;
    this.shaderManager = shaderManager;
    this.quadRenderer = quadRenderer;
    this.fboManager = fboManager;
  }

  /**
   * 开始转场动画
   */
  start(
    config: TransitionConfig,
    currentLayers: RenderLayer[],
    nextLayers: RenderLayer[],
    onComplete: () => void,
  ): void {
    this.active = true;
    this.config = config;
    this.currentLayers = currentLayers;
    this.nextLayers = nextLayers;
    this.startTime = performance.now();
    this.onComplete = onComplete;
  }

  /**
   * 检查是否正在进行转场
   */
  isTransitioning(): boolean {
    return this.active;
  }

  /**
   * 获取当前场景图层（转场时使用）
   */
  getCurrentLayers(): RenderLayer[] {
    return this.currentLayers;
  }

  /**
   * 获取下一场景图层（转场时使用）
   */
  getNextLayers(): RenderLayer[] {
    return this.nextLayers;
  }

  /**
   * 渲染转场效果
   * 将两个 FBO 纹理用转场 Shader 混合到屏幕
   */
  render(textureA: WebGLTexture, textureB: WebGLTexture, width: number, height: number): void {
    if (!this.active || !this.config) return;

    const gl = this.gl;
    const elapsed = performance.now() - this.startTime;
    const progress = Math.min(elapsed / this.config.duration, 1.0);

    // 获取转场 Shader
    const fragmentShader = this.getFragmentShader(this.config.type);
    const program = this.shaderManager.getProgram(QUAD_VERTEX_SHADER, fragmentShader);
    gl.useProgram(program);

    gl.bindAttribLocation(program, 0, 'a_position');
    gl.bindAttribLocation(program, 1, 'a_texCoord');

    // 设置单位矩阵（全屏渲染）
    const identity = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'u_matrix'), false, identity);
    gl.uniform1f(gl.getUniformLocation(program, 'u_opacity'), 1.0);
    gl.uniform1f(gl.getUniformLocation(program, 'u_progress'), progress);

    // 绑定两个纹理
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textureA);
    gl.uniform1i(gl.getUniformLocation(program, 'u_textureA'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textureB);
    gl.uniform1i(gl.getUniformLocation(program, 'u_textureB'), 1);

    // 设置滑动方向（如果是滑动转场）
    const dirLoc = gl.getUniformLocation(program, 'u_direction');
    if (dirLoc) {
      const dir = this.getSlideDirection(this.config.type);
      gl.uniform2fv(dirLoc, dir);
    }

    // 绘制全屏四边形
    this.quadRenderer.draw();

    // 转场结束
    if (progress >= 1.0) {
      this.active = false;
      this.config = null;
      if (this.onComplete) this.onComplete();
    }
  }

  /**
   * 获取转场类型对应的片段着色器
   */
  private getFragmentShader(type: TransitionType): string {
    switch (type) {
      case 'fade': return FADE_FRAGMENT_SHADER;
      case 'slide-left':
      case 'slide-right':
      case 'slide-up':
      case 'slide-down': return SLIDE_FRAGMENT_SHADER;
      case 'wipe': return WIPE_FRAGMENT_SHADER;
      case 'zoom': return ZOOM_FRAGMENT_SHADER;
      default: return FADE_FRAGMENT_SHADER;
    }
  }

  /**
   * 获取滑动方向向量
   */
  private getSlideDirection(type: TransitionType): Float32Array {
    switch (type) {
      case 'slide-left': return new Float32Array([-1, 0]);
      case 'slide-right': return new Float32Array([1, 0]);
      case 'slide-up': return new Float32Array([0, -1]);
      case 'slide-down': return new Float32Array([0, 1]);
      default: return new Float32Array([1, 0]);
    }
  }

  dispose(): void {
    this.active = false;
  }
}
