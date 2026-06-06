/**
 * WBS 共享类型定义
 * 前后端共用的类型和常量，确保类型一致性
 */

/** 源类型枚举 */
export type SourceType =
  | 'camera'       // 摄像头
  | 'screen'       // 屏幕捕获
  | 'image'        // 图片
  | 'text'         // 文本
  | 'media'        // 媒体文件
  | 'browser'      // 浏览器源
  | 'color';       // 纯色/渐变

/** 源变换属性 */
export interface SourceTransform {
  x: number;        // X 坐标
  y: number;        // Y 坐标
  width: number;    // 宽度
  height: number;   // 高度
  rotation: number; // 旋转角度（弧度）
  scaleX: number;   // X 缩放
  scaleY: number;   // Y 缩放
  opacity: number;  // 不透明度
}

/** 源配置 */
export interface SourceConfig {
  id: string;
  name: string;
  type: SourceType;
  visible: boolean;
  locked: boolean;
  transform: SourceTransform;
  filters: FilterConfig[];
  audioEnabled: boolean;
  audioVolume: number;
  properties: Record<string, any>; // 源类型特定属性
}

/** 滤镜配置 */
export interface FilterConfig {
  id: string;
  type: FilterType;
  enabled: boolean;
  params: Record<string, number>;
}

/** 滤镜类型枚举 */
export type FilterType =
  | 'brightness-contrast-saturation'
  | 'chroma-key'
  | 'gaussian-blur'
  | 'sharpen';

/** 场景配置 */
export interface SceneConfig {
  id: string;
  name: string;
  sources: SourceConfig[];
}

/** 转场类型枚举 */
export type TransitionType = 'fade' | 'slide-left' | 'slide-right' | 'slide-up' | 'slide-down' | 'wipe' | 'zoom';

/** 转场配置 */
export interface TransitionConfig {
  type: TransitionType;
  duration: number; // 毫秒
}

/** 推流目标配置 */
export interface StreamTarget {
  id: string;
  name: string;
  rtmpUrl: string;
  streamKey: string;
  enabled: boolean;
  /** 延时秒数（0 = 实时推流，>0 = 延时推流，通过 HLS 切片缓存实现） */
  delay: number;
}

/** 视频编码参数 */
export interface VideoEncodeConfig {
  width: number;
  height: number;
  frameRate: number;
  bitrate: number;       // bps
  keyFrameInterval: number; // 秒
  profile: 'baseline' | 'main' | 'high';
}

/** 音频编码参数 */
export interface AudioEncodeConfig {
  bitrate: number;      // bps
  sampleRate: number;   // Hz
  channels: 1 | 2;
}

/** 预设模板 */
export interface PresetTemplate {
  name: string;
  video: VideoEncodeConfig;
  audio: AudioEncodeConfig;
}

/** 预设模板列表 */
export const PRESET_TEMPLATES: PresetTemplate[] = [
  {
    name: '低画质',
    video: { width: 640, height: 360, frameRate: 24, bitrate: 800_000, keyFrameInterval: 2, profile: 'baseline' },
    audio: { bitrate: 64_000, sampleRate: 44100, channels: 2 },
  },
  {
    name: '中画质',
    video: { width: 854, height: 480, frameRate: 30, bitrate: 1_500_000, keyFrameInterval: 2, profile: 'main' },
    audio: { bitrate: 128_000, sampleRate: 48000, channels: 2 },
  },
  {
    name: '高画质',
    video: { width: 1280, height: 720, frameRate: 30, bitrate: 4_000_000, keyFrameInterval: 2, profile: 'high' },
    audio: { bitrate: 128_000, sampleRate: 48000, channels: 2 },
  },
  {
    name: '超高画质',
    video: { width: 1920, height: 1080, frameRate: 60, bitrate: 8_000_000, keyFrameInterval: 2, profile: 'high' },
    audio: { bitrate: 192_000, sampleRate: 48000, channels: 2 },
  },
];

/** WebSocket 消息类型 */
export type WSMessageType =
  | 'auth'           // 认证
  | 'stream-start'   // 开始推流
  | 'stream-stop'    // 停止推流
  | 'video-data'     // 视频编码数据
  | 'audio-data'     // 音频编码数据
  | 'stream-config'  // 推流配置
  | 'status'         // 状态更新
  | 'error';         // 错误

/** WebSocket 消息 */
export interface WSMessage {
  type: WSMessageType;
  data?: any;
}

/** 推流状态 */
export interface StreamStatus {
  streaming: boolean;
  duration: number;     // 推流时长（秒）
  videoBitrate: number; // 实时视频码率
  audioBitrate: number; // 实时音频码率
  frameRate: number;    // 实时帧率
  droppedFrames: number; // 丢帧数
  targets: StreamTargetStatus[];
}

/** 推流目标状态 */
export interface StreamTargetStatus {
  id: string;
  name: string;
  connected: boolean;
  bitrate: number;
}
