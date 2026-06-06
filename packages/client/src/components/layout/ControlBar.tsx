import { useEffect, useRef } from 'react';
import { useStreamStore } from '@/stores/streamStore';
import { startStreaming, stopStreaming, startRecording, stopRecording } from '@/streaming/StreamingController';

/**
 * 底部控制栏
 * 推流/录制按钮和实时状态信息
 * 按钮点击通过 StreamingController 启动/停止完整的编码管线
 */
export function ControlBar() {
  const isStreaming = useStreamStore((s) => s.isStreaming);
  const isRecording = useStreamStore((s) => s.isRecording);
  const status = useStreamStore((s) => s.status);

  // 推流时长计时器
  const timerRef = useRef<number>(0);
  useEffect(() => {
    if (isStreaming || isRecording) {
      timerRef.current = window.setInterval(() => {
        useStreamStore.getState().updateStatus({
          duration: useStreamStore.getState().status.duration + 1,
        });
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isStreaming, isRecording]);

  /** 格式化时长为 HH:MM:SS */
  const formatDuration = (seconds: number): string => {
    const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
    const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  return (
    <footer className="h-8 bg-obs-panel border-t border-obs-border flex items-center justify-between px-4 shrink-0 text-xs">
      <div className="flex items-center gap-3">
        {/* 推流按钮 */}
        <button
          onClick={() => isStreaming ? stopStreaming() : startStreaming()}
          className={`px-3 py-0.5 rounded text-xs font-medium transition-colors ${
            isStreaming
              ? 'bg-obs-danger hover:bg-red-600 text-white'
              : 'bg-obs-accent hover:bg-obs-accent-hover text-white'
          }`}
        >
          {isStreaming ? '停止推流' : '开始推流'}
        </button>

        {/* 录制按钮 */}
        <button
          onClick={() => isRecording ? stopRecording() : startRecording()}
          className={`px-3 py-0.5 rounded text-xs font-medium transition-colors ${
            isRecording
              ? 'bg-red-700 hover:bg-red-800 text-white'
              : 'bg-obs-danger hover:bg-red-500 text-white'
          }`}
        >
          {isRecording ? '停止录制' : '开始录制'}
        </button>

        {/* 推流/录制状态指示 */}
        {(isStreaming || isRecording) && (
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            <span className="text-obs-text-dim">
              {isStreaming ? '推流中' : ''}
              {isStreaming && isRecording ? ' / ' : ''}
              {isRecording ? '录制中' : ''}
            </span>
          </span>
        )}
      </div>

      {/* 状态信息 */}
      <div className="flex items-center gap-4 text-obs-text-dim">
        <span>码率: {status.videoBitrate > 0 ? `${Math.round(status.videoBitrate / 1000)} kbps` : '-- kbps'}</span>
        <span>帧率: {status.frameRate > 0 ? `${Math.round(status.frameRate)} fps` : '-- fps'}</span>
        <span>丢帧: {status.droppedFrames}</span>
        <span>时长: {formatDuration(status.duration)}</span>
      </div>
    </footer>
  );
}
