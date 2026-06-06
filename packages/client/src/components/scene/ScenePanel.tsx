import { useState } from 'react';
import { Plus, Trash2, Edit2, GripVertical, Check } from 'lucide-react';
import { useSceneStore } from '@/stores/sceneStore';

/**
 * 场景面板组件
 * 显示场景列表，支持创建、切换、删除、重命名场景
 */
export function ScenePanel() {
  const scenes = useSceneStore((s) => s.scenes);
  const activeSceneId = useSceneStore((s) => s.activeSceneId);
  const addScene = useSceneStore((s) => s.addScene);
  const removeScene = useSceneStore((s) => s.removeScene);
  const setActiveScene = useSceneStore((s) => s.setActiveScene);
  const renameScene = useSceneStore((s) => s.renameScene);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const handleAdd = () => {
    const name = `场景 ${scenes.length + 1}`;
    const id = addScene(name);
    setActiveScene(id);
  };

  const handleRename = (id: string) => {
    if (editName.trim()) {
      renameScene(id, editName.trim());
    }
    setEditingId(null);
  };

  return (
    <div className="h-full flex flex-col bg-obs-panel border border-obs-border m-1 rounded">
      {/* 标题栏 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-obs-border">
        <span className="text-xs font-medium text-obs-text">场景</span>
        <button
          onClick={handleAdd}
          className="p-1 rounded hover:bg-obs-hover text-obs-accent hover:text-obs-accent-hover transition-colors"
          title="添加场景"
        >
          <Plus size={14} />
        </button>
      </div>

      {/* 场景列表 */}
      <div className="flex-1 overflow-y-auto p-1">
        {scenes.map((scene) => (
          <div
            key={scene.id}
            className={`flex items-center gap-1 px-2 py-1.5 rounded cursor-pointer text-xs transition-colors group ${
              scene.id === activeSceneId
                ? 'bg-obs-active text-obs-text'
                : 'text-obs-text-dim hover:bg-obs-hover hover:text-obs-text'
            }`}
            onClick={() => setActiveScene(scene.id)}
          >
            <GripVertical size={12} className="opacity-30" />

            {editingId === scene.id ? (
              // 编辑模式
              <div className="flex items-center gap-1 flex-1">
                <input
                  className="flex-1 bg-obs-bg border border-obs-border rounded px-1 py-0.5 text-xs text-obs-text outline-none"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleRename(scene.id)}
                  autoFocus
                />
                <button onClick={() => handleRename(scene.id)} className="text-obs-success">
                  <Check size={12} />
                </button>
              </div>
            ) : (
              // 显示模式
              <>
                <span className="flex-1 truncate">{scene.name}</span>
                <div className="hidden group-hover:flex items-center gap-0.5">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingId(scene.id);
                      setEditName(scene.name);
                    }}
                    className="p-0.5 rounded hover:bg-obs-hover"
                  >
                    <Edit2 size={11} />
                  </button>
                  {scenes.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeScene(scene.id);
                      }}
                      className="p-0.5 rounded hover:bg-obs-hover text-obs-danger"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
