/**
 * Web Audio API 混音器
 * 管理多路音频的混合、音量控制、滤镜和电平监测
 */

/** 单路音频通道 */
export class AudioChannel {
  readonly id: string;
  readonly name: string;
  private gainNode: GainNode;
  private analyser: AnalyserNode;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private muted: boolean = false;
  private savedGain: number = 1;
  // VU 表数据缓冲
  private dataArray: Uint8Array;

  constructor(id: string, name: string, context: AudioContext, destination: AudioNode) {
    this.id = id;
    this.name = name;

    // 增益节点：控制音量
    this.gainNode = context.createGain();
    // 分析器节点：用于 VU 表
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 256;
    this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);

    // 连接：源 → 增益 → 分析器 → 目标
    this.gainNode.connect(this.analyser);
    this.analyser.connect(destination);
  }

  /** 连接音频流 */
  connectStream(context: AudioContext, stream: MediaStream): void {
    if (this.sourceNode) this.sourceNode.disconnect();
    this.sourceNode = context.createMediaStreamSource(stream);
    this.sourceNode.connect(this.gainNode);
  }

  /** 设置音量（0-2，对应 0%-200%） */
  setVolume(volume: number): void {
    this.gainNode.gain.value = this.muted ? 0 : volume;
    this.savedGain = volume;
  }

  /** 获取当前音量 */
  getVolume(): number {
    return this.savedGain;
  }

  /** 静音/取消静音 */
  setMuted(muted: boolean): void {
    this.muted = muted;
    this.gainNode.gain.value = muted ? 0 : this.savedGain;
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** 获取 VU 表数据（0-255 的音量级别） */
  getVULevel(): number {
    this.analyser.getByteFrequencyData(this.dataArray);
    let sum = 0;
    for (let i = 0; i < this.dataArray.length; i++) {
      sum += this.dataArray[i];
    }
    return sum / this.dataArray.length;
  }

  /** 获取立体声电平（左右声道） */
  getStereoLevels(): [number, number] {
    const level = this.getVULevel();
    return [level, level]; // 简化实现
  }

  /** 销毁通道 */
  destroy(): void {
    this.sourceNode?.disconnect();
    this.gainNode.disconnect();
    this.analyser.disconnect();
  }
}

/**
 * 音频混音器主类
 * 管理所有音频通道，混合输出
 */
export class AudioMixer {
  private context: AudioContext;
  private channels: Map<string, AudioChannel> = new Map();
  // 混合输出节点
  private masterGain: GainNode;
  private masterAnalyser: AnalyserNode;
  // 输出流（用于编码器）
  private destination: MediaStreamAudioDestinationNode;
  // 压缩器（全局音频滤镜）
  private compressor: DynamicsCompressorNode | null = null;

  constructor() {
    this.context = new AudioContext({ sampleRate: 48000 });

    // 主增益（总音量控制）
    this.masterGain = this.context.createGain();

    // 主分析器（总体 VU 表）
    this.masterAnalyser = this.context.createAnalyser();
    this.masterAnalyser.fftSize = 256;

    // 输出流目的地（供编码器使用）
    this.destination = this.context.createMediaStreamDestination();

    // 连接链路：masterGain → masterAnalyser → destination（编码）+ speakers
    this.masterGain.connect(this.masterAnalyser);
    this.masterAnalyser.connect(this.destination);
    this.masterAnalyser.connect(this.context.destination); // 本地监听
  }

  /** 添加音频通道 */
  addChannel(id: string, name: string, stream: MediaStream): AudioChannel {
    const channel = new AudioChannel(id, name, this.context, this.masterGain);
    channel.connectStream(this.context, stream);
    this.channels.set(id, channel);
    return channel;
  }

  /** 移除音频通道 */
  removeChannel(id: string): void {
    const channel = this.channels.get(id);
    if (channel) {
      channel.destroy();
      this.channels.delete(id);
    }
  }

  /** 获取通道 */
  getChannel(id: string): AudioChannel | undefined {
    return this.channels.get(id);
  }

  /** 获取所有通道 */
  getAllChannels(): AudioChannel[] {
    return [...this.channels.values()];
  }

  /** 设置主音量 */
  setMasterVolume(volume: number): void {
    this.masterGain.gain.value = volume;
  }

  /** 获取主 VU 表电平 */
  getMasterVU(): number {
    const data = new Uint8Array(this.masterAnalyser.frequencyBinCount);
    this.masterAnalyser.getByteFrequencyData(data);
    let sum = 0;
    for (const v of data) sum += v;
    return sum / data.length;
  }

  /** 获取输出音频流（供编码器使用） */
  getOutputStream(): MediaStream {
    return this.destination.stream;
  }

  /** 启用全局压缩器 */
  enableCompressor(): void {
    if (this.compressor) return;
    this.compressor = this.context.createDynamicsCompressor();
    this.compressor.threshold.value = -24;
    this.compressor.knee.value = 30;
    this.compressor.ratio.value = 12;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.25;

    // 重新路由：masterGain → compressor → analyser
    this.masterGain.disconnect();
    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.masterAnalyser);
  }

  /** 禁用全局压缩器 */
  disableCompressor(): void {
    if (!this.compressor) return;
    this.masterGain.disconnect();
    this.compressor.disconnect();
    this.compressor = null;
    this.masterGain.connect(this.masterAnalyser);
  }

  /** 获取 AudioContext（供外部使用） */
  getContext(): AudioContext {
    return this.context;
  }

  /** 销毁混音器 */
  destroy(): void {
    for (const channel of this.channels.values()) {
      channel.destroy();
    }
    this.channels.clear();
    this.context.close();
  }
}
