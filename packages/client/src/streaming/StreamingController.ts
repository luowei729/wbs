/**
 * 推流/录制控制器
 * 整合 EncoderPipeline + StreamClient + MP4Recorder，实现：
 * 1. 推流：Canvas → WebCodecs 编码 → WebSocket → 后端 FFmpeg → RTMP
 * 2. 录制：Canvas → WebCodecs 编码 → MP4 Muxer → 本地下载
 * 
 * 推流和录制共用同一个 EncoderPipeline（不重复编码）
 * 
 * 使用方式：
 * 在 ControlBar 中调用 startStreaming/stopStreaming/startRecording/stopRecording
 */

import { useSettingsStore } from '@/stores/settingsStore';
import { useStreamStore } from '@/stores/streamStore';
import { EncoderPipeline } from '@/encoder/EncoderPipeline';
import { StreamClient } from '@/streaming/StreamClient';
import { MP4Recorder } from '@/recorder/MP4Recorder';

/** 全局控制器实例（单例） */
let pipeline: EncoderPipeline | null = null;
let streamClient: StreamClient | null = null;
let recorder: MP4Recorder | null = null;

/**
 * 获取 WebGL Canvas 元素
 * 从 DOM 中查找预览区的 canvas 元素
 */
function getCanvas(): HTMLCanvasElement | null {
  return document.querySelector('canvas');
}

/**
 * 启动推流
 * 1. 连接 WebSocket
 * 2. 发送编码配置
 * 3. 启动 EncoderPipeline（帧捕获 + 编码）
 * 4. 编码数据同时发送到 WebSocket
 */
export async function startStreaming(): Promise<void> {
  const settings = useSettingsStore.getState();
  const streamStore = useStreamStore.getState();

  const canvas = getCanvas();
  if (!canvas) {
    console.error('推流失败: 找不到 Canvas 元素');
    return;
  }

  // 检查推流目标
  const enabledTargets = settings.streamTargets.filter((t) => t.enabled);
  if (enabledTargets.length === 0) {
    console.error('推流失败: 未配置推流目标，请在设置中添加 RTMP 地址');
    return;
  }

  try {
    // 1. 创建编码流水线
    pipeline = new EncoderPipeline(canvas, settings.video, settings.audio);

    // 2. 创建 WebSocket 客户端并连接
    const wsUrl = `ws://${window.location.hostname}:3001/wbs/ws`;
    streamClient = new StreamClient(wsUrl, 'local-token');
    streamClient.setCallbacks({
      onStatusChange: (connected) => {
        if (!connected) {
          console.warn('WebSocket 连接断开');
        }
      },
      onError: (err) => {
        console.error('WebSocket 错误:', err);
      },
    });

    await streamClient.connect();

    // 3. 发送推流配置
    streamClient.send({
      type: 'stream-config',
      data: {
        width: settings.video.width,
        height: settings.video.height,
        frameRate: settings.video.frameRate,
        videoBitrate: settings.video.bitrate,
        audioBitrate: settings.audio.bitrate,
        audioSampleRate: settings.audio.sampleRate,
        audioChannels: settings.audio.channels,
      },
    });

    // 4. 发送 stream-start 消息
    streamClient.send({
      type: 'stream-start',
      data: {
        targets: enabledTargets,
        config: {
          width: settings.video.width,
          height: settings.video.height,
          frameRate: settings.video.frameRate,
          videoBitrate: settings.video.bitrate,
          audioBitrate: settings.audio.bitrate,
          audioSampleRate: settings.audio.sampleRate,
          audioChannels: settings.audio.channels,
        },
      },
    });

    // 5. 设置编码数据回调 → 发送到 WebSocket（携带时间戳）
    pipeline.setCallbacks({
      onVideoChunk: (chunk) => {
        if (!streamClient?.isConnected()) return;
        const buffer = new ArrayBuffer(chunk.byteLength);
        chunk.copyTo(buffer);
        // WebCodecs timestamp 单位微秒，传给后端 MpegTsMuxer 生成 PCR/PTS
        streamClient.sendBinary(buffer, 'video', chunk.timestamp);
      },
      onAudioChunk: (chunk) => {
        if (!streamClient?.isConnected()) return;
        const buffer = new ArrayBuffer(chunk.byteLength);
        chunk.copyTo(buffer);
        streamClient.sendBinary(buffer, 'audio', chunk.timestamp);
      },
    });

    // 6. 启动编码
    await pipeline.start();

    // 7. 更新状态
    streamStore.setStreaming(true);

    // 8. 启动状态更新定时器
    startStatsUpdate();

    console.log('推流已启动');
  } catch (e) {
    console.error('启动推流失败:', e);
    stopStreaming();
  }
}

