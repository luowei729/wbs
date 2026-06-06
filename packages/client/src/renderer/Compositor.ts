import { SourceTransform } from '@wbs/shared';
import { ShaderManager } from './ShaderManager';
import { QuadRenderer } from './QuadRenderer';
import { QUAD_VERTEX_SHADER, TEXTURE_FRAGMENT_SHADER, SOLID_FRAGMENT_SHADER } from './shaders';
import { computeTransformMatrix } from './Transform';

/**
 * 渲染图层定义
 * 每个图层对应一个源的渲染信息
 */
export interface RenderLayer {
  id: string;
  texture: WebGLTexture | null;   // 纹理（null 表示纯色）
  color?: [number, number, number, number]; // 纯色 RGBA (0-1)
  transform: SourceTransform;
  visible: boolean;
  zIndex: number;                  // 图层排序（越大越靠上）
}

/**
 * 多图层合成器
 * 按 z-order 排序，依次渲染每个图层到画布
 * 支持纹理贴图和纯色填充两种模式
 */
export class Compositor {
  private gl: WebGL2RenderingContext;
  private shaderManager: ShaderManager;
  private quadRenderer: QuadRenderer;
  // 画布尺寸（像素）
  private canvasWidth: number = 1280;
  private canvasHeight: number = 720;

  constructor(gl: WebGL2RenderingContext, shaderManager: ShaderManager, quadRenderer: QuadRenderer) {
    this.gl = gl;
    this.shaderManager = shaderManager;
    this.quadRenderer = quadRenderer;
  }

  /**
   * 更新画布尺寸
   */
  setCanvasSize(width: number, height: number): void {
    this.canvasWidth = width;
    this.canvasHeight = height;
  }

  /**
   * 渲染所有图层
   * 按 zIndex 升序排列（先渲染底层，后渲染上层）
   */
  render(layers: RenderLayer[]): void {
    const gl = this.gl;

    // 启用混合，支持透明
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // 按 zIndex 排序（小到大，先绘制底层）
    const sorted = [...layers].filter(l => l.visible).sort((a, b) => a.zIndex - b.zIndex);

    for (const layer of sorted) {
      if (layer.texture) {
        this.renderTexturedLayer(layer);
      } else if (layer.color) {
        this.renderSolidLayer(layer);
      }
    }
  }

  /**
   * 渲染纹理图层
   */
  private renderTexturedLayer(layer: RenderLayer): void {
    const gl = this.gl;
    const program = this.shaderManager.getProgram(QUAD_VERTEX_SHADER, TEXTURE_FRAGMENT_SHADER);
    gl.useProgram(program);

    // 设置 attribute 位置绑定
    gl.bindAttribLocation(program, 0, 'a_position');
    gl.bindAttribLocation(program, 1, 'a_texCoord');

    // 计算变换矩阵
    const matrix = computeTransformMatrix(layer.transform, this.canvasWidth, this.canvasHeight);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'u_matrix'), false, matrix);
    gl.uniform1f(gl.getUniformLocation(program, 'u_opacity'), layer.transform.opacity);

    // 绑定纹理到纹理单元 0
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, layer.texture);
    gl.uniform1i(gl.getUniformLocation(program, 'u_texture'), 0);

    // 绘制四边形
    this.quadRenderer.draw();
  }

  /**
   * 渲染纯色图层
   */
  private renderSolidLayer(layer: RenderLayer): void {
    const gl = this.gl;
    const program = this.shaderManager.getProgram(QUAD_VERTEX_SHADER, SOLID_FRAGMENT_SHADER);
    gl.useProgram(program);

    gl.bindAttribLocation(program, 0, 'a_position');
    gl.bindAttribLocation(program, 1, 'a_texCoord');

    const matrix = computeTransformMatrix(layer.transform, this.canvasWidth, this.canvasHeight);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'u_matrix'), false, matrix);
    gl.uniform1f(gl.getUniformLocation(program, 'u_opacity'), layer.transform.opacity);
    gl.uniform4fv(gl.getUniformLocation(program, 'u_color'), layer.color!);

    this.quadRenderer.draw();
  }
}
