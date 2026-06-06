/**
 * WebCodecs 视频编码器管理器
 * 使用 WebCodecs VideoEncoder API 将视频帧编码为 H.264
 */

import { VideoEncodeConfig } from '@wbs/shared';

export class VideoEncoderManager {
  private encoder: VideoEncoder | null = null;
  private config: VideoEncodeConfig;
  private frameCount: number = 0;
  private keyFrameInterval: number; // 以帧为单位
  // 编码数据回调
  private onEncodedChunk: ((chunk: EncodedVideoChunk, metadata?: EncodedVideoChunkMetadata) => void) | null = null;

  constructor(config: VideoEncodeConfig) {
    this.config = config;
    this.keyFrameInterval = config.keyFrameInterval * config.frameRate;
  }

  /** 初始化编码器 */
  async initialize(
    onChunk: (chunk: EncodedVideoChunk, metadata?: EncodedVideoChunkMetadata) => void,
  ): Promise<void> {
    this.onEncodedChunk = onChunk;

    // 检查 H.264 编码支持
    const support = await VideoEncoder.isConfigSupported({
      codec: this.getCodecString(),
      width: this.config.width,
      height: this.config.height,
      bitrate: this.config.bitrate,
      framerate: this.config.frameRate,
    });

    if (!support.supported) {
      throw new Error('当前浏览器不支持 H.264 编码，请使用 Chrome/Edge');
    }

    this.encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        this.onEncodedChunk?.(chunk, metadata);
      },
      error: (e) => {
        console.error('视频编码错误:', e);
      },
    });

    this.encoder.configure({
      codec: this.getCodecString(),
      width: this.config.width,
      height: this.config.height,
      bitrate: this.config.bitrate,
      framerate: this.config.frameRate,
      // CBR 码率控制
      bitrateMode: 'constant',
    });
  }

  /** 编码一帧 */
  encodeFrame(frame: VideoFrame): void {
    if (!this.encoder || this.encoder.state === 'closed') return;

    // 判断是否为关键帧
    const keyFrame = this.frameCount % this.keyFrameInterval === 0;
    this.encoder.encode(frame, { keyFrame });
    this.frameCount++;
    frame.close();
  }

  /** 获取 H.264 编码字符串 */
  private getCodecString(): string {
    const profileMap: Record<string, string> = {
      baseline: '42001f',
      main: '4d001f',
      high: '64001f',
    };
    const profile = profileMap[this.config.profile] || '64001f';
    return `avc1.${profile}`;
  }

  /** 刷新编码器（强制输出所有缓冲帧） */
  async flush(): Promise<void> {
    if (this.encoder && this.encoder.state !== 'closed') {
      await this.encoder.flush();
    }
  }

  /** 更新编码配置 */
  async reconfigure(config: Partial<VideoEncodeConfig>): Promise<void> {
    this.config = { ...this.config, ...config };
    if (this.encoder && this.encoder.state !== 'closed') {
      this.encoder.configure({
        codec: this.getCodecString(),
        width: this.config.width,
        height: this.config.height,
        bitrate: this.config.bitrate,
        framerate: this.config.frameRate,
        bitrateMode: 'constant',
      });
    }
  }

  /** 销毁编码器 */
  destroy(): void {
    if (this.encoder && this.encoder.state !== 'closed') {
      this.encoder.close();
    }
    this.encoder = null;
  }
}
