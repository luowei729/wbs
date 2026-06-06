/**
 * MP4 本地录制器
 * 使用 mp4-muxer 库将编码流封装为 MP4 文件
 * 与编码器共用编码数据（不重复编码）
 */

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { VideoEncodeConfig, AudioEncodeConfig } from '@wbs/shared';

export class MP4Recorder {
  private muxer: Muxer<ArrayBufferTarget> | null = null;
  private target: ArrayBufferTarget | null = null;
  private videoConfig: VideoEncodeConfig;
  private audioConfig: AudioEncodeConfig;
  private recording: boolean = false;
  private startTime: number = 0;
  private videoTrackId: number = 0;
  private audioTrackId: number = 1;
  private firstVideoTimestamp: number = -1;
  private firstAudioTimestamp: number = -1;

  constructor(videoConfig: VideoEncodeConfig, audioConfig: AudioEncodeConfig) {
    this.videoConfig = videoConfig;
    this.audioConfig = audioConfig;
  }

  /** 开始录制 */
  start(): void {
    this.target = new ArrayBufferTarget();

    this.muxer = new Muxer({
      target: this.target,
      video: {
        codec: 'avc',
        width: this.videoConfig.width,
        height: this.videoConfig.height,
      },
      audio: {
        codec: 'aac',
        sampleRate: this.audioConfig.sampleRate,
        numberOfChannels: this.audioConfig.channels,
      },
      firstTimestampBehavior: 'offset',
    });

    this.recording = true;
    this.startTime = performance.now();
    this.firstVideoTimestamp = -1;
    this.firstAudioTimestamp = -1;
  }

  /** 写入视频编码数据 */
  addVideoChunk(chunk: EncodedVideoChunk, metadata?: EncodedVideoChunkMetadata): void {
    if (!this.recording || !this.muxer) return;

    try {
      const timestamp = chunk.timestamp;
      if (this.firstVideoTimestamp === -1) this.firstVideoTimestamp = timestamp;

      this.muxer.addVideoChunk(chunk, metadata);
    } catch (e) {
      // 忽略编码数据写入错误
    }
  }

  /** 写入音频编码数据 */
  addAudioChunk(chunk: EncodedAudioChunk, metadata?: EncodedAudioChunkMetadata): void {
    if (!this.recording || !this.muxer) return;

    try {
      this.muxer.addAudioChunk(chunk, metadata);
    } catch (e) {
      // 忽略
    }
  }

  /** 停止录制并生成 MP4 Blob */
  async stop(): Promise<Blob> {
    if (!this.recording || !this.muxer || !this.target) {
      throw new Error('录制未开始');
    }

    this.recording = false;

    // 封装所有缓冲数据
    this.muxer.finalize();

    // 获取二进制数据并创建 Blob
    const buffer = this.target.buffer;
    const blob = new Blob([buffer], { type: 'video/mp4' });

    // 清理
    this.muxer = null;
    this.target = null;

    return blob;
  }

  /** 触发文件下载 */
  download(blob: Blob, filename?: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `recording-${Date.now()}.mp4`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /** 是否在录制中 */
  isRecording(): boolean {
    return this.recording;
  }

  /** 获取录制时长（秒） */
  getDuration(): number {
    if (!this.recording) return 0;
    return (performance.now() - this.startTime) / 1000;
  }
}
