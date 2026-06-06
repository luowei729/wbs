import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { PreviewCanvas } from '../preview/PreviewCanvas';
import { ScenePanel } from '../scene/ScenePanel';
import { SourcePanel } from '../source/SourcePanel';
import { SourceProperties } from '../source/SourceProperties';
import { MixerPanel } from '../mixer/MixerPanel';
import { ControlBar } from './ControlBar';
import { TopBar } from './TopBar';

/**
 * 应用主布局
 * 使用 react-resizable-panels 实现可调整面板布局
 * 布局结构：顶栏 + [预览区 | 右侧面板(场景+源+属性)] + 混音器 + 控制栏
 */
export function AppLayout() {
  return (
    <div className="flex flex-col h-screen w-screen bg-obs-bg">
      {/* 顶部操作栏 */}
      <TopBar />

      {/* 主体区域：可调整面板 */}
      <PanelGroup direction="horizontal" className="flex-1">
        {/* 左侧：预览 + 底部面板 */}
        <Panel defaultSize={65} minSize={35}>
          <PanelGroup direction="vertical">
            {/* 预览窗口 */}
            <Panel defaultSize={70} minSize={30}>
              <div className="h-full flex items-center justify-center bg-obs-panel border border-obs-border m-1 rounded">
                <PreviewCanvas />
              </div>
            </Panel>

            <PanelResizeHandle className="h-1 bg-obs-border hover:bg-obs-accent transition-colors" />

            {/* 底部：混音器 */}
            <Panel defaultSize={30} minSize={15} maxSize={50}>
              <MixerPanel />
            </Panel>
          </PanelGroup>
        </Panel>

        <PanelResizeHandle className="w-1 bg-obs-border hover:bg-obs-accent transition-colors" />

        {/* 右侧：场景 + 源 + 属性 */}
        <Panel defaultSize={35} minSize={20} maxSize={55}>
          <PanelGroup direction="vertical">
            {/* 场景列表 */}
            <Panel defaultSize={25} minSize={15}>
              <ScenePanel />
            </Panel>

            <PanelResizeHandle className="h-1 bg-obs-border hover:bg-obs-accent transition-colors" />

            {/* 源列表 */}
            <Panel defaultSize={30} minSize={15}>
              <SourcePanel />
            </Panel>

            <PanelResizeHandle className="h-1 bg-obs-border hover:bg-obs-accent transition-colors" />

            {/* 源属性面板 */}
            <Panel defaultSize={45} minSize={20}>
              <SourceProperties />
            </Panel>
          </PanelGroup>
        </Panel>
      </PanelGroup>

      {/* 底部控制栏 */}
      <ControlBar />
    </div>
  );
}
