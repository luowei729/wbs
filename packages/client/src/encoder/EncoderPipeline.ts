/**
 * 编码流水线
 * 整合视频帧捕获 → 编码 → 分发（推流 + 录制）
 * 是整个推流/录制的核心调度器
 */

import { VideoEncodeConfig, AudioEncodeConfig } from '@wbs/shared';
import { VideoEncoderManager } from './VideoEncoderManager';
import { AudioEncoderManager } from './AudioEncoderManager';

/** 编码数据回调 */
export interface EncoderCallbacks {
  onVideoChunk?: (chunk: EncodedVideoChunk, metadata?: EncodedVideoChunkMetadata) => void;
  onAudioChunk?: (chunk: EncodedAudioChunk, metadata?: EncodedAudioChunkMetadata) => void;
}

export class EncoderPipeline {
  private videoEncoder: VideoEncoderManager;
  private audioEncoder: AudioEncoderManager;
  private animationFrameId: number | null = null;
  private lastFrameTime: number = 0;
  private canvas: HTMLCanvasElement;
  private frameInterval: number; // 毫秒
  private running: boolean = false;
  private callbacks: EncoderCallbacks = {};

  // 统计信息
  private encodedFrames: number = 0;
  private encodedBytes: number = 0;
  private statsStartTime: number = 0;

  constructor(
    canvas: HTMLCanvasElement,
    videoConfig: VideoEncodeConfig,
    audioConfig: AudioEncodeConfig,
  ) {
    this.canvas = canvas;
    this.videoEncoder = new VideoEncoderManager(videoConfig);
    this.audioEncoder = new AudioEncoderManager(audioConfig);
    this.frameInterval = 1000 / videoConfig.frameRate;
  }

  /** 设置数据回调 */
  setCallbacks(callbacks: EncoderCallbacks): void {
    this.callbacks = callbacks;
  }

  /** 启动编码流水线 */
  async start(): Promise<void> {
    // 初始化视频编码器
    await this.videoEncoder.initialize((chunk, metadata) => {
      this.encodedFrames++;
      this.encodedBytes += chunk.byteLength;
      this.callbacks.onVideoChunk?.(chunk, metadata);
    });

    // 初始化音频编码器
    await this.audioEncoder.initialize((chunk, metadata) => {
      this.callbacks.onAudioChunk?.(chunk, metadata);
    });

    this.running = true;
    this.statsStartTime = performance.now();
    this.encodedFrames = 0;
    this.encodedBytes = 0;

    // 启动帧捕获循环
    this.captureLoop();
  }

  /** 帧捕获循环（按帧率定时从 Canvas 捕获帧） */
  private captureLoop = (): void => {
    if (!this.running) return;

    const now = performance.now();
    const elapsed = now - this.lastFrameTime;

    // 按帧率间隔捕获
    if (elapsed >= this.frameInterval) {
      this.lastFrameTime = now;
      this.captureAndEncode();
    }

    this.animationFrameId = requestAnimationFrame(this.captureLoop);
  };

  /** 从 Canvas 捕获一帧并送入编码器 */
  private captureAndEncode(): void {
    try {
      // 从 Canvas 创建 VideoFrame
      const frame = new VideoFrame(this.canvas, {
        timestamp: performance.now() * 1000, // 微秒
      });
      this.videoEncoder.encodeFrame(frame);
    } catch (e) {
      // Canvas 可能还没渲染内容，忽略错误
    }
  }

  /** 获取实时码率（kbps） */
  getBitrate(): number {
    const elapsed = (performance.now() - this.statsStartTime) / 1000;
    if (elapsed === 0) return 0;
    return (this.encodedBytes * 8) / elapsed / 1000;
  }

  /** 获取实时帧率 */
  getFrameRate(): number {
    const elapsed = (performance.now() - this.statsStartTime) / 1000;
    if (elapsed === 0) return 0;
    return this.encodedFrames / elapsed;
  }

  /** 停止编码 */
  async stop(): Promise<void> {
    this.running = false;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
    await this.videoEncoder.flush();
    await this.audioEncoder.flush();
  }

  /** 销毁 */
  destroy(): void {
    this.running = false;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
    this.videoEncoder.destroy();
    this.audioEncoder.destroy();
  }
}
