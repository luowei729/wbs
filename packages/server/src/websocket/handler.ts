/**
 * WebSocket 连接处理器（v2 - 集成 MpegTsMuxer 时间戳协议）
 * 管理每个客户端连接的推流会话
 *
 * 协议说明（与前端 StreamClient 对应）：
 * - JSON 消息：auth / stream-start / stream-stop / stream-config / status
 * - 二进制消息：[1 byte type][8 bytes timestamp_us][payload]
 *   - type 0x01 = 视频编码数据 (H.264 Annex B)
 *   - type 0x02 = 音频编码数据 (AAC 裸帧)
 *   - timestamp_us = 微秒时间戳（Big-Endian uint64，来自 WebCodecs）
 *
 * 关键改进：
 * - 二进制帧携带时间戳，供 MpegTsMuxer 生成 PCR/PTS
 * - 支持延时推流目标（delay 字段）
 */

import { WebSocket } from 'ws';
import { FFmpegManager, PushTarget } from '../ffmpeg/FFmpegManager.js';
import { WSMessage } from '@wbs/shared';

/** 客户端会话状态 */
interface ClientSession {
  id: string;
  ws: WebSocket;
  authenticated: boolean;
  token: string | null;
  ffmpeg: FFmpegManager;
  streaming: boolean;
}

/** 所有活跃连接 */
const connections: Map<string, ClientSession> = new Map();
let connectionCounter = 0;

/**
 * 处理新的 WebSocket 连接
 * @param socket WebSocket 连接实例
 * @param log 日志函数
 */
export function handleConnection(socket: WebSocket, log: (msg: string) => void): void {
  const clientId = `client-${++connectionCounter}`;
  const session: ClientSession = {
    id: clientId,
    ws: socket,
    authenticated: false,
    token: null,
    ffmpeg: new FFmpegManager((msg) => log(`[${clientId}] ${msg}`)),
    streaming: false,
  };

  connections.set(clientId, session);
  log(`新连接: ${clientId}`);

  // 发送欢迎消息
  sendJSON(socket, { type: 'status', data: { clientId, message: '已连接' } });

  // 处理消息（文本 JSON 或二进制编码数据）
  socket.on('message', (raw: Buffer | string) => {
    try {
      if (typeof raw === 'string' || (Buffer.isBuffer(raw) && isJSON(raw))) {
        // JSON 文本消息
        const text = typeof raw === 'string' ? raw : raw.toString('utf-8');
        const msg: WSMessage = JSON.parse(text);
        handleTextMessage(session, msg, log);
      } else if (Buffer.isBuffer(raw) && raw.length > 9) {
        // 二进制编码数据：[1 byte type][8 bytes timestamp_us][payload]
        handleBinaryMessage(session, raw, log);
      }
    } catch (e) {
      log(`消息处理错误: ${e}`);
    }
  });

  // 连接关闭：清理所有推流会话
  socket.on('close', () => {
    log(`连接关闭: ${clientId}`);
    session.ffmpeg.stopAll();
    connections.delete(clientId);
  });

  // 连接错误：清理
  socket.on('error', (err: Error) => {
    log(`连接错误: ${clientId} - ${err.message}`);
    session.ffmpeg.stopAll();
    connections.delete(clientId);
  });
}

/**
 * 处理 JSON 文本消息
 */
