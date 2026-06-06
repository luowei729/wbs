import { useState, useRef, useEffect } from 'react';
import { Plus, Trash2, Eye, EyeOff, Lock, Unlock, GripVertical, Camera, Monitor, Image, Type, Film, Globe, Palette, ArrowUp, ArrowDown, X } from 'lucide-react';
import { SourceType } from '@wbs/shared';
import { useSceneStore } from '@/stores/sceneStore';
import { moveUp, moveDown } from '@/components/preview/LayerManager';

/** 源类型配置 */
const SOURCE_TYPES: { type: SourceType; label: string; icon: any }[] = [
  { type: 'camera', label: '摄像头', icon: Camera },
  { type: 'screen', label: '屏幕捕获', icon: Monitor },
  { type: 'image', label: '图片', icon: Image },
  { type: 'text', label: '文本', icon: Type },
  { type: 'media', label: '媒体文件', icon: Film },
  { type: 'browser', label: '浏览器源', icon: Globe },
  { type: 'color', label: '纯色/渐变', icon: Palette },
];

/**
 * 源面板组件
 * 显示当前场景的源列表，支持添加、删除、排序、锁定、隐藏
 */
export function SourcePanel() {
  const scenes = useSceneStore((s) => s.scenes);
  const activeSceneId = useSceneStore((s) => s.activeSceneId);
  const addSource = useSceneStore((s) => s.addSource);
  const removeSource = useSceneStore((s) => s.removeSource);
  const updateSource = useSceneStore((s) => s.updateSource);
  const reorderSources = useSceneStore((s) => s.reorderSources);
  const selectSource = useSceneStore((s) => s.selectSource);

  const activeScene = scenes.find((s) => s.id === activeSceneId);
  const sources = activeScene?.sources || [];
  const selectedSourceId = useSceneStore((s) => s.selectedSourceId);
  const [showAddMenu, setShowAddMenu] = useState(false);
  // URL 输入模态对话框状态
  const [urlDialog, setUrlDialog] = useState<{ type: SourceType; label: string; defaultValue: string } | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const urlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (urlDialog) {
      setUrlInput(urlDialog.defaultValue);
      // 延迟聚焦，等 DOM 渲染
      setTimeout(() => urlInputRef.current?.focus(), 50);
    }
  }, [urlDialog]);

  /** 处理 URL 确认 */
  const handleUrlConfirm = () => {
    if (!urlDialog || !activeSceneId || !urlInput.trim()) {
      setUrlDialog(null);
      setShowAddMenu(false);
      return;
    }
    const label = SOURCE_TYPES.find((t) => t.type === urlDialog.type)?.label || urlDialog.type;
    const name = `${label} ${sources.filter((s) => s.type === urlDialog.type).length + 1}`;
    const properties: Record<string, any> = urlDialog.type === 'media'
      ? { url: urlInput.trim(), loop: true }
      : { url: urlInput.trim() };
    const newId = addSource(activeSceneId, urlDialog.type, name, properties);
    selectSource(newId);
    setUrlDialog(null);
    setShowAddMenu(false);
  };

  /**
   * 添加源
   * 不同源类型需要不同的输入：
   * - 摄像头/屏幕：直接添加，浏览器会弹出权限请求
   * - 图片/媒体：弹出 URL 输入对话框
   * - 文本/纯色/浏览器：使用默认值直接添加
   */
  const handleAddSource = (type: SourceType) => {
    if (!activeSceneId) return;

    const label = SOURCE_TYPES.find((t) => t.type === type)?.label || type;
    const name = `${label} ${sources.filter((s) => s.type === type).length + 1}`;

    switch (type) {
      case 'camera':
      case 'screen': {
        // 直接添加，渲染循环中会触发 getUserMedia/getDisplayMedia 权限请求
        const newId = addSource(activeSceneId, type, name, {});
        selectSource(newId);
        setShowAddMenu(false);
        break;
      }

      case 'image':
        // 弹出 URL 输入对话框
        setUrlDialog({ type: 'image', label: '图片', defaultValue: 'https://picsum.photos/640/480' });
        break;

      case 'media':
        setUrlDialog({ type: 'media', label: '媒体文件', defaultValue: '' });
        break;

      case 'text': {
        const properties = { text: '文本', fontSize: 48, color: '#ffffff' };
        const newId = addSource(activeSceneId, type, name, properties);
        selectSource(newId);
        setShowAddMenu(false);
        break;
      }

      case 'browser': {
        const properties = { url: 'about:blank' };
        const newId = addSource(activeSceneId, type, name, properties);
        selectSource(newId);
        setShowAddMenu(false);
        break;
      }

      case 'color': {
        const properties = { color: '#2d2d4e' };
        const newId = addSource(activeSceneId, type, name, properties);
        selectSource(newId);
        setShowAddMenu(false);
        break;
      }
    }
  };

  return (
    <div className="h-full flex flex-col bg-obs-panel border border-obs-border m-1 rounded">
      {/* 标题栏 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-obs-border">
        <span className="text-xs font-medium text-obs-text">源</span>
        <div className="relative">
          <button
            onClick={() => setShowAddMenu(!showAddMenu)}
            className="p-1 rounded hover:bg-obs-hover text-obs-accent hover:text-obs-accent-hover transition-colors"
            title="添加源"
          >
            <Plus size={14} />
          </button>

          {/* 添加源下拉菜单 */}
          {showAddMenu && (
            <div className="absolute right-0 top-8 bg-obs-panel border border-obs-border rounded shadow-lg z-50 w-40 py-1">
              {SOURCE_TYPES.map(({ type, label, icon: Icon }) => (
                <button
                  key={type}
                  onClick={() => handleAddSource(type)}
                  className="flex items-center gap-2 w-full px-3 py-1.5 text-xs text-obs-text-dim hover:bg-obs-hover hover:text-obs-text transition-colors"
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 源列表 */}
      <div className="flex-1 overflow-y-auto p-1">
        {sources.length === 0 ? (
          <p className="text-center text-xs text-obs-text-dim mt-4">暂无源，点击 + 添加</p>
        ) : (
          sources.map((source, index) => {
            const typeInfo = SOURCE_TYPES.find((t) => t.type === source.type);
            const Icon = typeInfo?.icon || Camera;

            return (
              <div
                key={source.id}
                className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs transition-colors group cursor-pointer ${
                  source.id === selectedSourceId
                    ? 'bg-obs-active text-obs-text'
                    : 'text-obs-text-dim hover:bg-obs-hover hover:text-obs-text'
                }`}
                onClick={() => selectSource(source.id)}
              >
                <GripVertical size={12} className="opacity-30 cursor-grab" />
                <Icon size={13} />
                <span className="flex-1 truncate">{source.name}</span>

                <div className="hidden group-hover:flex items-center gap-0.5">
                  {/* 上移图层 */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (activeSceneId) moveUp(activeSceneId, source.id, scenes, reorderSources);
                    }}
                    className="p-0.5 rounded hover:bg-obs-hover"
                    title="上移一层"
                  >
                    <ArrowUp size={11} />
                  </button>
                  {/* 下移图层 */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (activeSceneId) moveDown(activeSceneId, source.id, scenes, reorderSources);
                    }}
                    className="p-0.5 rounded hover:bg-obs-hover"
                    title="下移一层"
                  >
                    <ArrowDown size={11} />
                  </button>
                  {/* 可见性切换 */}
                  <button
                    onClick={() => updateSource(activeSceneId!, source.id, { visible: !source.visible })}
                    className={`p-0.5 rounded hover:bg-obs-hover ${source.visible ? 'text-obs-text' : 'text-obs-text-dim'}`}
                  >
                    {source.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                  </button>
                  {/* 锁定切换 */}
                  <button
                    onClick={() => updateSource(activeSceneId!, source.id, { locked: !source.locked })}
                    className={`p-0.5 rounded hover:bg-obs-hover ${source.locked ? 'text-obs-warning' : ''}`}
                  >
                    {source.locked ? <Lock size={11} /> : <Unlock size={11} />}
                  </button>
                  {/* 删除 */}
                  <button
                    onClick={() => removeSource(activeSceneId!, source.id)}
                    className="p-0.5 rounded hover:bg-obs-hover text-obs-danger"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 点击空白区域关闭菜单 */}
      {showAddMenu && (
        <div className="fixed inset-0 z-40" onClick={() => setShowAddMenu(false)} />
      )}

      {/* URL 输入模态对话框 */}
      {urlDialog && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50" onClick={() => { setUrlDialog(null); setShowAddMenu(false); }}>
          <div className="bg-obs-panel border border-obs-border rounded-lg shadow-xl p-4 w-80" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-obs-text">添加{urlDialog.label}</span>
              <button onClick={() => { setUrlDialog(null); setShowAddMenu(false); }} className="p-0.5 rounded hover:bg-obs-hover text-obs-text-dim">
                <X size={14} />
              </button>
            </div>
            <input
              ref={urlInputRef}
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleUrlConfirm(); if (e.key === 'Escape') { setUrlDialog(null); setShowAddMenu(false); } }}
              placeholder={urlDialog.type === 'media' ? '输入媒体文件 URL (mp4/webm)' : '输入图片 URL'}
              className="w-full px-3 py-2 text-sm bg-obs-bg border border-obs-border rounded text-obs-text placeholder:text-obs-text-dim/50 focus:outline-none focus:border-obs-accent"
            />
            <div className="flex justify-end gap-2 mt-3">
              <button onClick={() => { setUrlDialog(null); setShowAddMenu(false); }} className="px-3 py-1.5 text-xs rounded text-obs-text-dim hover:bg-obs-hover transition-colors">取消</button>
              <button onClick={handleUrlConfirm} className="px-3 py-1.5 text-xs rounded bg-obs-accent text-white hover:bg-obs-accent-hover transition-colors">确认</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
