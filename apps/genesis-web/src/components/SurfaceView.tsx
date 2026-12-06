import { useEffect, useMemo, useRef, useState } from 'react';
import { formatNumber, quantity, type Quantity } from '@genesis/core';
import { createLandingSite, moleFractions, volatilePhase, VOLATILES, type LandingSite, type SampleSite } from '@genesis/adventure';
import { eventId } from '@genesis/campaign';
import { track, planetFacts } from '../state/campaign.ts';
import { element } from '@genesis/chemistry';
import { createDiscoveryStore, type Discovery } from '@genesis/storage';
import { useGenesis } from '../state/store.ts';
import { createRenderEngine } from '../render/engine.ts';
import { QuantityRow, KindBadge } from './QuantityRow.tsx';
import type { SurfaceRenderer } from '../render/SurfaceRenderer.ts';

const discoveries = createDiscoveryStore();

const SITE_LABELS: Record<string, string> = {
  gravity: 'Surface gravity',
  gravityEarth: 'Gravity (Earth = 1)',
  jump: 'How high the rover can hop',
  weight: 'Rover weight (180 kg)',
  temperature: 'Surface temperature',
  escape: 'Escape velocity',
  star: 'Size of the star in the sky',
  year: 'Year length',
};

export function SurfaceView() {
  const system = useGenesis((s) => s.system);
  const index = useGenesis((s) => s.landing);
  const config = useGenesis((s) => s.config);
  const set = useGenesis((s) => s.set);
  const seed = String(config?.seed ?? 'genesis');
  const site = useMemo(() => (system && index != null ? createLandingSite(system, index, seed) : null), [system, index, seed]);
  const [notes, setNotes] = useState<Discovery[]>([]);
  const [nearest, setNearest] = useState<SampleSite | null>(null);
  const [scanned, setScanned] = useState<SampleSite | null>(null);
  const [panel, setPanel] = useState<'site' | 'notebook'>('site');
  const [ready, setReady] = useState(false);
  const [mast, setMast] = useState(false);
  const renderer = useRef<SurfaceRenderer | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const preferWebGPU = useGenesis((s) => s.quality.preferWebGPU);

  const refresh = () => discoveries.list(seed).then(setNotes);

  // Log the landing itself as a discovery.
  useEffect(() => {
    if (!site || !system) return;
    const water = volatilePhase(VOLATILES.find((v) => v.formula === 'H2O')!, site.planet.tSurface);
    void track({ type: 'landed', id: eventId.landed(system.star.name, site.planet.name), system: system.star.name, planet: site.planet.name, facts: planetFacts(site.planet), water });
    void (async () => {
      const existing = await discoveries.list(seed);
      if (!existing.some((d) => d.id === `landing:${site.id}`)) {
        const q = site.quantities();
        await discoveries.add({
          id: `landing:${site.id}`, kind: 'landing', universeSeed: seed, system: system.star.name, planet: site.planet.name,
          title: `First landing on ${site.planet.name}`, foundAt: new Date().toISOString(),
          readings: ['gravity', 'temperature', 'star'].map((k) => ({ label: SITE_LABELS[k], value: q[k].value, unit: q[k].unit, kind: q[k].kind })),
        });
      }
      await refresh();
    })();
  }, [site]);

  const collect = async (s: SampleSite | null) => {
    if (!s || !site || !system) return;
    const mol = moleFractions(s.composition);
    const top = Object.entries(s.composition).sort((a, b) => b[1] - a[1]).slice(0, 6);
    await discoveries.add({
      id: s.id, kind: 'sample', universeSeed: seed, system: system.star.name, planet: site.planet.name,
      title: `${s.kind === 'ice' ? 'Ice' : s.kind === 'regolith' ? 'Regolith' : 'Rock'} sample`, foundAt: new Date().toISOString(),
      readings: top.map(([k, f]) => ({ label: k === 'H2O' ? 'water ice' : element(k).name, value: f * 100, unit: `mass % (${formatNumber(mol[k] * 100, 3)} mol %)`, kind: 'statistical' })),
    });
    void track({ type: 'sample-collected', id: eventId.sample(s.id), system: system.star.name, planet: site.planet.name, sampleKind: s.kind, contents: Object.entries(s.composition).filter(([, f]) => f > 0).map(([k]) => k) });
    renderer.current?.remove(s.id);
    setScanned(s);
    await refresh();
  };

  useEffect(() => {
    if (!site || !canvas.current) return;
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      const [{ engine }, mod] = await Promise.all([createRenderEngine(canvas.current!, preferWebGPU), import('../render/SurfaceRenderer.ts')]);
      await mod.initPhysics();
      if (disposed) return engine.dispose();
      const existing = await discoveries.list(seed);
      const r = new mod.SurfaceRenderer(engine, site, new Set(existing.map((d) => d.id)));
      renderer.current = r;
      (window as unknown as { genesisSurface?: SurfaceRenderer }).genesisSurface = r;
      r.onNearest = setNearest;
      r.onScan = () => setScanned(r.nearest);
      r.onMode = (m) => setMast(m === 'mast');
      r.onInteract = () => void collect(r.nearest);
      engine.runRenderLoop(() => r.scene.render());
      const onResize = () => engine.resize();
      window.addEventListener('resize', onResize);
      setReady(true);
      cleanup = () => {
        window.removeEventListener('resize', onResize);
        r.dispose();
        engine.dispose();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
      renderer.current = null;
    };
  }, [site]);

  if (!site || !system) return <div className="loading-system">No landing site.</div>;
  const q = site.quantities();
  return (
    <div className="cosmic surface" data-testid="surface">
      <canvas ref={canvas} className="viewport" data-testid="surface-canvas" />
      {!ready && <div className="loading-system">Descending to {site.planet.name}…</div>}
      <header className="topbar">
        <button className="ghost" data-testid="leave-surface" onClick={() => set({ screen: 'system', landing: null })}>
          ← Back to orbit
        </button>
        <div className="uname">
          {site.planet.name} <span className="seed">surface</span>
        </div>
        <div className="spacer" />
        <button className="ghost" onClick={() => set({ screen: 'lab', labReturn: 'surface' })}>
          Chemistry lab
        </button>
      </header>
      {mast && <div className="crosshair" />}
      <div className="hud-hint">
        {nearest ? (
          <span data-testid="sample-prompt">
            {nearest.kind} sample in reach. <kbd>E</kbd> collect · <kbd>Q</kbd> scan
          </span>
        ) : (
          <span>
            <kbd>W</kbd>
            <kbd>S</kbd> drive · <kbd>A</kbd>
            <kbd>D</kbd> steer · <kbd>Shift</kbd> boost · <kbd>Space</kbd> hop · drag to orbit · <kbd>V</kbd> {mast ? 'chase' : 'mast'} camera
          </span>
        )}
      </div>
      <aside className="side open surface-panel">
        <div className="tabs">
          <button className={`tab ${panel === 'site' ? 'active' : ''}`} onClick={() => setPanel('site')}>
            Scanner
          </button>
          <button className={`tab ${panel === 'notebook' ? 'active' : ''}`} data-testid="notebook-tab" onClick={() => setPanel('notebook')}>
            Notebook ({notes.length})
          </button>
        </div>
        <div className="side-body">
          {panel === 'site' ? (
            <SitePanel site={site} q={q} scanned={scanned} nearest={nearest} onCollect={() => void collect(nearest)} onScan={() => setScanned(nearest)} />
          ) : (
            <Notebook notes={notes} />
          )}
        </div>
      </aside>
    </div>
  );
}