/**
 * 停止推流
 */
export function stopStreaming(): void {
  const streamStore = useStreamStore.getState();

  // 发送停止消息
  streamClient?.send({ type: 'stream-stop' });

  // 停止编码
  pipeline?.stop().catch(() => {});
  pipeline?.destroy();
  pipeline = null;

  // 断开 WebSocket
  streamClient?.disconnect();
  streamClient = null;

  // 停止状态更新
  stopStatsUpdate();

  // 更新状态
  streamStore.setStreaming(false);
  streamStore.resetStatus();

  console.log('推流已停止');
}

/**
 * 启动本地录制
 * 使用 MP4Recorder 将编码流封装为 MP4 文件
 */
export async function startRecording(): Promise<void> {
  const settings = useSettingsStore.getState();
  const streamStore = useStreamStore.getState();

  const canvas = getCanvas();
  if (!canvas) {
    console.error('录制失败: 找不到 Canvas 元素');
    return;
  }

  try {
    // 如果推流未开启，需要单独创建编码管线
    if (!pipeline) {
      pipeline = new EncoderPipeline(canvas, settings.video, settings.audio);
    }

    // 创建录制器
    recorder = new MP4Recorder(settings.video, settings.audio);
    recorder.start();

    // 设置编码数据回调 → 写入录制器
    // 如果推流也在运行，需要合并回调
    const existingCallbacks = pipeline ? null : null; // 简化：直接覆盖
    pipeline.setCallbacks({
      onVideoChunk: (chunk, metadata) => {
        recorder?.addVideoChunk(chunk, metadata);
        // 如果同时在推流，也发送到 WebSocket（携带时间戳）
        if (streamClient?.isConnected()) {
          const buffer = new ArrayBuffer(chunk.byteLength);
          chunk.copyTo(buffer);
          streamClient.sendBinary(buffer, 'video', chunk.timestamp);
        }
      },
      onAudioChunk: (chunk, metadata) => {
        recorder?.addAudioChunk(chunk, metadata);
        if (streamClient?.isConnected()) {
          const buffer = new ArrayBuffer(chunk.byteLength);
          chunk.copyTo(buffer);
          streamClient.sendBinary(buffer, 'audio', chunk.timestamp);
        }
      },
    });

    // 如果编码管线还没启动，启动它
    if (!streamStore.isStreaming) {
      await pipeline.start();
    }

    streamStore.setRecording(true);
    startStatsUpdate();
    console.log('录制已启动');
  } catch (e) {
    console.error('启动录制失败:', e);
    stopRecording();
  }
}

/**
 * 停止录制并触发下载
 */
export async function stopRecording(): Promise<void> {
  const streamStore = useStreamStore.getState();

  if (recorder && recorder.isRecording()) {
    try {
      // 停止编码（如果推流也没在运行的话）
      if (!streamStore.isStreaming) {
        pipeline?.stop().catch(() => {});
        pipeline?.destroy();
        pipeline = null;
      }

      // 生成 MP4 并下载
      const blob = await recorder.stop();
      recorder.download(blob);
      console.log('录制已停止，文件已下载');
    } catch (e) {
      console.error('停止录制失败:', e);
    }
  }

  recorder = null;
  streamStore.setRecording(false);

  if (!streamStore.isStreaming) {
    stopStatsUpdate();
    streamStore.resetStatus();
  }
}

/** 状态更新定时器 ID */
let statsTimerId: number | null = null;

/** 启动状态统计更新 */
function startStatsUpdate(): void {
  if (statsTimerId !== null) return;
  statsTimerId = window.setInterval(() => {
    const streamStore = useStreamStore.getState();
    if (pipeline) {
      streamStore.updateStatus({
        videoBitrate: pipeline.getBitrate() * 1000, // getBitrate 返回 kbps
        frameRate: pipeline.getFrameRate(),
        duration: streamStore.status.duration + 1,
      });
    }
  }, 1000);
}

/** 停止状态更新 */
function stopStatsUpdate(): void {
  if (statsTimerId !== null) {
    clearInterval(statsTimerId);
    statsTimerId = null;
  }
}
