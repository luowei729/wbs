/**
 * 帧缓冲管理器
 * 管理离屏渲染用的 FBO（Framebuffer Object）
 * 用于滤镜链的多 Pass 渲染和转场效果的场景混合
 */
export interface FBOEntry {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

export class FramebufferManager {
  private gl: WebGL2RenderingContext;
  // 缓存的 FBO，key 为标识名
  private fbos: Map<string, FBOEntry> = new Map();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  /**
   * 获取或创建 FBO
   * 如果尺寸变化则重新创建
   */
  getOrCreate(key: string, width: number, height: number): FBOEntry {
    const existing = this.fbos.get(key);
    // 尺寸匹配直接返回
    if (existing && existing.width === width && existing.height === height) {
      return existing;
    }

    // 尺寸变化，先销毁旧的
    if (existing) {
      this.destroy(key);
    }

    return this.create(key, width, height);
  }

  /**
   * 创建 FBO + 关联纹理
   */
  private create(key: string, width: number, height: number): FBOEntry {
    const gl = this.gl;

    // 创建纹理作为 FBO 的颜色附件
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // 创建帧缓冲并关联纹理
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

    // 验证 FBO 完整性
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`FBO 不完整: ${status}`);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const entry: FBOEntry = { framebuffer, texture, width, height };
    this.fbos.set(key, entry);
    return entry;
  }

  /**
   * 销毁指定 FBO
   */
  destroy(key: string): void {
    const gl = this.gl;
    const entry = this.fbos.get(key);
    if (entry) {
      gl.deleteFramebuffer(entry.framebuffer);
      gl.deleteTexture(entry.texture);
      this.fbos.delete(key);
    }
  }

  /**
   * 绑定 FBO 并设置视口
   */
  bind(entry: FBOEntry): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, entry.framebuffer);
    gl.viewport(0, 0, entry.width, entry.height);
  }

  /**
   * 解绑 FBO（回到默认帧缓冲）
   */
  unbind(canvasWidth: number, canvasHeight: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvasWidth, canvasHeight);
  }

  /**
   * 销毁所有 FBO
   */
  dispose(): void {
    for (const key of [...this.fbos.keys()]) {
      this.destroy(key);
    }
  }
}
