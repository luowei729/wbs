/**
 * WBS 后端服务入口
 * 使用 Fastify 框架，提供 WebSocket 服务和 REST API
 * 负责接收前端编码数据并通过 FFmpeg 推流到 RTMP 目标
 */
import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { handleConnection, getConnectionStats } from './websocket/handler.js';

const PORT = parseInt(process.env.WBS_PORT || '3001', 10);
const HOST = process.env.WBS_HOST || '0.0.0.0';

async function main() {
  // 创建 Fastify 实例，启用日志
  const app = Fastify({ logger: true });

  // 注册 CORS 插件，允许前端跨域访问
  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  // 注册 WebSocket 插件
  await app.register(websocket);

  // 健康检查端点
  app.get('/wbs/api/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  // 推流状态查询 API
  app.get('/wbs/api/stats', async () => {
    return { connections: getConnectionStats() };
  });

  // WebSocket 连接处理
  app.register(async function (app) {
    app.get('/wbs/ws', { websocket: true }, (socket, req) => {
      handleConnection(socket, (msg) => app.log.info(msg));
    });
  });

  // 启动服务
  await app.listen({ port: PORT, host: HOST });
  app.log.info(`WBS 后端服务启动于 ${HOST}:${PORT}`);
}

main().catch((err) => {
  console.error('服务启动失败:', err);
  process.exit(1);
});
