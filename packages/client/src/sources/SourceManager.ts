import { SourceType } from '@wbs/shared';

/**
 * 源管理器
 * 管理所有源的生命周期（创建/更新/销毁）
 * 每个源类型有对应的采集逻辑，统一通过此管理器获取视频帧
 */

/** 源实例接口 */
export interface SourceInstance {
  id: string;
  type: SourceType;
  /** 获取当前视频帧（用于上传纹理） */
  getFrame(): TexImageSource | null;
  /** 获取源的固有尺寸 */
  getIntrinsicSize(): { width: number; height: number };
  /** 获取音频流（如果有） */
  getAudioTrack(): MediaStreamTrack | null;
  /** 销毁源，释放资源 */
  destroy(): void;
}

/**
 * 摄像头源 - getUserMedia 采集
 */
export class CameraSource implements SourceInstance {
  id: string;
  type: SourceType = 'camera';
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;

  constructor(id: string) {
    this.id = id;
  }

  /** 启动摄像头采集 */
  async start(deviceId?: string): Promise<void> {
    const constraints: MediaStreamConstraints = {
      video: deviceId ? { deviceId } : true,
      audio: true,
    };
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);

    // 创建 video 元素用于渲染预览
    this.video = document.createElement('video');
    this.video.srcObject = this.stream;
    this.video.muted = true; // 防止回啸
    await this.video.play();
  }

  getFrame(): TexImageSource | null {
    if (this.video && this.video.readyState >= 2) return this.video;
    return null;
  }

  getIntrinsicSize(): { width: number; height: number } {
    if (this.video) {
      return { width: this.video.videoWidth || 640, height: this.video.videoHeight || 480 };
    }
    return { width: 640, height: 480 };
  }

  getAudioTrack(): MediaStreamTrack | null {
    return this.stream?.getAudioTracks()[0] ?? null;
  }

  destroy(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.video?.pause();
    this.video = null;
    this.stream = null;
  }
}

/**
 * 屏幕捕获源 - getDisplayMedia 采集
 */
export class ScreenSource implements SourceInstance {
  id: string;
  type: SourceType = 'screen';
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;

  constructor(id: string) {
    this.id = id;
  }

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    });

    this.video = document.createElement('video');
    this.video.srcObject = this.stream;
    this.video.muted = true;
    await this.video.play();

    // 监听屏幕共享结束
    this.stream.getVideoTracks()[0].addEventListener('ended', () => {
      this.destroy();
    });
  }

  getFrame(): TexImageSource | null {
    if (this.video && this.video.readyState >= 2) return this.video;
    return null;
  }

  getIntrinsicSize(): { width: number; height: number } {
    if (this.video) {
      return { width: this.video.videoWidth || 1920, height: this.video.videoHeight || 1080 };
    }
    return { width: 1920, height: 1080 };
  }

  getAudioTrack(): MediaStreamTrack | null {
    return this.stream?.getAudioTracks()[0] ?? null;
  }

  destroy(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.video?.pause();
    this.video = null;
    this.stream = null;
  }
}

/**
 * 图片源
 */
export class ImageSource implements SourceInstance {
  id: string;
  type: SourceType = 'image';
  private image: HTMLImageElement | null = null;

  constructor(id: string) {
    this.id = id;
  }

  async load(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.image = new Image();
      this.image.crossOrigin = 'anonymous';
      this.image.onload = () => resolve();
      this.image.onerror = () => reject(new Error('图片加载失败'));
      this.image.src = url;
    });
  }

  getFrame(): TexImageSource | null {
    return this.image?.complete ? this.image : null;
  }

  getIntrinsicSize(): { width: number; height: number } {
    if (this.image) {
      return { width: this.image.naturalWidth, height: this.image.naturalHeight };
    }
    return { width: 100, height: 100 };
  }

  getAudioTrack(): null {
    return null;
  }

  destroy(): void {
    this.image = null;
  }
}

/**
 * 文本源 - 使用 Canvas 2D 渲染文字，再上传为纹理
 */
export class TextSource implements SourceInstance {
  id: string;
  type: SourceType = 'text';
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(id: string) {
    this.id = id;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 128;
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** 更新文本内容 */
  updateText(text: string, fontSize: number = 48, color: string = '#ffffff', bgColor?: string): void {
    const { canvas, ctx } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (bgColor) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.font = `${fontSize}px "Noto Sans SC", sans-serif`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 10, canvas.height / 2);
  }

  getFrame(): TexImageSource | null {
    return this.canvas;
  }

  getIntrinsicSize(): { width: number; height: number } {
    return { width: this.canvas.width, height: this.canvas.height };
  }

  getAudioTrack(): null {
    return null;
  }

  destroy(): void {
    // Canvas 无需特别清理
  }
}

/**
 * 媒体文件源 - 视频/音频文件
 */
export class MediaSource implements SourceInstance {
  id: string;
  type: SourceType = 'media';
  private video: HTMLVideoElement | null = null;

  constructor(id: string) {
    this.id = id;
  }

  async load(url: string, loop: boolean = true): Promise<void> {
    this.video = document.createElement('video');
    this.video.src = url;
    this.video.loop = loop;
    this.video.muted = true;
    this.video.crossOrigin = 'anonymous';
    await this.video.play();
  }

