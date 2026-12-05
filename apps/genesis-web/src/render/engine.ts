import { Engine } from '@babylonjs/core/Engines/engine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';

export type RendererKind = 'WebGPU' | 'WebGL2' | 'WebGL1';

/**
 * Create the Babylon.js engine: WebGPU when available and preferred, otherwise WebGL.
 * Both back-ends render the same scene description; shaders ship in GLSL and WGSL so no
 * runtime shader-translation download is needed.
 */
export async function createRenderEngine(canvas: HTMLCanvasElement, preferWebGPU: boolean): Promise<{ engine: AbstractEngine; kind: RendererKind }> {
  if (preferWebGPU && (await WebGPUEngine.IsSupportedAsync)) {
    try {
      const engine = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true });
      await engine.initAsync();
      return { engine, kind: 'WebGPU' };
    } catch (e) {
      console.warn('[genesis] WebGPU init failed, falling back to WebGL', e);
    }
  }
  const engine = new Engine(canvas, true, { stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }, true);
  return { engine, kind: engine.webGLVersion >= 2 ? 'WebGL2' : 'WebGL1' };
}
