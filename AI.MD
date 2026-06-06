#要求代码里每步都要注释功能的实现和实现的原因，为后期排查问题和开发做好基础
请调用智能体并行工作。
按照项目代码功能结构,功能区域划分规则，进行开发修改，不要擅自改变代码架构和功能划分结构。
你先规划架构，不明白的细节可以先和我提问确认，再写代码，你开发阶段可以打开 无头 chrome 访问主站页面调试验证。
每次写代码前先给"改动前总结"，写完后给"改动后总结"，每次更改变动要检查修改中文写入项目的AI.MD记录写入日期和时间，方便后期再开发修改的时候快速定位

---
变更记录：
2026-06-06 WBS Task 12修复+延时推流: MpegTsMuxer+HLS延时+渲染循环修复
  - 推流核心修复（MpegTsMuxer）：
    - 新建 server/src/ffmpeg/MpegTsMuxer.ts（将 WebCodecs 原始 H.264/AAC 封装为标准 mpegts 流）
    - 解决问题：前端发送裸 H.264+AAC，后端 -f mpegts 无法解析
    - 实现：PAT/PMT 表构造 + PES 封装 + PCR/PTS 时间戳 + ADTS 头 + CRC32
  - 延时推流功能（HLS 切片缓存）：
    - 新建 server/src/ffmpeg/DelayedPusher.ts
    - 原理：FFmpeg 生成 HLS 切片→临时目录→定时器检查(创建时间+延时≤现在)→FFmpeg 推送到 RTMP
    - delay=0 实时推流，delay>0 通过 HLS 切片缓存实现延时
  - 后端架构更新：
    - 重写 server/src/ffmpeg/FFmpegManager.ts（集成 MpegTsMuxer + DelayedPusher，支持实时/延时双模式）
    - 重写 server/src/websocket/handler.ts（二进制协议增加 8 字节时间戳，供 MpegTsMuxer 生成 PCR/PTS）
  - 前端协议更新：
    - 修改 StreamClient.ts sendBinary()（消息格式：[1byte type][8bytes timestamp_us][payload]）
    - 修改 StreamingController.ts（从 EncodedVideoChunk.timestamp 提取时间戳传给后端）
  - 延时配置 UI：
    - shared/index.ts StreamTarget 增加 delay 字段
    - settingsStore.ts addStreamTarget 增加 delay 参数
    - SettingsDialog.tsx 推流目标卡片增加延时输入框
  - 渲染循环修复（上个会话）：
    - PreviewCanvas.tsx 使用 scenesRef + subscribe 解决 useEffect 闭包捕获问题
    - SourcePanel.tsx 替换 window.prompt 为自定义模态对话框
  - 浏览器测试结果：全部 6 项通过
    - 页面加载/设置对话框/推流目标配置(含延时)/源添加/控制栏

2026-06-06 WBS Task 6+12+14: 预览交互+后端推流+属性面板+编码管线联通
  - Task 6 预览窗口与源交互：
    - 新建 coordinateUtils.ts（Canvas↔屏幕坐标转换）
    - 新建 SnapGuide.ts（吸附对齐检测，5px阈值）
    - 新建 DragController.ts（拖拽/缩放/旋转控制器）
    - 新建 LayerManager.ts（图层排序工具）
    - 新建 TransformHandles.tsx（SVG选中框+8缩放手柄+旋转手柄）
    - 新建 SourceOverlay.tsx（透明DOM覆盖层+命中检测+拖拽调度）
    - 修改 sceneStore.ts（新增 selectedSourceId + selectSource/deselectSource）
    - 修改 PreviewCanvas.tsx（包裹容器+叠加SourceOverlay）
  - Task 12 后端 WebSocket + FFmpeg：
    - 新建 server/src/ffmpeg/FFmpegManager.ts（FFmpeg子进程管理，stdin管道输入，多目标推流）
    - 新建 server/src/websocket/handler.ts（WebSocket消息处理，auth/stream-config/stream-start/stop，二进制帧分发）
    - 修改 server/src/server.ts（集成WebSocket处理器+REST API /wbs/api/stats）
  - Task 14 源属性面板：
    - 新建 source/SourceProperties.tsx（变换属性+文本/图片/媒体/颜色源类型特有属性）
    - 修改 AppLayout.tsx（右侧面板增加属性面板区域）
  - 编码管线联通：
    - 新建 streaming/StreamingController.ts（EncoderPipeline+StreamClient+MP4Recorder整合）
    - 修改 ControlBar.tsx（按钮点击触发实际推流/录制流程）
  - SourcePanel 增强：
    - 新增上移/下移图层按钮
    - 新增点击源列表项选中源（高亮显示+联动属性面板）
  - 浏览器测试结果：全部 9 项测试通过，无JS错误
    - 页面加载/场景管理/源添加/源选中交互/属性面板/图层排序/设置对话框/混音器/控制栏