function handleTextMessage(
  session: ClientSession,
  msg: WSMessage,
  log: (msg: string) => void,
): void {
  switch (msg.type) {
    case 'auth': {
      // 认证：简化处理，接受任意 token
      const token = msg.data?.token;
      if (token) {
        session.authenticated = true;
        session.token = token;
        sendJSON(session.ws, { type: 'status', data: { authenticated: true } });
        log(`客户端已认证`);
      } else {
        sendJSON(session.ws, { type: 'error', data: { message: '缺少认证 token' } });
      }
      break;
    }

    case 'stream-config': {
      // 编码配置更新（宽高、码率、采样率等）
      if (msg.data) {
        session.ffmpeg.setConfig(msg.data);
        log(`编码配置已更新: ${JSON.stringify(msg.data)}`);
      }
      break;
    }

    case 'stream-start': {
      // 开始推流：为每个启用的目标启动 FFmpeg
      if (!session.authenticated) {
        sendJSON(session.ws, { type: 'error', data: { message: '未认证' } });
        break;
      }

      const targets: PushTarget[] = msg.data?.targets || [];
      if (targets.length === 0) {
        sendJSON(session.ws, { type: 'error', data: { message: '未配置推流目标' } });
        break;
      }

      // 如果有新的配置，先更新
      if (msg.data?.config) {
        session.ffmpeg.setConfig(msg.data.config);
      }

      // 为每个启用的目标启动推流
      let startedCount = 0;
      for (const target of targets) {
        if (!target.enabled) continue;

        // 拼接完整 RTMP URL（rtmpUrl + streamKey）
        const rtmpUrl = target.streamKey
          ? `${target.rtmpUrl}/${target.streamKey}`
          : target.rtmpUrl;

        const success = session.ffmpeg.startTarget({
          ...target,
          rtmpUrl,
        });

        if (success) startedCount++;
      }

      session.streaming = true;
      sendJSON(session.ws, {
        type: 'status',
        data: { streaming: true, targets: startedCount },
      });
      log(`推流已启动 (${startedCount} 个目标)`);
      break;
    }

    case 'stream-stop': {
      // 停止所有推流
      session.ffmpeg.stopAll();
      session.streaming = false;
      sendJSON(session.ws, { type: 'status', data: { streaming: false } });
      log(`推流已停止`);
      break;
    }

    case 'status': {
      // 心跳响应
      sendJSON(session.ws, { type: 'status', data: { pong: Date.now() } });
      break;
    }

    default:
      log(`未知消息类型: ${msg.type}`);
  }
}

/**
 * 处理二进制编码数据
 * 协议格式：[1 byte type][8 bytes timestamp_us Big-Endian][payload]
 * type: 0x01 = 视频 (H.264 Annex B), 0x02 = 音频 (AAC 裸帧)
 *
 * 时间戳来自 WebCodecs EncodedVideoChunk.timestamp / EncodedAudioChunk.timestamp
 * 单位为微秒，MpegTsMuxer 需要此值来生成 PCR/PTS 时钟参考
 */
function handleBinaryMessage(
  session: ClientSession,
  data: Buffer,
  log: (msg: string) => void,
): void {
  if (!session.streaming) return;

  // 解析消息头
  const type = data[0];

  // 读取 8 字节 Big-Endian 时间戳（微秒）
  // 使用 readBigUInt64BE 或手动解析（兼容低版本 Node）
  let timestampUs: number;
  try {
    timestampUs = Number(data.readBigUInt64BE(1));
  } catch {
    // 兼容处理：手动解析高 32 位 + 低 32 位
    const high = data.readUInt32BE(1);
    const low = data.readUInt32BE(5);
    timestampUs = high * 0x100000000 + low;
  }

  // 提取 payload（跳过 1 byte type + 8 bytes timestamp = 9 bytes）
  const payload = data.subarray(9);
  if (payload.length === 0) return;

  // 分发到所有活跃 FFmpeg 会话
  switch (type) {
    case 0x01: // 视频数据 (H.264 Annex B)
      session.ffmpeg.broadcastVideo(payload, timestampUs);
      break;
    case 0x02: // 音频数据 (AAC 裸帧)
      session.ffmpeg.broadcastAudio(payload, timestampUs);
      break;
    default:
      log(`未知二进制类型: 0x${type.toString(16)}`);
  }
}

/**
 * 发送 JSON 消息到客户端
 */
function sendJSON(ws: WebSocket, msg: WSMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

/**
 * 判断 Buffer 是否为 JSON 文本
 * 检查首字节是否为 '{'(0x7b) 或 '['(0x5b)
 */
function isJSON(buf: Buffer): boolean {
  if (buf.length === 0) return false;
  const first = buf[0];
  return first === 0x7b || first === 0x5b;
}

/**
 * 获取所有活跃连接信息（REST API 使用）
 */
export function getConnectionStats() {
  return Array.from(connections.values()).map((s) => ({
    id: s.id,
    authenticated: s.authenticated,
    streaming: s.streaming,
    sessions: s.ffmpeg.getActiveSessions(),
  }));
}
