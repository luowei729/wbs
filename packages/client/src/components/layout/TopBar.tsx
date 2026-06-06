import { useState } from 'react';
import { Settings } from 'lucide-react';
import { SettingsDialog } from '../settings/SettingsDialog';

/**
 * 顶部操作栏
 * 包含品牌标识和设置入口
 */
export function TopBar() {
  const [showSettings, setShowSettings] = useState(false);

  return (
    <>
      <header className="h-10 bg-obs-panel border-b border-obs-border flex items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-bold text-obs-accent text-sm">WBS</span>
          <span className="text-xs text-obs-text-dim">直播编码推流</span>
        </div>
        <div className="flex items-center gap-2">
          {/* 设置按钮 */}
          <button
            onClick={() => setShowSettings(true)}
            className="p-1.5 rounded hover:bg-obs-hover transition-colors text-obs-text-dim hover:text-obs-text"
            title="设置"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {/* 设置弹窗 */}
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
    </>
  );
}
