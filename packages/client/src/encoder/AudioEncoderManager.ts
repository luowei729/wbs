/**
 * WebCodecs 音频编码器管理器
 * 使用 WebCodecs AudioEncoder API 将音频编码为 AAC
 */

import { AudioEncodeConfig } from '@wbs/shared';

export class AudioEncoderManager {
  private encoder: AudioEncoder | null = null;
  private config: AudioEncodeConfig;
  private onEncodedChunk: ((chunk: EncodedAudioChunk, metadata?: EncodedAudioChunkMetadata) => void) | null = null;

  constructor(config: AudioEncodeConfig) {
    this.config = config;
  }

  /** 初始化编码器 */
  async initialize(
    onChunk: (chunk: EncodedAudioChunk, metadata?: EncodedAudioChunkMetadata) => void,
  ): Promise<void> {
    this.onEncodedChunk = onChunk;

    const support = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2', // AAC-LC
      sampleRate: this.config.sampleRate,
      numberOfChannels: this.config.channels,
      bitrate: this.config.bitrate,
    });

    if (!support.supported) {
      throw new Error('当前浏览器不支持 AAC 编码');
    }

    this.encoder = new AudioEncoder({
      output: (chunk, metadata) => {
        this.onEncodedChunk?.(chunk, metadata);
      },
      error: (e) => {
        console.error('音频编码错误:', e);
      },
    });

    this.encoder.configure({
      codec: 'mp4a.40.2',
      sampleRate: this.config.sampleRate,
      numberOfChannels: this.config.channels,
      bitrate: this.config.bitrate,
    });
  }

  /** 编码音频数据 */
  encodeAudio(data: AudioData): void {
    if (!this.encoder || this.encoder.state === 'closed') return;
    this.encoder.encode(data);
    data.close();
  }

  /** 从 MediaStreamTrack 创建 AudioData 采集 */
  async captureFromTrack(track: MediaStreamTrack): Promise<void> {
    // 使用 AudioContext 将 track 转为 AudioData
    const ctx = new AudioContext({ sampleRate: this.config.sampleRate });
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    const processor = new AudioWorkletNode(ctx, 'audio-data-processor');

    // 简化方案：使用 ScriptProcessorNode（已被废弃但兼容性好）
    const scriptProcessor = ctx.createScriptProcessor(4096, this.config.channels, this.config.channels);
    source.connect(scriptProcessor);
    scriptProcessor.connect(ctx.destination);

    scriptProcessor.onaudioprocess = (event) => {
      if (!this.encoder || this.encoder.state === 'closed') return;

      const inputData = event.inputBuffer.getChannelData(0);
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: this.config.sampleRate,
        numberOfFrames: inputData.length,
        numberOfChannels: this.config.channels,
        timestamp: event.inputBuffer.duration * 1_000_000 * (this.encoder?.encodeQueueSize || 0),
        data: new Float32Array(inputData),
      });

      this.encodeAudio(audioData);
    };
  }

  async flush(): Promise<void> {
    if (this.encoder && this.encoder.state !== 'closed') {
      await this.encoder.flush();
    }
  }

  destroy(): void {
    if (this.encoder && this.encoder.state !== 'closed') {
      this.encoder.close();
    }
    this.encoder = null;
  }
}
