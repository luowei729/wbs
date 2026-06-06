/**
 * 纹理管理器
 * 管理 WebGL 纹理的创建、更新和销毁
 * 支持从视频帧、图片、Canvas 等来源上传纹理
 */
export class TextureManager {
  private gl: WebGL2RenderingContext;
  // 缓存已创建的纹理，key 为外部标识
  private textures: Map<string, WebGLTexture> = new Map();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  /**
   * 创建或更新纹理
   * 如果纹理已存在则更新数据，否则创建新纹理
   */
  createOrUpdate(
    key: string,
    source: TexImageSource | null,
    width: number,
    height: number,
  ): WebGLTexture {
    const gl = this.gl;
    let texture = this.textures.get(key);

    if (!texture) {
      texture = gl.createTexture();
      if (!texture) throw new Error('无法创建纹理');
      this.textures.set(key, texture);
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);

    if (source) {
      // 从图像源（HTMLImageElement, HTMLVideoElement, ImageBitmap 等）上传纹理
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } else {
      // 创建空白纹理（用于纯色源等场景）
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    // 设置纹理参数：线性过滤 + 边缘夹紧
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, null);
    return texture;
  }

  /**
   * 从像素数据创建纹理（用于纯色/渐变填充）
   */
  createFromPixels(key: string, pixels: Uint8Array, width: number, height: number): WebGLTexture {
    const gl = this.gl;
    let texture = this.textures.get(key);

    if (!texture) {
      texture = gl.createTexture();
      if (!texture) throw new Error('无法创建纹理');
      this.textures.set(key, texture);
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);

    return texture;
  }

  /**
   * 获取缓存的纹理
   */
  get(key: string): WebGLTexture | undefined {
    return this.textures.get(key);
  }

  /**
   * 删除指定纹理
   */
  remove(key: string): void {
    const gl = this.gl;
    const texture = this.textures.get(key);
    if (texture) {
      gl.deleteTexture(texture);
      this.textures.delete(key);
    }
  }

  /**
   * 销毁所有纹理
   */
  dispose(): void {
    const gl = this.gl;
    for (const texture of this.textures.values()) {
      gl.deleteTexture(texture);
    }
    this.textures.clear();
  }
}
