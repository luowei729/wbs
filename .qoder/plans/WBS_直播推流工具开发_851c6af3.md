# WBS Web 直播编码推流工具 - 完整开发计划

## 项目概述
- 路径: `/root/wbs/`
- 集成到主站 `/root/www/` 的 `/wbs/` 子路径
- 主站使用 Apache + supervisor（非 Nginx），Go control-plane API 在 18081 端口

## Task 1: 工程脚手架搭建
1. 初始化 Monorepo 结构 (pnpm workspace + Turborepo)
```
wbs/
├── packages/
│   ├── client/        # React + Vite + TypeScript
│   ├── server/        # Node.js + Fastify
│   └── shared/        # 共享类型/常量
├── pnpm-workspace.yaml
├── turbo.json
└── package.json
```
2. 安装核心依赖: react, vite, typescript, tailwindcss, zustand, shadcn/ui, react-resizable-panels, fastify, ws, fluent-ffmpeg
3. 配置 Vite base 为 `/wbs/`
4. 配置 TypeScript, ESLint, Prettier
5. 验证: `pnpm dev` 能启动前后端

## Task 2: WebGL 渲染引擎核心
路径: `packages/client/src/renderer/`
1. `WebGLRenderer.ts` — WebGL 2.0 上下文管理、画布初始化
2. `TextureManager.ts` — 纹理创建/更新/销毁（视频帧、图片）
3. `ShaderManager.ts` — Shader 编译/缓存/切换
4. `QuadRenderer.ts` — 2D 四边形渲染（顶点缓冲区、变换矩阵）
5. `Compositor.ts` — 多图层合成器（z-order、混合模式）
6. `FramebufferManager.ts` — FBO 管理（离屏渲染用于滤镜链和转场）
7. 基础 Shader: `quad.vert`, `texture.frag`, `solid.frag`
8. 验证: Canvas 上能渲染一张静态图片

## Task 3: 滤镜系统 (WebGL Shader Pipeline)
路径: `packages/client/src/renderer/filters/`
1. `FilterPipeline.ts` — 滤镜链管理器（多 Pass 渲染）
2. 实现各滤镜 Fragment Shader:
   - `brightness-contrast-saturation.frag` — 亮度/对比度/饱和度
   - `chroma-key.frag` — 色度键（绿幕抠像）
   - `gaussian-blur.frag` — 高斯模糊（两 Pass 分离）
   - `sharpen.frag` — 锐化
3. `TransformFilter.ts` — 裁剪/缩放/旋转（顶点变换）
4. 验证: 滤镜能应用到纹理并正确显示

## Task 4: 转场效果系统
路径: `packages/client/src/renderer/transitions/`
1. `TransitionManager.ts` — 转场状态管理（两场景 FBO 交叉混合）
2. 实现各转场 Shader:
   - `fade.frag` — 淡入淡出 (alpha 混合)
   - `slide.frag` — 左右/上下滑动
   - `wipe.frag` — 擦除
   - `zoom.frag` — 缩放过渡
3. 验证: 两个场景纹理间能平滑切换

## Task 5: 源管理系统
路径: `packages/client/src/sources/`
1. `SourceManager.ts` — 源生命周期管理（创建/销毁/更新）
2. 各源类型实现:
   - `CameraSource.ts` — getUserMedia 采集
   - `ScreenSource.ts` — getDisplayMedia 采集
   - `ImageSource.ts` — 图片加载（PNG/JPG/GIF）
   - `TextSource.ts` — Canvas 2D 渲染文字转纹理
   - `MediaSource.ts` — video/audio 元素
   - `BrowserSource.ts` — iframe 截图
   - `ColorSource.ts` — 纯色/渐变填充
3. `SourceTransform.ts` — 位置/缩放/旋转变换矩阵计算
4. 验证: 各源类型能上传纹理并在 WebGL 画布渲染

## Task 6: 预览窗口与源交互
路径: `packages/client/src/components/preview/`
1. `PreviewCanvas.tsx` — WebGL Canvas 组件
2. `SourceOverlay.tsx` — 透明 DOM 层，实现手柄控制
3. `TransformHandles.tsx` — 四角/四边缩放手柄 + 旋转手柄
4. `DragController.ts` — 拖拽移动逻辑
5. `SnapGuide.ts` — 吸附对齐辅助线
6. `LayerManager.ts` — 图层排序（拖拽调整 z-order）
7. 验证: 能在预览区拖拽/缩放/旋转源

## Task 7: 场景系统
路径: `packages/client/src/scene/`
1. `SceneManager.ts` — 场景 CRUD、切换逻辑
2. `SceneStore.ts` — Zustand 状态管理
3. `SceneList.tsx` — 场景列表 UI 组件
4. 场景与转场联动
5. 验证: 多场景创建/切换/删除正常

## Task 8: 音频混音系统
路径: `packages/client/src/audio/`
1. `AudioMixer.ts` — Web Audio API 混音器核心
2. `AudioChannel.ts` — 单路音频通道（GainNode + AnalyserNode）
3. `VUMeter.ts` — 实时电平表组件
4. 音频滤镜:
   - `NoiseSuppressor.ts` — 噪声抑制
   - `AudioGain.ts` — 增益控制
   - `Compressor.ts` — 动态压缩器 (DynamicsCompressorNode)
5. `MixerPanel.tsx` — 混音器 UI（音量滑块/静音/VU 表/声道选择）
6. 验证: 多路音频混合、VU 表跳动、滤镜生效

