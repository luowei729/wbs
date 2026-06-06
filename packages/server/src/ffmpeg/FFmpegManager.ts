/**
 * FFmpeg 子进程管理器（v2 - 集成 MpegTsMuxer）
 * 管理每个推流会话的 FFmpeg 进程生命周期
 *
 * 核心改进（相比 v1）：
 * - 使用 MpegTsMuxer 将前端原始 H.264/AAC 数据封装为标准 mpegts 流
 *   前端发送的是 WebCodecs 编码的裸数据（Annex B H.264 + 裸 AAC 帧）
 *   FFmpeg 的 -f mpegts 需要标准 TS 包格式，不能直接读取裸数据
 * - 支持延时推流：delay > 0 的目标通过 DelayedPusher（HLS 切片缓存）实现
 * - 支持实时推流：delay = 0 的目标直接 FFmpeg → RTMP
 *
 * 数据流：
 * 前端 → [H.264 chunk / AAC chunk] → handler → FFmpegManager
 *   → MpegTsMuxer.mux() → [mpegts packets] → FFmpeg stdin
 *   → FFmpeg → [FLV] → RTMP 目标
 */

import { spawn, ChildProcess } from 'child_process';
import { MpegTsMuxer } from './MpegTsMuxer.js';
import { DelayedPusher } from './DelayedPusher.js';

/** 单个推流目标的进程信息 */
interface FFmpegSession {
  targetId: string;
  targetName: string;
  rtmpUrl: string;
  /** FFmpeg 进程（实时推流）或 null（延时推流由 DelayedPusher 管理） */
  process: ChildProcess | null;
  /** 延时推流器（delay > 0 时使用） */
  delayedPusher: DelayedPusher | null;
  /** mpegts 复用器（每个会话独立） */
  muxer: MpegTsMuxer;
  startedAt: number;
}

/** 推流配置（来自前端 stream-config 消息） */
export interface FFmpegConfig {
  width: number;
  height: number;
  frameRate: number;
  videoBitrate: number;
  audioBitrate: number;
  audioSampleRate: number;
  audioChannels: number;
}

/** 推流目标配置（来自前端 stream-start 消息） */
export interface PushTarget {
  id: string;
  name: string;
  rtmpUrl: string;
  streamKey?: string;
  enabled: boolean;
  /** 延时秒数（0 = 实时） */
  delay?: number;
}

/** 默认编码配置 */
const DEFAULT_CONFIG: FFmpegConfig = {
  width: 1280,
  height: 720,
  frameRate: 30,
  videoBitrate: 4_000_000,
  audioBitrate: 128_000,
  audioSampleRate: 48000,
  audioChannels: 2,
};

export class FFmpegManager {
  /** 活跃的推流会话 Map<targetId, FFmpegSession> */
  private sessions: Map<string, FFmpegSession> = new Map();
  /** 当前编码配置 */
  private config: FFmpegConfig = { ...DEFAULT_CONFIG };
  /** 日志回调 */
  private log: (msg: string) => void;

  constructor(logFn: (msg: string) => void = console.log) {
    this.log = logFn;
  }

