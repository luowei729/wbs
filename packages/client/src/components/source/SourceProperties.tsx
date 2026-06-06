/**
 * 源属性面板
 * 当选中源时显示源类型特定的属性编辑界面
 * 
 * 支持的源类型属性：
 * - text: 文本内容、字号、颜色、背景色
 * - image: 图片 URL
 * - media: 媒体 URL、循环播放
 * - color: 颜色值、渐变开关
 * - camera/screen/browser: 无额外属性
 */

import { useState, useEffect } from 'react';
import { SourceConfig } from '@wbs/shared';
import { useSceneStore } from '@/stores/sceneStore';

export function SourceProperties() {
  const scenes = useSceneStore((s) => s.scenes);
  const activeSceneId = useSceneStore((s) => s.activeSceneId);
  const selectedSourceId = useSceneStore((s) => s.selectedSourceId);
  const updateSource = useSceneStore((s) => s.updateSource);

  const activeScene = scenes.find((s) => s.id === activeSceneId);
  const source = activeScene?.sources.find((s) => s.id === selectedSourceId);

  // 本地状态：避免每次按键都触发 store 更新
  const [localProps, setLocalProps] = useState<Record<string, any>>({});

  // 当选中源变化时同步本地状态
  useEffect(() => {
    if (source) {
      setLocalProps({ ...source.properties });
    } else {
      setLocalProps({});
    }
  }, [source?.id, source?.type]);

  /** 更新属性并同步到 store */
  const commitProp = (key: string, value: any) => {
    const updated = { ...localProps, [key]: value };
    setLocalProps(updated);
    if (activeSceneId && selectedSourceId) {
      updateSource(activeSceneId, selectedSourceId, { properties: updated });
    }
  };

  /** 更新 transform 属性 */
  const commitTransform = (key: string, value: number) => {
    if (!activeSceneId || !selectedSourceId || !source) return;
    updateSource(activeSceneId, selectedSourceId, {
      transform: { ...source.transform, [key]: value },
    });
  };

  if (!source) {
    return (
      <div className="h-full flex flex-col bg-obs-panel border border-obs-border m-1 rounded">
        <div className="flex items-center px-3 py-2 border-b border-obs-border">
          <span className="text-xs font-medium text-obs-text">属性</span>
        </div>
        <div className="flex-1 flex items-center justify-center text-xs text-obs-text-dim">
          未选中源
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-obs-panel border border-obs-border m-1 rounded">
      {/* 标题栏 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-obs-border">
        <span className="text-xs font-medium text-obs-text">属性 - {source.name}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* 通用变换属性 */}
        <fieldset className="space-y-2">
          <legend className="text-xs text-obs-text-dim font-medium mb-1">变换</legend>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-obs-text-dim">
              X
              <input
                type="number"
                value={Math.round(source.transform.x)}
                onChange={(e) => commitTransform('x', parseInt(e.target.value) || 0)}
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
            <label className="text-xs text-obs-text-dim">
              Y
              <input
                type="number"
                value={Math.round(source.transform.y)}
                onChange={(e) => commitTransform('y', parseInt(e.target.value) || 0)}
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
            <label className="text-xs text-obs-text-dim">
              宽度
              <input
                type="number"
                value={Math.round(source.transform.width)}
                onChange={(e) => commitTransform('width', Math.max(10, parseInt(e.target.value) || 10))}
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
            <label className="text-xs text-obs-text-dim">
              高度
              <input
                type="number"
                value={Math.round(source.transform.height)}
                onChange={(e) => commitTransform('height', Math.max(10, parseInt(e.target.value) || 10))}
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
            <label className="text-xs text-obs-text-dim">
              旋转 (°)
              <input
                type="number"
                value={Math.round((source.transform.rotation * 180) / Math.PI)}
                onChange={(e) => commitTransform('rotation', ((parseInt(e.target.value) || 0) * Math.PI) / 180)}
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
            <label className="text-xs text-obs-text-dim">
              不透明度 (%)
              <input
                type="number"
                min="0"
                max="100"
                value={Math.round(source.transform.opacity * 100)}
                onChange={(e) => commitTransform('opacity', (parseInt(e.target.value) || 0) / 100)}
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
          </div>
        </fieldset>

        {/* 源类型特定属性 */}
        {source.type === 'text' && (
          <fieldset className="space-y-2">
            <legend className="text-xs text-obs-text-dim font-medium mb-1">文本</legend>
            <label className="text-xs text-obs-text-dim block">
              内容
              <input
                type="text"
                value={localProps.text || ''}
                onChange={(e) => commitProp('text', e.target.value)}
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-obs-text-dim">
                字号
                <input
                  type="number"
                  value={localProps.fontSize || 48}
                  onChange={(e) => commitProp('fontSize', parseInt(e.target.value) || 48)}
                  className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
                />
              </label>
              <label className="text-xs text-obs-text-dim">
                颜色
                <input
                  type="color"
                  value={localProps.color || '#ffffff'}
                  onChange={(e) => commitProp('color', e.target.value)}
                  className="w-full mt-0.5 h-7 bg-obs-bg border border-obs-border rounded cursor-pointer"
                />
              </label>
            </div>
          </fieldset>
        )}

        {source.type === 'image' && (
          <fieldset className="space-y-2">
            <legend className="text-xs text-obs-text-dim font-medium mb-1">图片</legend>
            <label className="text-xs text-obs-text-dim block">
              图片 URL
              <input
                type="text"
                value={localProps.url || ''}
                onChange={(e) => commitProp('url', e.target.value)}
                placeholder="https://..."
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
          </fieldset>
        )}

        {source.type === 'media' && (
          <fieldset className="space-y-2">
            <legend className="text-xs text-obs-text-dim font-medium mb-1">媒体</legend>
            <label className="text-xs text-obs-text-dim block">
              媒体 URL
              <input
                type="text"
                value={localProps.url || ''}
                onChange={(e) => commitProp('url', e.target.value)}
                placeholder="https://...mp4"
                className="w-full mt-0.5 bg-obs-bg border border-obs-border rounded px-2 py-0.5 text-obs-text text-xs"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-obs-text-dim">
              <input
                type="checkbox"
                checked={localProps.loop !== false}
                onChange={(e) => commitProp('loop', e.target.checked)}
              />
              循环播放
            </label>
          </fieldset>
        )}

        {source.type === 'color' && (
          <fieldset className="space-y-2">
            <legend className="text-xs text-obs-text-dim font-medium mb-1">颜色</legend>
            <label className="text-xs text-obs-text-dim block">
              填充颜色
              <input
                type="color"
                value={localProps.color || '#2d2d4e'}
                onChange={(e) => commitProp('color', e.target.value)}
                className="w-full mt-0.5 h-7 bg-obs-bg border border-obs-border rounded cursor-pointer"
              />
            </label>
          </fieldset>
        )}
      </div>
    </div>
  );
}
