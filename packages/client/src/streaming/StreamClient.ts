/**
 * WebSocket 推流客户端
 * 负责与后端建立 WebSocket 连接，发送编码数据
 * 支持自动重连和心跳检测
 */

import { WSMessage } from '@wbs/shared';

export class StreamClient {
  private ws: WebSocket | null = null;
  private url: string;
  private token: string;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 5;
  private reconnectDelay: number = 2000; // 毫秒
  private heartbeatInterval: number | null = null;
  private connected: boolean = false;

  // 回调
  private onStatusChange?: (connected: boolean) => void;
  private onMessage?: (msg: WSMessage) => void;
  private onError?: (error: string) => void;

  constructor(url: string, token: string) {
    this.url = url;
    this.token = token;
  }

  /** 设置回调 */
  setCallbacks(callbacks: {
    onStatusChange?: (connected: boolean) => void;
    onMessage?: (msg: WSMessage) => void;
    onError?: (error: string) => void;
  }): void {
    this.onStatusChange = callbacks.onStatusChange;
    this.onMessage = callbacks.onMessage;
    this.onError = callbacks.onError;
  }

  /** 建立连接 */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onopen = () => {
          this.connected = true;
          this.reconnectAttempts = 0;
          this.onStatusChange?.(true);
          this.startHeartbeat();

          // 发送认证消息
          this.send({ type: 'auth', data: { token: this.token } });
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            if (typeof event.data === 'string') {
              const msg: WSMessage = JSON.parse(event.data);
              this.onMessage?.(msg);
            }
          } catch (e) {
            console.warn('解析 WebSocket 消息失败:', e);
          }
        };

        this.ws.onclose = () => {
          this.connected = false;
          this.stopHeartbeat();
          this.onStatusChange?.(false);
          this.attemptReconnect();
        };

        this.ws.onerror = () => {
          this.onError?.('WebSocket 连接错误');
          reject(new Error('连接失败'));
        };
      } catch (e) {
        reject(e);
      }
    });
  }

  /** 发送消息 */
  send(msg: WSMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  /**
   * 发送二进制数据（编码帧 + 时间戳）
   * 协议格式：[1 byte type][8 bytes timestamp_us BigEndian][payload]
   * 时间戳来自 WebCodecs，单位微秒，供后端 MpegTsMuxer 生成 PCR/PTS
   */
  sendBinary(data: ArrayBuffer, type: 'video' | 'audio', timestampUs: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // 构造消息：1 byte 类型 + 8 bytes 时间戳 + payload
    const header = new Uint8Array(9);
    header[0] = type === 'video' ? 0x01 : 0x02;

    // 写入 8 字节 BigEndian 时间戳
    // 使用 DataView 避免 TypedArray 端序问题
    const view = new DataView(header.buffer, 1, 8);
    // 分高 32 位和低 32 位写入（兼容不支持 BigInt 的环境）
    const high = Math.floor(timestampUs / 0x100000000);
    const low = timestampUs >>> 0;
    view.setUint32(0, high, false); // BigEndian
    view.setUint32(4, low, false);

    const combined = new Uint8Array(header.length + data.byteLength);
    combined.set(header);
    combined.set(new Uint8Array(data), header.length);
    this.ws.send(combined);
  }

  /** 尝试重连 */
  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.onError?.('达到最大重连次数，放弃重连');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(1.5, this.reconnectAttempts - 1);

    setTimeout(() => {
      this.connect().catch(() => {});
    }, delay);
  }

  /** 启动心跳 */
  private startHeartbeat(): void {
    this.heartbeatInterval = window.setInterval(() => {
      this.send({ type: 'status', data: { ping: Date.now() } });
    }, 5000);
  }

  /** 停止心跳 */
  private stopHeartbeat(): void {
    if (this.heartbeatInterval !== null) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  /** 是否已连接 */
  isConnected(): boolean {
    return this.connected;
  }

  /** 断开连接 */
  disconnect(): void {
    this.stopHeartbeat();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.onStatusChange?.(false);
  }
}