  getFrame(): TexImageSource | null {
    if (this.video && this.video.readyState >= 2) return this.video;
    return null;
  }

  getIntrinsicSize(): { width: number; height: number } {
    if (this.video) {
      return { width: this.video.videoWidth || 640, height: this.video.videoHeight || 480 };
    }
    return { width: 640, height: 480 };
  }

  getAudioTrack(): MediaStreamTrack | null {
    // 媒体文件通过 captureStream 获取音频
    if (this.video) {
      const stream = (this.video as any).captureStream?.() as MediaStream | undefined;
      return stream?.getAudioTracks()[0] ?? null;
    }
    return null;
  }

  destroy(): void {
    this.video?.pause();
    this.video = null;
  }
}

/**
 * 浏览器源 - iframe 截图
 */
export class BrowserSource implements SourceInstance {
  id: string;
  type: SourceType = 'browser';
  private canvas: HTMLCanvasElement;

  constructor(id: string) {
    this.id = id;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1280;
    this.canvas.height = 720;
  }

  getFrame(): TexImageSource | null {
    return this.canvas;
  }

  getIntrinsicSize(): { width: number; height: number } {
    return { width: this.canvas.width, height: this.canvas.height };
  }

  getAudioTrack(): null {
    return null;
  }

  destroy(): void {}
}

/**
 * 纯色/渐变源
 */
export class ColorSource implements SourceInstance {
  id: string;
  type: SourceType = 'color';
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(id: string) {
    this.id = id;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2;
    this.canvas.height = 2;
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** 设置纯色 */
  setColor(color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, 2, 2);
  }

  /** 设置渐变 */
  setGradient(color1: string, color2: string, direction: 'horizontal' | 'vertical' = 'horizontal'): void {
    const { canvas, ctx } = this;
    canvas.width = direction === 'horizontal' ? 256 : 2;
    canvas.height = direction === 'vertical' ? 256 : 2;
    const gradient = direction === 'horizontal'
      ? ctx.createLinearGradient(0, 0, canvas.width, 0)
      : ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, color1);
    gradient.addColorStop(1, color2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  getFrame(): TexImageSource | null {
    return this.canvas;
  }

  getIntrinsicSize(): { width: number; height: number } {
    return { width: this.canvas.width, height: this.canvas.height };
  }

  getAudioTrack(): null {
    return null;
  }

  destroy(): void {}
}

/**
 * 源管理器类 - 统一管理所有源实例
 */
export class SourceManager {
  private sources: Map<string, SourceInstance> = new Map();
  /** 正在创建中的源 ID 集合，防止渲染循环重复触发异步创建 */
  private pending: Set<string> = new Set();
  /** 创建失败的回调，用于 UI 层显示错误信息 */
  private onError?: (sourceId: string, error: string) => void;

  /** 设置错误回调 */
  setOnError(callback: (sourceId: string, error: string) => void): void {
    this.onError = callback;
  }

  /** 检查源是否正在创建中 */
  isPending(id: string): boolean {
    return this.pending.has(id);
  }

  /** 创建源实例（带 pending 追踪，防止重复调用） */
  async createSource(id: string, type: SourceType, properties: Record<string, any>): Promise<SourceInstance> {
    // 如果已经在创建中，直接返回（防止渲染循环重复触发）
    if (this.pending.has(id)) {
      throw new Error('源正在创建中');
    }
    this.pending.add(id);

    try {
      let source: SourceInstance;

    switch (type) {
      case 'camera': {
        source = new CameraSource(id);
        await (source as CameraSource).start(properties.deviceId);
        break;
      }
      case 'screen': {
        source = new ScreenSource(id);
        await (source as ScreenSource).start();
        break;
      }
      case 'image': {
        source = new ImageSource(id);
        await (source as ImageSource).load(properties.url);
        break;
      }
      case 'text': {
        source = new TextSource(id);
        (source as TextSource).updateText(
          properties.text || '文本',
          properties.fontSize,
          properties.color,
          properties.bgColor,
        );
        break;
      }
      case 'media': {
        source = new MediaSource(id);
        await (source as MediaSource).load(properties.url, properties.loop);
        break;
      }
      case 'browser': {
        source = new BrowserSource(id);
        break;
      }
      case 'color': {
        source = new ColorSource(id);
        if (properties.gradient) {
          (source as ColorSource).setGradient(properties.color1, properties.color2, properties.direction);
        } else {
          (source as ColorSource).setColor(properties.color || '#000000');
        }
        break;
      }
      default:
        throw new Error(`不支持的源类型: ${type}`);
    }

      this.sources.set(id, source);
      this.pending.delete(id);
      return source;
    } catch (e) {
      this.pending.delete(id);
      const msg = e instanceof Error ? e.message : String(e);
      this.onError?.(id, msg);
      throw e;
    }
  }

  /** 获取源实例 */
  get(id: string): SourceInstance | undefined {
    return this.sources.get(id);
  }

  /** 销毁源 */
  destroy(id: string): void {
    const source = this.sources.get(id);
    if (source) {
      source.destroy();
      this.sources.delete(id);
    }
  }

  /** 销毁所有源 */
  destroyAll(): void {
    for (const source of this.sources.values()) {
      source.destroy();
    }
    this.sources.clear();
  }
}
