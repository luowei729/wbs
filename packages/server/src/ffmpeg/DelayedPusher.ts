/**
 * 延时推流器
 * 通过 HLS 切片缓存实现延时推流功能
 *
 * 工作原理：
 * 1. FFmpeg 进程 A：接收实时 mpegts 数据 → 生成 HLS 切片到临时目录
 *    - 每 2 秒生成一个 .ts 切片文件
 *    - 同时生成 .m3u8 播放列表
 * 2. 定时器轮询：检查切片创建时间 + 延时 ≤ 当前时间
 * 3. FFmpeg 进程 B：读取到期切片 → 推送到 RTMP 目标
 *
 * 延时效果：
 * - delay=0  → 实时推流（不使用 HLS 缓存）
 * - delay=30 → 推流内容延迟 30 秒到达观众端
 * - delay=60 → 推流内容延迟 60 秒
 *
 * 目录结构（临时）：
 * /tmp/wbs-delay-{id}/
 *   ├── live.m3u8          （HLS 播放列表）
 *   ├── seg_000000.ts      （切片 0）
 *   ├── seg_000001.ts      （切片 1）
 *   └── ...
 */

import { spawn, ChildProcess } from 'child_process';
import { mkdtempSync, readdirSync, statSync, writeFileSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

/** 延时推流器配置 */
export interface DelayedPusherConfig {
  /** 延时秒数（0 = 实时，>0 = 延时） */
  delaySeconds: number;
  /** HLS 切片时长（秒），默认 2 */
  segmentDuration?: number;
  /** 推流目标 RTMP URL */
  rtmpUrl: string;
  /** 日志回调 */
  log?: (msg: string) => void;
}

export class DelayedPusher {
  private config: Required<DelayedPusherConfig>;
  private segmentDir: string = '';
  private hlsProcess: ChildProcess | null = null;
  private pushProcess: ChildProcess | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pushedSegments: Set<string> = new Set();
  private running: boolean = false;
  private log: (msg: string) => void;

  constructor(config: DelayedPusherConfig) {
    this.config = {
      delaySeconds: config.delaySeconds,
      segmentDuration: config.segmentDuration || 2,
      rtmpUrl: config.rtmpUrl,
      log: config.log || console.log,
    };
    this.log = this.config.log;
  }

  /**
   * 启动延时推流
   * 1. 创建临时目录
   * 2. 启动 HLS 切片 FFmpeg
   * 3. 启动延时推送轮询
   */
  start(): { stdin: NodeJS.WritableStream | null } {
    // 创建临时目录存放 HLS 切片
    this.segmentDir = mkdtempSync(join(tmpdir(), 'wbs-delay-'));
    this.log(`延时推流目录: ${this.segmentDir}`);

    // 启动 FFmpeg 生成 HLS 切片
    this.startHLSSegmenter();

    // 启动延时推送轮询（每秒检查一次）
    this.running = true;
    this.pollTimer = setInterval(() => this.pollAndPush(), 1000);

    // 返回 stdin，供外部写入 mpegts 数据
    return { stdin: this.hlsProcess?.stdin || null };
  }

  /**
   * 启动 HLS 切片 FFmpeg 进程
   * 输入：stdin 接收 mpegts 数据
   * 输出：HLS 切片文件到临时目录
   */
  private startHLSSegmenter(): void {
    const segDur = this.config.segmentDuration;
    const playlistPath = join(this.segmentDir, 'live.m3u8');
    const segmentPattern = join(this.segmentDir, 'seg_%06d.ts');

    // FFmpeg 参数说明：
    // -f mpegts -i pipe:0    从 stdin 读取 mpegts
    // -c:v copy -c:a copy    不重编码
    // -f hls                 输出 HLS 格式
    // -hls_time N            每个切片 N 秒
    // -hls_list_size 0       保留所有切片（不删除旧的）
    // -hls_segment_filename  切片文件命名模板
    // -hls_flags append_list 追加模式（不覆盖播放列表）
    const args = [
      '-loglevel', 'warning',
      '-f', 'mpegts',
      '-i', 'pipe:0',
      '-c:v', 'copy',
      '-c:a', 'copy',
      '-f', 'hls',
      '-hls_time', String(segDur),
      '-hls_list_size', '0',
      '-hls_flags', 'append_list',
      '-hls_segment_filename', segmentPattern,
      playlistPath,
    ];

    this.log(`启动 HLS 切片器 (延时 ${this.config.delaySeconds}s)`);
    this.hlsProcess = spawn('ffmpeg', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.hlsProcess.stderr?.on('data', (data: Buffer) => {
      const msg = data.toString().trim();
      if (msg) this.log(`[HLS] ${msg}`);
    });

    this.hlsProcess.on('exit', (code) => {
      this.log(`HLS 切片器退出: code=${code}`);
    });

    this.hlsProcess.on('error', (err) => {
      this.log(`HLS 切片器错误: ${err.message}`);
    });
  }

  /**
   * 轮询检查并推送到期切片
   * 逻辑：遍历切片文件，如果文件创建时间 + 延时 ≤ 当前时间，则推送
   */
  private pollAndPush(): void {
    if (!this.running) return;

    const now = Date.now();
    const delayMs = this.config.delaySeconds * 1000;

    // 列出所有 .ts 切片文件
    let files: string[];
    try {
      files = readdirSync(this.segmentDir)
        .filter((f) => f.endsWith('.ts'))
        .sort(); // 按文件名排序（序号递增）
    } catch {
      return; // 目录可能已删除
    }

    // 收集到期的切片
    const readySegments: string[] = [];
    for (const file of files) {
      if (this.pushedSegments.has(file)) continue;

      try {
        const stat = statSync(join(this.segmentDir, file));
        const fileAge = now - stat.mtimeMs;
        // 切片创建时间 + 延时 ≤ 当前时间 → 到期可推送
        if (fileAge >= delayMs) {
          readySegments.push(file);
        }
      } catch {
        // 文件可能正在被写入，跳过
      }
    }

    // 批量推送到期切片
    if (readySegments.length > 0) {
      this.pushSegments(readySegments);
    }
  }

  /**
   * 将切片推送到 RTMP
   * 使用 FFmpeg 将多个 .ts 文件拼接并推送
   */
  private pushSegments(segments: string[]): void {
    // 构建 concat 文件列表（FFmpeg concat 协议格式）
    const concatList = segments
      .map((f) => `file '${join(this.segmentDir, f)}'`)
      .join('\n');

    const listPath = join(this.segmentDir, 'push_list.txt');
    try {
      // 写入 concat 列表
      writeFileSync(listPath, concatList);
    } catch (e) {
      this.log(`写入推送列表失败: ${e}`);
      return;
    }

    // FFmpeg 参数：读取切片列表 → 推送到 RTMP
    const args = [
      '-loglevel', 'warning',
      '-f', 'concat',
      '-safe', '0',
      '-i', listPath,
      '-c:v', 'copy',
      '-c:a', 'copy',
      '-f', 'flv',
      '-flvflags', 'no_duration_filesize',
      this.config.rtmpUrl,
    ];

    this.log(`推送 ${segments.length} 个延时切片到 ${this.config.rtmpUrl}`);

    const proc = spawn('ffmpeg', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    proc.stderr?.on('data', (data: Buffer) => {
      const msg = data.toString().trim();
      if (msg) this.log(`[延时推送] ${msg}`);
    });

    proc.on('exit', (code) => {
      if (code !== 0) {
        this.log(`延时推送退出: code=${code}`);
      }
      // 标记已推送的切片
      for (const seg of segments) {
        this.pushedSegments.add(seg);
      }
    });

    proc.on('error', (err) => {
      this.log(`延时推送错误: ${err.message}`);
    });
  }

  /**
   * 获取 stdin 写入流（供外部写入 mpegts 数据）
   */
  getStdin(): NodeJS.WritableStream | null {
    return this.hlsProcess?.stdin || null;
  }

  /**
   * 停止延时推流
   * 1. 关闭 HLS 切片器 stdin（FFmpeg 会处理完缓冲后退出）
   * 2. 停止轮询
   * 3. 清理临时目录
   */
  stop(): void {
    this.running = false;
    this.log('停止延时推流');

    // 停止轮询
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    // 关闭 HLS 切片器
    if (this.hlsProcess) {
      try { this.hlsProcess.stdin?.end(); } catch {}
      setTimeout(() => {
        if (this.hlsProcess && this.hlsProcess.exitCode === null) {
          this.hlsProcess.kill('SIGTERM');
        }
      }, 3000);
      this.hlsProcess = null;
    }

    // 清理临时目录（延迟 10 秒，等推送进程完成）
    setTimeout(() => {
      try {
        if (existsSync(this.segmentDir)) {
          rmSync(this.segmentDir, { recursive: true, force: true });
          this.log(`已清理延时目录: ${this.segmentDir}`);
        }
      } catch (e) {
        this.log(`清理延时目录失败: ${e}`);
      }
    }, 10000);

    this.pushedSegments.clear();
  }

  /** 是否正在运行 */
  isRunning(): boolean {
    return this.running;
  }
}
