import { FilterConfig } from '@wbs/shared';
import { ShaderManager } from '../ShaderManager';
import { QuadRenderer } from '../QuadRenderer';
import { FramebufferManager } from '../FramebufferManager';
import { QUAD_VERTEX_SHADER } from '../shaders';
import {
  BCS_FRAGMENT_SHADER,
  CHROMA_KEY_FRAGMENT_SHADER,
  GAUSSIAN_BLUR_H_FRAGMENT_SHADER,
  GAUSSIAN_BLUR_V_FRAGMENT_SHADER,
  SHARPEN_FRAGMENT_SHADER,
} from './filterShaders';

/**
 * 滤镜管线
 * 将多个滤镜串联为 Shader 链，实现多 Pass 渲染
 * 
 * 流程：
 * 1. 原始纹理 → 滤镜1 → FBO-A
 * 2. FBO-A 纹理 → 滤镜2 → FBO-B
 * 3. ... 最后一个滤镜直接渲染到屏幕（或目标 FBO）
 */
export class FilterPipeline {
  private gl: WebGL2RenderingContext;
  private shaderManager: ShaderManager;
  private quadRenderer: QuadRenderer;
  private fboManager: FramebufferManager;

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
   * 应用滤镜链到纹理
   * @param inputTexture 输入纹理
   * @param filters 滤镜配置列表
   * @param width 渲染宽度
   * @param height 渲染高度
   * @returns 滤镜处理后的纹理（如果无滤镜则返回原始纹理）
   */
  apply(inputTexture: WebGLTexture, filters: FilterConfig[], width: number, height: number): WebGLTexture {
    const enabledFilters = filters.filter(f => f.enabled);
    if (enabledFilters.length === 0) return inputTexture;

    let currentTexture = inputTexture;
    let pingPong = false;

    for (let i = 0; i < enabledFilters.length; i++) {
      const filter = enabledFilters[i];
      const isLast = i === enabledFilters.length - 1;

      // 高斯模糊需要两个 Pass（水平 + 垂直）
      if (filter.type === 'gaussian-blur') {
        const blurSize = filter.params['size'] ?? 1.0;
        // 水平 Pass
        const hFBO = this.fboManager.getOrCreate(`filter-blur-h-${i}`, width, height);
        this.fboManager.bind(hFBO);
        this.renderFilterPass(currentTexture, GAUSSIAN_BLUR_H_FRAGMENT_SHADER, {
          u_resolution: [width, height],
          u_blurSize: blurSize,
        }, width, height);
        this.fboManager.unbind(width, height);
        currentTexture = hFBO.texture;

        // 垂直 Pass
        if (!isLast) {
          const vFBO = this.fboManager.getOrCreate(`filter-blur-v-${i}`, width, height);
          this.fboManager.bind(vFBO);
          this.renderFilterPass(currentTexture, GAUSSIAN_BLUR_V_FRAGMENT_SHADER, {
            u_resolution: [width, height],
            u_blurSize: blurSize,
          }, width, height);
          this.fboManager.unbind(width, height);
          currentTexture = vFBO.texture;
        }
      } else {
        // 单 Pass 滤镜
        const fragmentShader = this.getFragmentShader(filter.type);
        if (!fragmentShader) continue;

        if (isLast) {
          // 最后一个滤镜不创建 FBO，由调用者决定渲染目标
          // 返回当前纹理，让调用者用最终 Shader 渲染
          break;
        }

        const fbo = this.fboManager.getOrCreate(`filter-${pingPong ? 'b' : 'a'}-${i}`, width, height);
        this.fboManager.bind(fbo);
        this.renderFilterPass(currentTexture, fragmentShader, filter.params, width, height);
        this.fboManager.unbind(width, height);
        currentTexture = fbo.texture;
        pingPong = !pingPong;
      }
    }

    return currentTexture;
  }

  /**
   * 渲染单个滤镜 Pass
   */
  private renderFilterPass(
    inputTexture: WebGLTexture,
    fragmentShader: string,
    params: Record<string, any>,
    width: number,
    height: number,
  ): void {
    const gl = this.gl;
    const program = this.shaderManager.getProgram(QUAD_VERTEX_SHADER, fragmentShader);
    gl.useProgram(program);

    gl.bindAttribLocation(program, 0, 'a_position');
    gl.bindAttribLocation(program, 1, 'a_texCoord');

    // 设置单位矩阵（全画布渲染）
    const identity = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'u_matrix'), false, identity);
    gl.uniform1f(gl.getUniformLocation(program, 'u_opacity'), 1.0);

    // 绑定输入纹理
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTexture);
    gl.uniform1i(gl.getUniformLocation(program, 'u_texture'), 0);

    // 设置滤镜参数
    this.setUniforms(program, params);

    // 绘制全屏四边形
    this.quadRenderer.draw();
  }

  /**
   * 设置 Shader uniform 参数
   */
  private setUniforms(program: WebGLProgram, params: Record<string, any>): void {
    const gl = this.gl;

    for (const [name, value] of Object.entries(params)) {
      const location = gl.getUniformLocation(program, `u_${name}`);
      if (!location) continue;

      if (typeof value === 'number') {
        gl.uniform1f(location, value);
      } else if (Array.isArray(value)) {
        if (value.length === 2) gl.uniform2fv(location, value);
        else if (value.length === 3) gl.uniform3fv(location, value);
        else if (value.length === 4) gl.uniform4fv(location, value);
      }
    }
  }

  /**
   * 获取滤镜类型对应的片段着色器源码
   */
  private getFragmentShader(type: string): string | null {
    switch (type) {
      case 'brightness-contrast-saturation': return BCS_FRAGMENT_SHADER;
      case 'chroma-key': return CHROMA_KEY_FRAGMENT_SHADER;
      case 'sharpen': return SHARPEN_FRAGMENT_SHADER;
      default: return null;
    }
  }

  /**
   * 清理滤镜管线的 FBO 资源
   */
  dispose(): void {
    // FBO 由 FramebufferManager 统一管理，此处无需额外操作
  }
}
