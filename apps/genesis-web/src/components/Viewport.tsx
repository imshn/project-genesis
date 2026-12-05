import { useEffect, useRef } from 'react';
import { useGenesis } from '../state/store.ts';
import { createRenderEngine } from '../render/engine.ts';
import { CosmicWebRenderer } from '../render/CosmicWebRenderer.ts';
import { simulation } from '../sim/client.ts';

const EMPTY: never[] = [];

/** Hosts the Babylon.js canvas. Re-created only when a new universe field arrives. */
export function Viewport() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const field = useGenesis((s) => s.field);
  const preferWebGPU = useGenesis((s) => s.quality.preferWebGPU);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !field) return;
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      const { engine, kind } = await createRenderEngine(canvas, preferWebGPU);
      if (disposed) {
        engine.dispose();
        return;
      }
      const renderer = new CosmicWebRenderer(engine, kind, field, () => {
        const s = useGenesis.getState();
        return { growth: s.view?.growthFactor ?? 0, scaleFactor: s.view?.scaleFactor ?? 0, nbody: s.nbody, galaxies: s.view?.galaxies ?? EMPTY, selectedGalaxy: s.selectedGalaxy, showGalaxies: s.quality.showGalaxies, pointSize: s.quality.pointSize, brightness: s.quality.brightness, showBox: s.quality.showBox };
      });
      renderer.onPickGalaxy = (id) => id && simulation.inspectGalaxy(id);
      (window as unknown as { genesisRenderer?: CosmicWebRenderer }).genesisRenderer = renderer;
      useGenesis.getState().set({ renderer: kind });
      let slowFrames = 0;
      let frame = 0;
      engine.runRenderLoop(() => {
        renderer.render();
        if (++frame % 30 === 0) {
          const fps = engine.getFps();
          const s = useGenesis.getState();
          s.set({ fps });
          // Adaptive resolution: drop to lower internal resolution if we stay under 30 fps.
          slowFrames = fps < 30 ? slowFrames + 1 : 0;
          const level = engine.getHardwareScalingLevel();
          if (slowFrames > 4 && level < 2) {
            engine.setHardwareScalingLevel(Math.min(2, level + 0.25));
            s.set({ quality: { ...s.quality, hardwareScaling: engine.getHardwareScalingLevel() } });
            slowFrames = 0;
          } else if (level !== s.quality.hardwareScaling) engine.setHardwareScalingLevel(s.quality.hardwareScaling);
        }
      });
      const onResize = () => engine.resize();
      window.addEventListener('resize', onResize);
      cleanup = () => {
        window.removeEventListener('resize', onResize);
        engine.stopRenderLoop();
        renderer.dispose();
        engine.dispose();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, [field, preferWebGPU]);

  return <canvas ref={canvasRef} className="viewport" data-testid="viewport" />;
}
