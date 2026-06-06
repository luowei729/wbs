/**
 * 四边形渲染器
 * 负责渲染纹理贴图的四边形（两个三角形组成的矩形）
 * 通过变换矩阵控制位置、缩放、旋转
 */
export class QuadRenderer {
  private gl: WebGL2RenderingContext;
  // 顶点数组对象（VAO），存储顶点和纹理坐标的绑定关系
  private vao: WebGLVertexArrayObject;
  // 顶点缓冲区
  private positionBuffer: WebGLBuffer;
  // 纹理坐标缓冲区
  private texCoordBuffer: WebGLBuffer;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;

    // 创建 VAO
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('无法创建 VAO');
    this.vao = vao;
    gl.bindVertexArray(vao);

    // 单位四边形顶点（两个三角形组成矩形）
    // 从 (-1,-1) 到 (1,1)，覆盖整个 NDC 空间
    const positions = new Float32Array([
      -1, -1,  // 左下
       1, -1,  // 右下
      -1,  1,  // 左上
       1,  1,  // 右上
    ]);

    // 纹理坐标（对应四边形四个角）
    const texCoords = new Float32Array([
      0, 1,  // 左下
      1, 1,  // 右下
      0, 0,  // 左上
      1, 0,  // 右上
    ]);

    // 创建并填充位置缓冲区
    this.positionBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // 创建并填充纹理坐标缓冲区
    this.texCoordBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
  }

  /**
   * 渲染四边形（Triangle Strip 方式，4 个顶点 = 2 个三角形）
   */
  draw(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /**
   * 绑定 VAO（供 Shader 设置 attribute 位置时使用）
   */
  bind(): void {
    this.gl.bindVertexArray(this.vao);
  }

  /**
   * 解绑 VAO
   */
  unbind(): void {
    this.gl.bindVertexArray(null);
  }

  /**
   * 销毁 GPU 资源
   */
  dispose(): void {
    const gl = this.gl;
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.positionBuffer);
    gl.deleteBuffer(this.texCoordBuffer);
  }
}
