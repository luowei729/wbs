import { Volume2, VolumeX } from 'lucide-react';
import { useSceneStore } from '@/stores/sceneStore';

/**
 * 混音器面板组件
 * 显示各源的音量控制、VU 表、静音按钮
 */
export function MixerPanel() {
  const scenes = useSceneStore((s) => s.scenes);
  const activeSceneId = useSceneStore((s) => s.activeSceneId);
  const updateSource = useSceneStore((s) => s.updateSource);

  const activeScene = scenes.find((s) => s.id === activeSceneId);
  // 只显示有音频的源
  const audioSources = activeScene?.sources.filter((s) => s.audioEnabled) || [];

  return (
    <div className="h-full flex flex-col bg-obs-panel border border-obs-border m-1 rounded">
      <div className="flex items-center px-3 py-1.5 border-b border-obs-border">
        <span className="text-xs font-medium text-obs-text">混音器</span>
      </div>

      <div className="flex-1 flex items-stretch gap-2 p-2 overflow-x-auto">
        {audioSources.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-obs-text-dim">
            暂无音频源
          </div>
        ) : (
          audioSources.map((source) => (
            <div
              key={source.id}
              className="flex flex-col items-center gap-1 min-w-[80px] bg-obs-bg rounded p-2"
            >
              {/* 源名称 */}
              <span className="text-xs text-obs-text-dim truncate w-full text-center">
                {source.name}
              </span>

              {/* VU 表（简化显示） */}
              <div className="flex-1 w-3 bg-obs-border rounded-full overflow-hidden relative">
                <div
                  className="absolute bottom-0 w-full bg-gradient-to-t from-obs-success via-obs-warning to-obs-danger rounded-full transition-all"
                  style={{ height: `${source.audioVolume * 60}%` }}
                />
              </div>

              {/* 音量滑块 */}
              <input
                type="range"
                min="0"
                max="200"
                value={source.audioVolume * 100}
                onChange={(e) =>
                  updateSource(activeSceneId!, source.id, {
                    audioVolume: parseInt(e.target.value) / 100,
                  })
                }
                className="w-full h-1 accent-obs-accent"
              />

              {/* 音量值 + 静音按钮 */}
              <div className="flex items-center gap-1">
                <button
                  onClick={() =>
                    updateSource(activeSceneId!, source.id, {
                      audioVolume: source.audioVolume > 0 ? 0 : 1,
                    })
                  }
                  className={`p-0.5 ${source.audioVolume === 0 ? 'text-obs-danger' : 'text-obs-text-dim'}`}
                >
                  {source.audioVolume === 0 ? <VolumeX size={12} /> : <Volume2 size={12} />}
                </button>
                <span className="text-xs text-obs-text-dim">
                  {Math.round(source.audioVolume * 100)}%
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