## Task 9: WebCodecs 编码器
路径: `packages/client/src/encoder/`
1. `VideoEncoderManager.ts` — VideoEncoder 管理（H.264 编码参数）
2. `AudioEncoderManager.ts` — AudioEncoder 管理（AAC 编码）
3. `FrameCapture.ts` — 从 WebGL Canvas 捕获 VideoFrame
4. `EncoderPipeline.ts` — 编码流水线（捕获 -> 编码 -> 分发）
5. 编码数据双路分发: WebSocket 推流 + MP4 Muxer 录制
6. 验证: 能编码出 H.264 帧数据

## Task 10: 本地录制
路径: `packages/client/src/recorder/`
1. `MP4Recorder.ts` — mp4-muxer 封装（共用编码流写入 MP4）
2. `RecordController.ts` — 录制状态管理
3. 录制结束通过 Blob + URL.createObjectURL 提供下载
4. 验证: 录制生成可播放的 MP4 文件

## Task 11: 推流 WebSocket 客户端
路径: `packages/client/src/streaming/`
1. `StreamClient.ts` — WebSocket 连接管理（重连/心跳）
2. `StreamProtocol.ts` — 前后端通信协议定义
3. 推流状态 UI: 连接状态、码率、帧率、丢帧、推流时长
4. 验证: 能连接后端 WebSocket 并发送编码数据

## Task 12: 后端 - Fastify + WebSocket 服务
路径: `packages/server/src/`
1. `server.ts` — Fastify 服务器启动
2. `websocket/handler.ts` — WebSocket 连接处理
3. `ffmpeg/FFmpegManager.ts` — FFmpeg 子进程管理
4. `rtmp/RTMPService.ts` — RTMP 多路推流（一份输入，多路 FLV/RTMP 输出）
5. `auth/auth.ts` — 通过 control-plane API 验证用户 token
6. 多路推流: 用户在设置面板配置多个 RTMP 地址，后端 FFmpeg 同时推多路
7. API 端点: 推流状态查询、多路推流管理
8. 验证: 接收 WebSocket 数据 -> FFmpeg -> RTMP 推流成功

## Task 13: 设置面板
路径: `packages/client/src/components/settings/`
1. `SettingsDialog.tsx` — 设置弹窗主组件
2. `StreamSettings.tsx` — 推流设置（多路 RTMP 地址/密钥）
3. `VideoSettings.tsx` — 视频设置（分辨率/帧率/码率/Profile/关键帧间隔）
4. `AudioSettings.tsx` — 音频设置（码率/采样率）
5. `PresetTemplates.tsx` — 预设模板（低/中/高/超高画质）
6. `OutputSettings.tsx` — 输出设置（Canvas 分辨率）
7. localStorage + IndexedDB 持久化配置
8. 验证: 设置保存/加载正常

## Task 14: 主 UI 布局组装
路径: `packages/client/src/components/layout/`
1. `AppLayout.tsx` — react-resizable-panels 主布局
2. `TopBar.tsx` — 顶部操作栏（场景切换、设置按钮）
3. `ControlBar.tsx` — 底部控制栏（开始推流/录制按钮 + 状态栏）
4. `SourcePanel.tsx` — 源列表面板（添加/删除/排序/锁定/隐藏）
5. `SourceProperties.tsx` — 源属性/滤镜配置面板
6. `ScenePanel.tsx` — 场景列表面板
7. `MixerPanel.tsx` — 混音器面板
8. 深色主题 Tailwind 配置
9. 验证: 全部面板正确显示、可调整大小、可折叠

## Task 15: 主站集成
1. 主站侧边栏添加「直播编码推流 WBS」菜单（`/root/www/console/` 下各页面）
2. 创建 `/root/www/console/wbs.php` — 认证检查 + 传递 token 给 WBS 前端
3. Apache 配置添加 ProxyPass: `/wbs/` -> WBS 前端, `/wbs/ws/` -> WBS 后端
4. WBS 前端从 PHP 页面获取用户 token（postMessage 或 window 变量）
5. WBS 后端调用 control-plane `/api/v1/auth/verify` 验证 token
6. Dockerfile 添加 WBS 构建步骤 + supervisor 进程
7. 验证: 从主站菜单进入 WBS 页面，认证正常

## Task 16: Docker 部署配置
1. `packages/server/Dockerfile` — Node.js + FFmpeg 后端镜像
2. `packages/client/Dockerfile` — 前端构建
3. 主站 Dockerfile 集成 WBS（Apache 代理 + supervisor 进程）
4. Apache 配置更新（ProxyPass WBS 静态文件和 WebSocket）
5. 验证: docker-compose up 能正常运行

## Task 17: 全流程浏览器测试
1. 使用无头 Chrome 访问主站
2. 登录主站 -> 进入 WBS 页面
3. 测试源添加（摄像头/图片/文本）
4. 测试预览区拖拽/缩放/旋转
5. 测试场景切换 + 转场效果
6. 测试滤镜效果
7. 测试混音器
8. 测试设置面板
9. 测试本地录制
10. 测试推流（需要可用的 RTMP 服务器）

## 技术栈汇总
- **前端**: React 18 + Vite + TypeScript + Tailwind CSS + Shadcn/UI + Zustand + react-resizable-panels
- **渲染**: 原生 WebGL 2.0 (自定义轻量渲染器)
- **编码**: WebCodecs API (VideoEncoder + AudioEncoder)
- **音频**: Web Audio API (GainNode + AnalyserNode + DynamicsCompressorNode)
- **录制**: mp4-muxer (共用编码流)
- **后端**: Node.js + Fastify + WebSocket (ws) + fluent-ffmpeg
- **部署**: Docker + Apache ProxyPass + supervisor
- **工程**: pnpm workspace + Turborepo (Monorepo)
