/**
 * WebGL 2.0 渲染引擎
 * 轻量级自定义渲染器，用于合成多个视频/图片源
 * 
 * 渲染管线：
 * 1. 各源数据上传为 WebGL 纹理
 * 2. 按 z-order 排序，依次渲染每个源到画布
 * 3. 每个源可附加滤镜链（多 Pass 渲染）
 * 4. 转场时渲染到 FBO，两个 FBO 做混合
 */
export { WebGLRenderer } from './WebGLRenderer';
export { TextureManager } from './TextureManager';
export { ShaderManager } from './ShaderManager';
export { QuadRenderer } from './QuadRenderer';
export { Compositor } from './Compositor';
export { FramebufferManager } from './FramebufferManager';
export { FilterPipeline } from './filters/FilterPipeline';
export { TransitionManager } from './transitions/TransitionManager';
