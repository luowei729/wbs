/**
 * Shader 管理器
 * 负责编译、缓存和切换 GLSL Shader 程序
 * 避免重复编译相同 Shader，提升性能
 */
export class ShaderManager {
  private gl: WebGL2RenderingContext;
  // 缓存已编译的 Shader 程序，key 为顶点+片段源码的哈希
  private programCache: Map<string, WebGLProgram> = new Map();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  /**
   * 获取或创建 Shader 程序
   * 先查缓存，命中则直接返回，否则编译并缓存
   */
  getProgram(vertexSource: string, fragmentSource: string): WebGLProgram {
    const key = this.hashKey(vertexSource, fragmentSource);
    const cached = this.programCache.get(key);
    if (cached) return cached;

    const program = this.createProgram(vertexSource, fragmentSource);
    this.programCache.set(key, program);
    return program;
  }

  /**
   * 编译顶点 + 片段 Shader 并链接为程序
   */
  private createProgram(vertexSource: string, fragmentSource: string): WebGLProgram {
    const gl = this.gl;

    const vertexShader = this.compileShader(gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, fragmentSource);

    const program = gl.createProgram();
    if (!program) throw new Error('无法创建 WebGL 程序');

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    // 链接失败时抛出详细错误信息
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const error = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Shader 链接失败: ${error}`);
    }

    // 清理单独的 Shader 对象
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    return program;
  }

  /**
   * 编译单个 Shader
   */
  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('无法创建 Shader');

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader 编译失败: ${error}\n源码:\n${source}`);
    }

    return shader;
  }

  /**
   * 生成 Shader 缓存 key（简单拼接源码）
   */
  private hashKey(vSrc: string, fSrc: string): string {
    return vSrc + '|||' + fSrc;
  }

  /**
   * 销毁所有缓存的程序
   */
  dispose(): void {
    const gl = this.gl;
    for (const program of this.programCache.values()) {
      gl.deleteProgram(program);
    }
    this.programCache.clear();
  }
}