  /** 更新编码配置（影响 MpegTsMuxer 的 ADTS 头参数） */
  setConfig(config: Partial<FFmpegConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * 启动一个推流目标
   * @param target 推流目标配置
   * @returns 是否启动成功
   */
  startTarget(target: PushTarget): boolean {
    const { id: targetId, name: targetName, rtmpUrl, delay = 0 } = target;

    // 如果已经在推流，先停止
    if (this.sessions.has(targetId)) {
      this.stopTarget(targetId);
    }

    // 创建该会话专用的 mpegts 复用器
    // 每个会话独立维护 PAT/PMT 计数器，避免 PID 冲突
    const muxer = new MpegTsMuxer(this.config.audioSampleRate, this.config.audioChannels);

    let session: FFmpegSession;

    if (delay > 0) {
      // ===== 延时推流模式 =====
      // 数据流：mpegts → FFmpeg(HLS切片) → 临时目录 → DelayedPusher → FFmpeg(RTMP推送)
      this.log(`启动延时推流到 ${targetName}: ${rtmpUrl} (延时 ${delay}s)`);

      const pusher = new DelayedPusher({
        delaySeconds: delay,
        segmentDuration: 2,
        rtmpUrl,
        log: (msg) => this.log(`[${targetName}] ${msg}`),
      });

      const { stdin } = pusher.start();

      session = {
        targetId,
        targetName,
        rtmpUrl,
        process: null, // 延时模式不直接管理 FFmpeg 进程
        delayedPusher: pusher,
        muxer,
        startedAt: Date.now(),
      };
    } else {
      // ===== 实时推流模式 =====
      // 数据流：mpegts → FFmpeg(stdin) → FLV → RTMP
      const args = [
        '-loglevel', 'warning',
        '-f', 'mpegts',         // 输入格式：MPEG-TS（由 MpegTsMuxer 生成）
        '-i', 'pipe:0',         // 从 stdin 读取
        '-c:v', 'copy',         // 视频不重编码（H.264 直接复制）
        '-c:a', 'copy',         // 音频不重编码（AAC 直接复制）
        '-f', 'flv',            // 输出 FLV 格式（RTMP 要求）
        '-flvflags', 'no_duration_filesize', // FLV 直播模式（不预知文件大小）
        rtmpUrl,
      ];

      this.log(`启动实时推流到 ${targetName}: ${rtmpUrl}`);

      const proc = spawn('ffmpeg', args, {
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      // 监听 FFmpeg stderr 输出（日志和错误信息）
      proc.stderr?.on('data', (data: Buffer) => {
        const msg = data.toString().trim();
        if (msg) this.log(`[FFmpeg:${targetName}] ${msg}`);
      });

      // 监听进程退出事件
      proc.on('exit', (code, signal) => {
        this.log(`FFmpeg 进程 ${targetName} 退出: code=${code}, signal=${signal}`);
        this.sessions.delete(targetId);
      });

      proc.on('error', (err) => {
        this.log(`FFmpeg 进程 ${targetName} 错误: ${err.message}`);
        this.sessions.delete(targetId);
      });

      session = {
        targetId,
        targetName,
        rtmpUrl,
        process: proc,
        delayedPusher: null,
        muxer,
        startedAt: Date.now(),
      };
    }

    this.sessions.set(targetId, session);
    return true;
  }

  /**
   * 写入视频编码数据
   * 通过 MpegTsMuxer 将原始 H.264 封装为 mpegts，再写入 FFmpeg stdin
   * @param targetId 推流目标 ID
   * @param h264Data H.264 Annex B 格式的编码数据
   * @param timestampUs 时间戳（微秒，来自 WebCodecs EncodedVideoChunk.timestamp）
   */
  writeVideo(targetId: string, h264Data: Buffer, timestampUs: number): void {
    const session = this.sessions.get(targetId);
    if (!session) return;

    // 使用 mpegts 复用器封装：视频数据 + 无音频 → mpegts 包
    const tsData = session.muxer.mux(h264Data, null, timestampUs, 0);

    // 写入 FFmpeg stdin 或 DelayedPusher stdin
    this.writeToStdin(session, tsData);
  }

  /**
   * 写入音频编码数据
   * 通过 MpegTsMuxer 将裸 AAC 帧封装为 mpegts（含 ADTS 头）
   * @param targetId 推流目标 ID
   * @param aacData AAC 裸帧数据（无 ADTS 头）
   * @param timestampUs 时间戳（微秒）
   */
  writeAudio(targetId: string, aacData: Buffer, timestampUs: number): void {
    const session = this.sessions.get(targetId);
    if (!session) return;

    // 使用 mpegts 复用器封装：无视频 + 音频数据 → mpegts 包
    const tsData = session.muxer.mux(null, aacData, 0, timestampUs);

    this.writeToStdin(session, tsData);
  }

  /**
   * 向所有活跃目标广播视频数据
   */
  broadcastVideo(h264Data: Buffer, timestampUs: number): void {
    for (const [id] of this.sessions) {
      this.writeVideo(id, h264Data, timestampUs);
    }
  }

  /**
   * 向所有活跃目标广播音频数据
   */
  broadcastAudio(aacData: Buffer, timestampUs: number): void {
    for (const [id] of this.sessions) {
      this.writeAudio(id, aacData, timestampUs);
    }
  }

  /**
   * 将 mpegts 数据写入会话的 stdin
   * 支持实时模式（直接 FFmpeg stdin）和延时模式（DelayedPusher stdin）
   */
  private writeToStdin(session: FFmpegSession, data: Buffer): void {
    try {
      if (session.delayedPusher) {
        // 延时模式：写入 DelayedPusher 的 HLS 切片器 stdin
        const stdin = session.delayedPusher.getStdin();
        if (stdin && 'write' in stdin) {
          (stdin as NodeJS.WritableStream).write(data);
        }
      } else if (session.process?.stdin?.writable) {
        // 实时模式：直接写入 FFmpeg stdin
        session.process.stdin.write(data);
      }
    } catch (e) {
      // stdin 可能已关闭（进程退出），忽略写入错误
    }
  }

  /** 停止指定目标的推流 */
  stopTarget(targetId: string): void {
    const session = this.sessions.get(targetId);
    if (!session) return;

    this.log(`停止推流到 ${session.targetName}`);

    // 停止延时推流器（如果有的话）
    if (session.delayedPusher) {
      session.delayedPusher.stop();
    }

    // 停止 FFmpeg 进程
    if (session.process) {
      try {
        session.process.stdin?.end(); // 关闭 stdin，FFmpeg 处理完缓冲后退出
      } catch {}

      // 3 秒后如果还没退出，强制终止
      setTimeout(() => {
        if (session.process && session.process.exitCode === null) {
          session.process.kill('SIGTERM');
          setTimeout(() => {
            if (session.process && session.process.exitCode === null) {
              session.process.kill('SIGKILL');
            }
          }, 3000);
        }
      }, 3000);
    }

    this.sessions.delete(targetId);
  }

  /** 停止所有推流 */
  stopAll(): void {
    for (const [id] of this.sessions) {
      this.stopTarget(id);
    }
  }

  /** 获取活跃的推流会话信息 */
  getActiveSessions(): Array<{ targetId: string; targetName: string; rtmpUrl: string; uptime: number; delayed: boolean }> {
    return Array.from(this.sessions.values()).map((s) => ({
      targetId: s.targetId,
      targetName: s.targetName,
      rtmpUrl: s.rtmpUrl,
      uptime: Date.now() - s.startedAt,
      delayed: s.delayedPusher !== null,
    }));
  }

  /** 是否有活跃的推流 */
  hasActiveSessions(): boolean {
    return this.sessions.size > 0;
  }
}
