import { useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { useSettingsStore } from '@/stores/settingsStore';
import { PRESET_TEMPLATES } from '@wbs/shared';

/**
 * 设置面板弹窗
 * 包含视频/音频编码参数、推流目标、预设模板
 */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const video = useSettingsStore((s) => s.video);
  const audio = useSettingsStore((s) => s.audio);
  const streamTargets = useSettingsStore((s) => s.streamTargets);
  const outputWidth = useSettingsStore((s) => s.outputWidth);
  const outputHeight = useSettingsStore((s) => s.outputHeight);
  const setVideoConfig = useSettingsStore((s) => s.setVideoConfig);
  const setAudioConfig = useSettingsStore((s) => s.setAudioConfig);
  const setOutputSize = useSettingsStore((s) => s.setOutputSize);
  const applyPreset = useSettingsStore((s) => s.applyPreset);
  const addStreamTarget = useSettingsStore((s) => s.addStreamTarget);
  const removeStreamTarget = useSettingsStore((s) => s.removeStreamTarget);
  const updateStreamTarget = useSettingsStore((s) => s.updateStreamTarget);

  const [tab, setTab] = useState<'video' | 'audio' | 'stream' | 'output'>('video');
  const [newTarget, setNewTarget] = useState({ name: '', rtmpUrl: '', streamKey: '', delay: 0 });

  const tabs = [
    { key: 'video' as const, label: '视频' },
    { key: 'audio' as const, label: '音频' },
    { key: 'stream' as const, label: '推流' },
    { key: 'output' as const, label: '输出' },
  ];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-obs-panel border border-obs-border rounded-lg w-[600px] max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题栏 */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-obs-border">
          <h2 className="text-sm font-medium text-obs-text">设置</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-obs-hover text-obs-text-dim">
            <X size={16} />
          </button>
        </div>

        {/* 标签页 */}
        <div className="flex border-b border-obs-border px-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2 text-xs transition-colors ${
                tab === t.key
                  ? 'text-obs-accent border-b-2 border-obs-accent'
                  : 'text-obs-text-dim hover:text-obs-text'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 内容区域 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'video' && (
            <>
              {/* 预设模板 */}
              <div>
                <label className="text-xs text-obs-text-dim block mb-2">预设模板</label>
                <div className="flex gap-2">
                  {PRESET_TEMPLATES.map((p, i) => (
                    <button
                      key={i}
                      onClick={() => applyPreset(i)}
                      className="px-3 py-1 text-xs rounded bg-obs-bg border border-obs-border text-obs-text-dim hover:text-obs-text hover:border-obs-accent transition-colors"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-obs-text-dim">
                  分辨率宽
                  <input
                    type="number"
                    value={video.width}
                    onChange={(e) => setVideoConfig({ width: parseInt(e.target.value) || 1280 })}
                    className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                  />
                </label>
                <label className="text-xs text-obs-text-dim">
                  分辨率高
                  <input
                    type="number"
                    value={video.height}
                    onChange={(e) => setVideoConfig({ height: parseInt(e.target.value) || 720 })}
                    className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                  />
                </label>
                <label className="text-xs text-obs-text-dim">
                  帧率 (fps)
                  <select
                    value={video.frameRate}
                    onChange={(e) => setVideoConfig({ frameRate: parseInt(e.target.value) })}
                    className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                  >
                    <option value={24}>24</option>
                    <option value={30}>30</option>
                    <option value={60}>60</option>
                  </select>
                </label>
                <label className="text-xs text-obs-text-dim">
                  码率 (kbps)
                  <input
                    type="number"
                    value={video.bitrate / 1000}
                    onChange={(e) => setVideoConfig({ bitrate: (parseInt(e.target.value) || 4000) * 1000 })}
                    className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                  />
                </label>
                <label className="text-xs text-obs-text-dim">
                  H.264 Profile
                  <select
                    value={video.profile}
                    onChange={(e) => setVideoConfig({ profile: e.target.value as any })}
                    className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                  >
                    <option value="baseline">Baseline</option>
                    <option value="main">Main</option>
                    <option value="high">High</option>
                  </select>
                </label>
                <label className="text-xs text-obs-text-dim">
                  关键帧间隔 (秒)
                  <input
                    type="number"
                    value={video.keyFrameInterval}
                    onChange={(e) => setVideoConfig({ keyFrameInterval: parseInt(e.target.value) || 2 })}
                    className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                  />
                </label>
              </div>
            </>
          )}

          {tab === 'audio' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-obs-text-dim">
                音频码率 (kbps)
                <select
                  value={audio.bitrate / 1000}
                  onChange={(e) => setAudioConfig({ bitrate: parseInt(e.target.value) * 1000 })}
                  className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                >
                  <option value={64}>64</option>
                  <option value={128}>128</option>
                  <option value={192}>192</option>
                  <option value={320}>320</option>
                </select>
              </label>
              <label className="text-xs text-obs-text-dim">
                采样率 (Hz)
                <select
                  value={audio.sampleRate}
                  onChange={(e) => setAudioConfig({ sampleRate: parseInt(e.target.value) })}
                  className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                >
                  <option value={44100}>44100</option>
                  <option value={48000}>48000</option>
                </select>
              </label>
            </div>
          )}

          {tab === 'stream' && (
            <div className="space-y-3">
              {/* 已有推流目标 */}
              {streamTargets.map((target) => (
                <div key={target.id} className="bg-obs-bg border border-obs-border rounded p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-obs-text font-medium">{target.name}</span>
                    <button
                      onClick={() => removeStreamTarget(target.id)}
                      className="p-1 rounded hover:bg-obs-hover text-obs-danger"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <input
                    className="w-full bg-obs-panel border border-obs-border rounded px-2 py-1 text-xs text-obs-text"
                    placeholder="RTMP 地址"
                    value={target.rtmpUrl}
                    onChange={(e) => updateStreamTarget(target.id, { rtmpUrl: e.target.value })}
                  />
                  <input
                    className="w-full bg-obs-panel border border-obs-border rounded px-2 py-1 text-xs text-obs-text"
                    placeholder="串流密钥"
                    type="password"
                    value={target.streamKey}
                    onChange={(e) => updateStreamTarget(target.id, { streamKey: e.target.value })}
                  />
                  <label className="flex items-center gap-2 text-xs text-obs-text-dim">
                    <input
                      type="checkbox"
                      checked={target.enabled}
                      onChange={(e) => updateStreamTarget(target.id, { enabled: e.target.checked })}
                    />
                    启用
                  </label>
                  <label className="text-xs text-obs-text-dim">
                    延时推流（秒，0=实时）
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={target.delay || 0}
                      onChange={(e) => updateStreamTarget(target.id, { delay: parseInt(e.target.value) || 0 })}
                      className="w-full mt-1 bg-obs-panel border border-obs-border rounded px-2 py-1 text-obs-text"
                    />
                    <span className="text-[10px] text-obs-text-dim/60">通过 HLS 切片缓存实现延时推流</span>
                  </label>
                </div>
              ))}

              {/* 添加新推流目标 */}
              <div className="bg-obs-bg border border-obs-border border-dashed rounded p-3 space-y-2">
                <span className="text-xs text-obs-text-dim">添加推流目标</span>
                <input
                  className="w-full bg-obs-panel border border-obs-border rounded px-2 py-1 text-xs text-obs-text"
                  placeholder="名称"
                  value={newTarget.name}
                  onChange={(e) => setNewTarget({ ...newTarget, name: e.target.value })}
                />
                <input
                  className="w-full bg-obs-panel border border-obs-border rounded px-2 py-1 text-xs text-obs-text"
                  placeholder="RTMP 地址 (rtmp://...)"
                  value={newTarget.rtmpUrl}
                  onChange={(e) => setNewTarget({ ...newTarget, rtmpUrl: e.target.value })}
                />
                <input
                  className="w-full bg-obs-panel border border-obs-border rounded px-2 py-1 text-xs text-obs-text"
                  placeholder="串流密钥"
                  type="password"
                  value={newTarget.streamKey}
                  onChange={(e) => setNewTarget({ ...newTarget, streamKey: e.target.value })}
                />
                <label className="text-xs text-obs-text-dim">
                  延时（秒，0=实时）
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={newTarget.delay}
                    onChange={(e) => setNewTarget({ ...newTarget, delay: parseInt(e.target.value) || 0 })}
                    className="w-full mt-1 bg-obs-panel border border-obs-border rounded px-2 py-1 text-obs-text"
                  />
                </label>
                <button
                  onClick={() => {
                    if (newTarget.name && newTarget.rtmpUrl) {
                      addStreamTarget(newTarget.name, newTarget.rtmpUrl, newTarget.streamKey, newTarget.delay);
                      setNewTarget({ name: '', rtmpUrl: '', streamKey: '', delay: 0 });
                    }
                  }}
                  className="flex items-center gap-1 px-3 py-1 text-xs rounded bg-obs-accent hover:bg-obs-accent-hover text-white transition-colors"
                >
                  <Plus size={12} /> 添加
                </button>
              </div>
            </div>
          )}

          {tab === 'output' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-obs-text-dim">
                输出宽度
                <input
                  type="number"
                  value={outputWidth}
                  onChange={(e) => setOutputSize(parseInt(e.target.value) || 1280, outputHeight)}
                  className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                />
              </label>
              <label className="text-xs text-obs-text-dim">
                输出高度
                <input
                  type="number"
                  value={outputHeight}
                  onChange={(e) => setOutputSize(outputWidth, parseInt(e.target.value) || 720)}
                  className="w-full mt-1 bg-obs-bg border border-obs-border rounded px-2 py-1 text-obs-text"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
