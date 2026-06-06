import { create } from 'zustand';
import { SceneConfig, SourceConfig, TransitionConfig, SourceType } from '@wbs/shared';
import { generateId } from '@/lib/id';

/**
 * 场景和源的状态管理 Store
 * 使用 Zustand 管理所有场景、源、转场相关状态
 * 是整个应用的核心数据层
 */

interface SceneState {
  // 场景列表
  scenes: SceneConfig[];
  // 当前激活的场景 ID
  activeSceneId: string | null;
  // 默认转场配置
  defaultTransition: TransitionConfig;
  // 当前选中的源 ID（用于预览区交互）
  selectedSourceId: string | null;

  // 场景操作
  addScene: (name: string) => string;
  removeScene: (id: string) => void;
  setActiveScene: (id: string) => void;
  renameScene: (id: string, name: string) => void;
  reorderScenes: (fromIndex: number, toIndex: number) => void;

  // 源操作
  addSource: (sceneId: string, type: SourceType, name: string, properties?: Record<string, any>) => string;
  removeSource: (sceneId: string, sourceId: string) => void;
  updateSource: (sceneId: string, sourceId: string, updates: Partial<SourceConfig>) => void;
  reorderSources: (sceneId: string, fromIndex: number, toIndex: number) => void;
  duplicateSource: (sceneId: string, sourceId: string) => void;

  // 选中状态操作（预览区交互使用）
  selectSource: (sourceId: string | null) => void;
  deselectSource: () => void;

  // 转场设置
  setDefaultTransition: (config: Partial<TransitionConfig>) => void;
}

/** 默认源变换属性 */
const DEFAULT_TRANSFORM = {
  x: 0,
  y: 0,
  width: 320,
  height: 240,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
};

export const useSceneStore = create<SceneState>((set, get) => {
  // 初始化默认场景
  const defaultSceneId = generateId();
  const initialScene: SceneConfig = {
    id: defaultSceneId,
    name: '默认场景',
    sources: [],
  };

  return {
    scenes: [initialScene],
    activeSceneId: defaultSceneId,
    defaultTransition: { type: 'fade', duration: 500 },
    selectedSourceId: null,

    /** 添加新场景 */
    addScene: (name: string) => {
      const id = generateId();
      set((state) => ({
        scenes: [...state.scenes, { id, name, sources: [] }],
      }));
      return id;
    },

    /** 删除场景（至少保留一个） */
    removeScene: (id: string) => {
      set((state) => {
        if (state.scenes.length <= 1) return state;
        const scenes = state.scenes.filter((s) => s.id !== id);
        const activeSceneId = state.activeSceneId === id ? scenes[0].id : state.activeSceneId;
        return { scenes, activeSceneId };
      });
    },

    /** 切换激活场景 */
    setActiveScene: (id: string) => set({ activeSceneId: id }),

    /** 重命名场景 */
    renameScene: (id: string, name: string) => {
      set((state) => ({
        scenes: state.scenes.map((s) => (s.id === id ? { ...s, name } : s)),
      }));
    },

    /** 重新排序场景 */
    reorderScenes: (fromIndex: number, toIndex: number) => {
      set((state) => {
        const scenes = [...state.scenes];
        const [moved] = scenes.splice(fromIndex, 1);
        scenes.splice(toIndex, 0, moved);
        return { scenes };
      });
    },

    /** 添加源到场景 */
    addSource: (sceneId: string, type: SourceType, name: string, properties: Record<string, any> = {}) => {
      const id = generateId();
      const source: SourceConfig = {
        id,
        name,
        type,
        visible: true,
        locked: false,
        transform: { ...DEFAULT_TRANSFORM },
        filters: [],
        audioEnabled: ['camera', 'screen', 'media'].includes(type),
        audioVolume: 1.0,
        properties,
      };

      set((state) => ({
        scenes: state.scenes.map((s) =>
          s.id === sceneId ? { ...s, sources: [...s.sources, source] } : s,
        ),
      }));
      return id;
    },

    /** 从场景移除源 */
    removeSource: (sceneId: string, sourceId: string) => {
      set((state) => ({
        scenes: state.scenes.map((s) =>
          s.id === sceneId
            ? { ...s, sources: s.sources.filter((src) => src.id !== sourceId) }
            : s,
        ),
      }));
    },

    /** 更新源属性 */
    updateSource: (sceneId: string, sourceId: string, updates: Partial<SourceConfig>) => {
      set((state) => ({
        scenes: state.scenes.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                sources: s.sources.map((src) =>
                  src.id === sourceId ? { ...src, ...updates } : src,
                ),
              }
            : s,
        ),
      }));
    },

    /** 重新排序源（调整图层顺序） */
    reorderSources: (sceneId: string, fromIndex: number, toIndex: number) => {
      set((state) => ({
        scenes: state.scenes.map((s) => {
          if (s.id !== sceneId) return s;
          const sources = [...s.sources];
          const [moved] = sources.splice(fromIndex, 1);
          sources.splice(toIndex, 0, moved);
          return { ...s, sources };
        }),
      }));
    },

    /** 复制源 */
    duplicateSource: (sceneId: string, sourceId: string) => {
      set((state) => {
        const scene = state.scenes.find((s) => s.id === sceneId);
        if (!scene) return state;
        const source = scene.sources.find((src) => src.id === sourceId);
        if (!source) return state;

        const newSource: SourceConfig = {
          ...JSON.parse(JSON.stringify(source)),
          id: generateId(),
          name: `${source.name} (副本)`,
        };

        return {
          scenes: state.scenes.map((s) =>
            s.id === sceneId ? { ...s, sources: [...s.sources, newSource] } : s,
          ),
        };
      });
    },

    /** 选中源（预览区高亮显示手柄） */
    selectSource: (sourceId) => set({ selectedSourceId: sourceId }),

    /** 取消选中 */
    deselectSource: () => set({ selectedSourceId: null }),

    /** 设置默认转场 */
    setDefaultTransition: (config: Partial<TransitionConfig>) => {
      set((state) => ({
        defaultTransition: { ...state.defaultTransition, ...config },
      }));
    },
  };
});