function SitePanel({ site, q, scanned, nearest, onCollect, onScan }: { site: LandingSite; q: Record<string, Quantity>; scanned: SampleSite | null; nearest: SampleSite | null; onCollect(): void; onScan(): void }) {
  return (
    <div data-testid="scanner">
      <h3>Site readings</h3>
      {Object.entries(SITE_LABELS).map(([k, label]) => (
        <QuantityRow key={k} label={label} q={q[k]} />
      ))}
      <h3>What is solid, liquid or gas here</h3>
      <div className="volatiles">
        {site.volatiles().map((v) => (
          <span key={v.formula} className={`vol vol-${v.phase}`} title={`${v.name}: ${v.phase} at ${formatNumber(site.planet.tSurface, 4)} K and 1 atm`}>
            {v.formula} <em>{v.phase}</em>
          </span>
        ))}
      </div>
      <p className="muted small">
        <KindBadge kind="approximation" /> Phase limits at 1 atm (CRC Handbook); surface pressure is not modelled yet.
      </p>
      <div className="row">
        <button disabled={!nearest} onClick={onScan} data-testid="scan">
          Scan sample
        </button>
        <button className="primary" disabled={!nearest} onClick={onCollect} data-testid="collect">
          Collect sample
        </button>
      </div>
      {scanned && <SampleReadout s={scanned} />}
      <p className="muted small">
        <KindBadge kind="fictional" /> Terrain shape and colours are procedural. Gravity, temperature, hop height and the star's size come from the planet model. The rover is an original design.
      </p>
    </div>
  );
}

function SampleReadout({ s }: { s: SampleSite }) {
  const mol = moleFractions(s.composition);
  const rows = Object.entries(s.composition).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return (
    <div data-testid="sample-readout">
      <h3>{s.kind} sample composition</h3>
      {rows.map(([k, f]) => (
        <QuantityRow
          key={k}
          label={k === 'H2O' ? 'Water ice (H₂O)' : `${element(k).name} (${k})`}
          q={quantity(f * 100, `mass % · ${formatNumber(mol[k] * 100, 3)} mol %`, 'statistical', 'adventure.sample-composition', { note: "Earth's crustal abundances (CRC) with log-normal scatter; not yet a geochemical model." })}
          digits={3}
        />
      ))}
    </div>
  );
}

function Notebook({ notes }: { notes: Discovery[] }) {
  if (!notes.length) return <p className="muted">Nothing recorded yet. Collect samples to fill your notebook.</p>;
  return (
    <div className="notebook" data-testid="notebook">
      {[...notes].reverse().map((n) => (
        <div key={n.id} className="note">
          <div className="note-head">
            <strong>{n.title}</strong>
            <span className="muted small">
              {n.planet} · {new Date(n.foundAt).toLocaleString()}
            </span>
          </div>
          {n.readings.map((r, i) => (
            <div key={i} className="note-row">
              <span>{r.label}</span>
              <span className="mono">
                {typeof r.value === 'number' ? formatNumber(r.value, 3) : r.value} {r.unit}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
