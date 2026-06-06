/**
 * 图层管理器
 * 提供源图层排序的操作接口
 * 源数组中：index 越大 = z-order 越高 = 显示在越上层
 * 
 * 通过 sceneStore.reorderSources 实现实际的状态变更
 */

/** 在 scenes 中查找指定场景的源列表 */
function getSources(scenes: any[], sceneId: string) {
  const scene = scenes.find((s: any) => s.id === sceneId);
  return scene?.sources ?? [];
}

/**
 * 上移一层：将源在数组中向后移动一个位置
 * @returns true 如果成功移动
 */
export function moveUp(
  sceneId: string,
  sourceId: string,
  scenes: any[],
  reorderSources: (sceneId: string, from: number, to: number) => void,
): boolean {
  const sources = getSources(scenes, sceneId);
  const index = sources.findIndex((s: any) => s.id === sourceId);
  if (index < 0 || index >= sources.length - 1) return false;
  reorderSources(sceneId, index, index + 1);
  return true;
}

/**
 * 下移一层：将源在数组中向前移动一个位置
 */
export function moveDown(
  sceneId: string,
  sourceId: string,
  scenes: any[],
  reorderSources: (sceneId: string, from: number, to: number) => void,
): boolean {
  const sources = getSources(scenes, sceneId);
  const index = sources.findIndex((s: any) => s.id === sourceId);
  if (index <= 0) return false;
  reorderSources(sceneId, index, index - 1);
  return true;
}

/**
 * 移到顶层：将源移动到数组末尾（最高层）
 */
export function moveToTop(
  sceneId: string,
  sourceId: string,
  scenes: any[],
  reorderSources: (sceneId: string, from: number, to: number) => void,
): boolean {
  const sources = getSources(scenes, sceneId);
  const index = sources.findIndex((s: any) => s.id === sourceId);
  if (index < 0 || index === sources.length - 1) return false;
  reorderSources(sceneId, index, sources.length - 1);
  return true;
}

/**
 * 移到底层：将源移动到数组开头（最低层）
 */
export function moveToBottom(
  sceneId: string,
  sourceId: string,
  scenes: any[],
  reorderSources: (sceneId: string, from: number, to: number) => void,
): boolean {
  const sources = getSources(scenes, sceneId);
  const index = sources.findIndex((s: any) => s.id === sourceId);
  if (index <= 0) return false;
  reorderSources(sceneId, index, 0);
  return true;
}
