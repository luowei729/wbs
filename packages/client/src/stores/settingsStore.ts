import { create } from 'zustand';
import { VideoEncodeConfig, AudioEncodeConfig, StreamTarget, PRESET_TEMPLATES } from '@wbs/shared';
import { generateId } from '@/lib/id';

/**
 * 设置状态 Store
 * 管理编码参数、推流目标、输出设置等全局配置
 * 数据持久化到 localStorage
 */

interface SettingsState {
  // 视频编码配置
  video: VideoEncodeConfig;
  // 音频编码配置
  audio: AudioEncodeConfig;
  // 推流目标列表（多路推流）
  streamTargets: StreamTarget[];
  // Canvas 输出分辨率
  outputWidth: number;
  outputHeight: number;

  // 操作方法
  setVideoConfig: (config: Partial<VideoEncodeConfig>) => void;
  setAudioConfig: (config: Partial<AudioEncodeConfig>) => void;
  setOutputSize: (width: number, height: number) => void;
  applyPreset: (index: number) => void;

  // 推流目标管理
  addStreamTarget: (name: string, rtmpUrl: string, streamKey: string, delay?: number) => string;
  removeStreamTarget: (id: string) => void;
  updateStreamTarget: (id: string, updates: Partial<StreamTarget>) => void;

  // 持久化
  saveToStorage: () => void;
  loadFromStorage: () => void;
}

const STORAGE_KEY = 'wbs-settings';

/** 默认视频配置（高画质） */
const DEFAULT_VIDEO: VideoEncodeConfig = { ...PRESET_TEMPLATES[2].video };
const DEFAULT_AUDIO: AudioEncodeConfig = { ...PRESET_TEMPLATES[2].audio };

export const useSettingsStore = create<SettingsState>((set, get) => ({
  video: DEFAULT_VIDEO,
  audio: DEFAULT_AUDIO,
  streamTargets: [],
  outputWidth: 1280,
  outputHeight: 720,

  setVideoConfig: (config) => {
    set((state) => {
      const video = { ...state.video, ...config };
      return { video };
    });
    get().saveToStorage();
  },

  setAudioConfig: (config) => {
    set((state) => {
      const audio = { ...state.audio, ...config };
      return { audio };
    });
    get().saveToStorage();
  },

  setOutputSize: (width, height) => {
    set({ outputWidth: width, outputHeight: height });
    get().saveToStorage();
  },

  /** 应用预设模板 */
  applyPreset: (index) => {
    const preset = PRESET_TEMPLATES[index];
    if (!preset) return;
    set({
      video: { ...preset.video },
      audio: { ...preset.audio },
      outputWidth: preset.video.width,
      outputHeight: preset.video.height,
    });
    get().saveToStorage();
  },

  addStreamTarget: (name, rtmpUrl, streamKey, delay = 0) => {
    const id = generateId();
    set((state) => ({
      streamTargets: [...state.streamTargets, { id, name, rtmpUrl, streamKey, enabled: true, delay }],
    }));
    get().saveToStorage();
    return id;
  },

  removeStreamTarget: (id) => {
    set((state) => ({
      streamTargets: state.streamTargets.filter((t) => t.id !== id),
    }));
    get().saveToStorage();
  },

  updateStreamTarget: (id, updates) => {
    set((state) => ({
      streamTargets: state.streamTargets.map((t) =>
        t.id === id ? { ...t, ...updates } : t,
      ),
    }));
    get().saveToStorage();
  },

  /** 保存配置到 localStorage */
  saveToStorage: () => {
    try {
      const { video, audio, streamTargets, outputWidth, outputHeight } = get();
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        video, audio, streamTargets, outputWidth, outputHeight,
      }));
    } catch (e) {
      console.warn('保存设置失败:', e);
    }
  },

  /** 从 localStorage 加载配置 */
  loadFromStorage: () => {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (!data) return;
      const parsed = JSON.parse(data);
      set({
        video: { ...DEFAULT_VIDEO, ...parsed.video },
        audio: { ...DEFAULT_AUDIO, ...parsed.audio },
        streamTargets: parsed.streamTargets || [],
        outputWidth: parsed.outputWidth || 1280,
        outputHeight: parsed.outputHeight || 720,
      });
    } catch (e) {
      console.warn('加载设置失败:', e);
    }
  },
}));
