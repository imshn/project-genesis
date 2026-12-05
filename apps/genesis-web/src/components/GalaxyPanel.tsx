import { useEffect, useRef } from 'react';
import { quantity } from '@genesis/core';
import { STAGE_LABELS, type StellarStage, type StellarState } from '@genesis/astrophysics';
import { useGenesis } from '../state/store.ts';
import { simulation } from '../sim/client.ts';
import { QuantityRow } from './QuantityRow.tsx';

const Z_SUN = 0.0134;

export const STAGE_COLORS: Record<StellarStage, string> = {
  'brown-dwarf': '#8a5a44',
  'main-sequence': '#f4e7b0',
  'red-giant': '#ff8a4c',
  'horizontal-branch': '#ffc457',
  'asymptotic-giant': '#ff5f7a',
  'red-supergiant': '#ff3b3b',
  'white-dwarf': '#9fd6ff',
  'neutron-star': '#b48cff',
  'black-hole': '#666',
};

/** Hertzsprung–Russell diagram: log T_eff (reversed) against log L. Remnants without a photosphere are omitted. */
function HrDiagram({ stars }: { stars: readonly StellarState[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const W = 300, H = 240;
    cv.width = W * dpr;
    cv.height = H * dpr;
    const g = cv.getContext('2d')!;
    g.scale(dpr, dpr);
    g.fillStyle = '#05070d';
    g.fillRect(0, 0, W, H);
    const pad = { l: 34, r: 8, t: 8, b: 26 };
    const tMin = Math.log10(2000), tMax = Math.log10(50000);
    const lMin = -5, lMax = 6.5;
    const x = (t: number) => pad.l + ((tMax - Math.log10(t)) / (tMax - tMin)) * (W - pad.l - pad.r);
    const y = (l: number) => pad.t + ((lMax - Math.log10(l)) / (lMax - lMin)) * (H - pad.t - pad.b);
    g.strokeStyle = '#1f2638';
    g.fillStyle = '#7d879c';
    g.font = '10px system-ui';
    g.lineWidth = 1;
    for (let l = -4; l <= 6; l += 2) {
      g.beginPath(); g.moveTo(pad.l, y(10 ** l)); g.lineTo(W - pad.r, y(10 ** l)); g.stroke();
      g.fillText(`${l}`, 6, y(10 ** l) + 3);
    }
    for (const t of [3000, 5000, 10000, 30000]) {
      g.beginPath(); g.moveTo(x(t), pad.t); g.lineTo(x(t), H - pad.b); g.stroke();
      g.fillText(`${t / 1000}k`, x(t) - 8, H - pad.b + 12);
    }
    g.fillText('T_eff (K) →cooler', W / 2 - 30, H - 3);
    g.save(); g.translate(10, H / 2 + 20); g.rotate(-Math.PI / 2); g.fillText('log L/L☉', 0, 0); g.restore();
    for (const s of stars) {
      if (s.teff <= 0 || s.luminosity <= 0) continue;
      const px = x(s.teff), py = y(s.luminosity);
      if (px < pad.l || px > W - pad.r || py < pad.t || py > H - pad.b) continue;
      g.fillStyle = STAGE_COLORS[s.stage];
      g.globalAlpha = 0.7;
      g.fillRect(px - 1, py - 1, 2, 2);
    }
    g.globalAlpha = 1;
  }, [stars]);
  return <canvas ref={ref} className="hr" style={{ width: 300, height: 240 }} data-testid="hr-diagram" />;
}

export function GalaxyPanel() {
  const id = useGenesis((s) => s.selectedGalaxy);
  const raw = useGenesis((s) => s.galaxyDetail);
  const detail = raw && raw.summary.id === id ? raw : null;
  const time = useGenesis((s) => s.view?.timeSeconds ?? 0);
  const live = useGenesis((s) => s.view?.galaxies.find((g) => g.id === id));
  if (!id) return <p className="muted">Click a galaxy marker (gold dot) in the view to inspect it. Galaxies appear once halos collapse, a few hundred Myr after the Big Bang.</p>;
  if (!live) return <p className="muted">This galaxy no longer exists at the current time (it merged or has not formed yet).</p>;
  const counts = new Map<StellarStage, number>();
  for (const s of detail?.stars ?? []) counts.set(s.stage, (counts.get(s.stage) ?? 0) + 1);
  return (
    <div data-testid="galaxy-panel">
      <h3>Galaxy {id.split(':').pop()}</h3>
      <QuantityRow label="Halo mass" q={quantity(live.haloMass, 'M☉', 'approximation', 'astrophysics.halo-finder', { note: 'Collapsed grid cells × mean matter mass per cell.' })} />
      <QuantityRow label="Stellar mass" q={quantity(live.stellarMass, 'M☉', 'statistical', 'astrophysics.moster2013', { note: 'Moster et al. (2013) stellar-to-halo mass relation.' })} />
      <QuantityRow label="Metallicity" q={quantity(live.metallicity / Z_SUN, 'Z☉', 'statistical', 'astrophysics.mass-metallicity')} />
      {detail && <QuantityRow label="Stellar population age" q={quantity(detail.ageGyr * 1000, 'Myr', 'approximation', 'astrophysics.population', { note: 'Time since the halo first collapsed; single-burst population.' })} />}
      <h3>Hertzsprung–Russell diagram</h3>
      {detail ? (
        <>
          <HrDiagram stars={detail.stars} />
          <p className="muted small">A statistical sample of {detail.stars.length.toLocaleString()} stars drawn from the Kroupa IMF, evolved with the Eker et al. (2018) main-sequence relations and approximate post-main-sequence stages. Not individual stars of this galaxy.</p>
          <button className="small-btn" onClick={() => simulation.inspectGalaxy(id)}>Resample at current time ({(time / 3.15576e16).toFixed(2)} Gyr)</button>
          <h3>Star systems</h3>
          <p className="muted small">Main-sequence stars from the sample. Visiting one forms its planets from a protoplanetary disk.</p>
          <ul className="star-list" data-testid="star-list">
            {detail.stars
              .map((st, i) => ({ st, i }))
              .filter(({ st }) => st.stage === 'main-sequence' && st.initialMass >= 0.2 && st.initialMass <= 1.6)
              .slice(0, 8)
              .map(({ st, i }) => (
                <li key={i}>
                  <span>
                    {st.initialMass.toFixed(2)} M☉ · {Math.round(st.teff)} K · {st.ageGyr.toFixed(2)} Gyr
                  </span>
                  <button className="small-btn" onClick={() => simulation.inspectSystem(id, i)} data-testid={`visit-${i}`}>
                    Visit
                  </button>
                </li>
              ))}
          </ul>
          <ul className="stage-list">
            {[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([stage, n]) => (
              <li key={stage}><span className="dot" style={{ background: STAGE_COLORS[stage] }} />{STAGE_LABELS[stage]} <span className="muted">{n}</span></li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">Sampling stars…</p>
      )}
    </div>
  );
}
