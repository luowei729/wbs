import { create } from 'zustand';
import { StreamStatus } from '@wbs/shared';

/**
 * 推流状态 Store
 * 管理推流/录制的实时状态信息
 */

interface StreamState {
  // 推流状态
  isStreaming: boolean;
  // 录制状态
  isRecording: boolean;
  // 推流统计
  status: StreamStatus;

  // 操作
  setStreaming: (streaming: boolean) => void;
  setRecording: (recording: boolean) => void;
  updateStatus: (updates: Partial<StreamStatus>) => void;
  resetStatus: () => void;
}

const INITIAL_STATUS: StreamStatus = {
  streaming: false,
  duration: 0,
  videoBitrate: 0,
  audioBitrate: 0,
  frameRate: 0,
  droppedFrames: 0,
  targets: [],
};

export const useStreamStore = create<StreamState>((set) => ({
  isStreaming: false,
  isRecording: false,
  status: { ...INITIAL_STATUS },

  setStreaming: (streaming) =>
    set((state) => ({
      isStreaming: streaming,
      status: { ...state.status, streaming },
    })),

  setRecording: (recording) => set({ isRecording: recording }),

  updateStatus: (updates) =>
    set((state) => ({
      status: { ...state.status, ...updates },
    })),

  resetStatus: () => set({ status: { ...INITIAL_STATUS } }),
}));
