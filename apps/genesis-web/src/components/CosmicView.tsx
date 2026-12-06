import { useEffect } from 'react';
import { tip } from '../state/tips.ts';
import { formatNumber } from '@genesis/core';
import { useGenesis } from '../state/store.ts';
import { simulation } from '../sim/client.ts';
import { Viewport } from './Viewport.tsx';
import { ProgressBar } from './CreateUniverse.tsx';
import { Timeline } from './Timeline.tsx';
import { SidePanel } from './SidePanel.tsx';

export function CosmicView() {
  const config = useGenesis((s) => s.config);
  const view = useGenesis((s) => s.view);
  const fps = useGenesis((s) => s.fps);
  const renderer = useGenesis((s) => s.renderer);
  const set = useGenesis((s) => s.set);
  const progress = useGenesis((s) => s.progress);

  const selectedGalaxy = useGenesis((s) => s.selectedGalaxy);
  useEffect(() => {
    if (view && view.galaxies.length > 0) {
      tip('welcome');
      tip('galaxies');
      tip('save');
    }
  }, [view && view.galaxies.length > 0]);
  useEffect(() => {
    if (selectedGalaxy) tip('star');
  }, [selectedGalaxy]);
  useEffect(() => {
    void simulation.refreshSaves();
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'INPUT') {
        e.preventDefault();
        const s = useGenesis.getState();
        if (s.playing) simulation.pause();
        else simulation.play();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const st = view?.observables.structure;
  return (
    <div className="cosmic">
      <Viewport />
      {progress && (
        <div className="progress-overlay" data-testid="progress-overlay">
          <p>{progress.label}: re-running gravity for the changed expansion… {Math.round(progress.fraction * 100)}%</p>
          <ProgressBar fraction={progress.fraction} />
        </div>
      )}
      <header className="topbar">
        <div className="brand small">
          <span className="brand-mark" />
          GENESIS
        </div>
        <div className="uname">
          {config?.name} <span className="seed">seed {config?.seed}</span>
        </div>
        <div className="spacer" />
        <span className="perf">
          {renderer} · {fps.toFixed(0)} fps
        </span>
        <button className="ghost" data-testid="open-bigbang" onClick={() => set({ screen: 'bigbang', playing: false })}>
          Big Bang
        </button>
        <button className="ghost" data-testid="open-lab" onClick={() => set({ screen: 'lab', labReturn: 'cosmic', playing: false })}>
          Chemistry lab
        </button>
        <button className="ghost" onClick={() => set({ screen: 'create', playing: false })}>
          New universe
        </button>
      </header>
      {st && (
        <div className="web-legend" title="Zel'dovich deformation-tensor classification (approximation)">
          <span className="sw void" /> voids {formatNumber(st.voidFraction.value * 100, 3)}%
          <span className="sw sheet" /> sheets {formatNumber(st.sheetFraction.value * 100, 3)}%
          <span className="sw fil" /> filaments {formatNumber(st.filamentFraction.value * 100, 3)}%
          <span className="sw knot" /> knots {formatNumber(st.knotFraction.value * 100, 3)}%
          <div className="legend-note">
            Comoving box {config?.structure.boxSize} h⁻¹ Mpc · physical size at this time {formatNumber((config?.structure.boxSize ?? 0) * view.scaleFactor, 3)} h⁻¹ Mpc (× a)
          </div>
        </div>
      )}
      <SidePanel />
      <Timeline />
    </div>
  );
}
