import { useEffect, useMemo, useRef, useState } from 'react';
import { tip } from '../state/tips.ts';
import { LoadingScreen } from './LoadingScreen.tsx';
import { withLife } from '../state/worlds.ts';
import { formatNumber, quantity, type Quantity } from '@genesis/core';
import { createLandingSite, moleFractions, siteEnvironment, volatilePhase, VOLATILES, type LandingSite, type SampleSite, type SiteEnvironment } from '@genesis/adventure';
import { audio } from '../audio/AudioEngine.ts';
import { useSettings } from '../state/settings.ts';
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
  const site = useMemo(() => {
    if (!system || index == null) return null;
    // Land on the world as it looks now: with plant colour once a biosphere survives there.
    const living = { ...system, planets: system.planets.map((p, i) => (i === index ? withLife(p, system.star) : p)) };
    return createLandingSite(living, index, seed);
  }, [system, index, seed]);
  const [notes, setNotes] = useState<Discovery[]>([]);
  const [nearest, setNearest] = useState<SampleSite | null>(null);
  const [scanned, setScanned] = useState<SampleSite | null>(null);
  const [panel, setPanel] = useState<'site' | 'notebook'>('site');
  const [ready, setReady] = useState(false);
  const [mast, setMast] = useState(false);
  const [landed, setLanded] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [clock, setClock] = useState({ time: 0.5, weather: 'clear' });
  const graphics = useSettings((s) => s.graphics);
  const env = useMemo(() => (site ? siteEnvironment(site) : null), [site]);
  const landedOnce = useRef(false);
  useEffect(() => {
    landedOnce.current = false;
    setLanded(false);
  }, [site]);
  useEffect(() => {
    if (!env) return;
    audio.setScene('surface', {
      atmosphere: env.atmosphere, wind: env.wind, temperature: site!.planet.tSurface, rain: env.weather === 'rain' || env.weather === 'storm',
      storms: env.weather === 'storm', lava: site!.liquid === 'lava' || env.glowing, water: site!.liquid === 'water',
    });
  }, [env]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setPanelOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    const timer = setInterval(() => {
      const r = renderer.current;
      if (r) setClock({ time: r.timeOfDay, weather: r.env.weather });
    }, 1000);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearInterval(timer);
    };
  }, []);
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
    audio.cue('collect');
    setScanned(s);
    setPanelOpen(true);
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
      r.onScan = () => {
        if (!r.nearest) return;
        audio.cue('scan');
        setScanned(r.nearest);
        setPanelOpen(true);
      };
      r.onLanded = () => {
        landedOnce.current = true;
        setLanded(true);
      };
      if (landedOnce.current) r.skipIntro();
      r.onMode = (m) => setMast(m === 'mast');
      r.onInteract = () => void collect(r.nearest);
      engine.runRenderLoop(() => r.scene.render());
      if (!landedOnce.current) audio.cue('whoosh');
      const onResize = () => engine.resize();
      window.addEventListener('resize', onResize);
      setReady(true);
      tip('drive');
      tip('mast');
      tip('sample');
      tip('weather');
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
  }, [site, graphics]);

  if (!site || !system) return <div className="loading-system">No landing site.</div>;
  const q = site.quantities();
  return (
    <div className="cosmic surface" data-testid="surface">
      <canvas ref={canvas} className="viewport" data-testid="surface-canvas" />
      {!ready && <LoadingScreen text={`Descending to ${site.planet.name}…`} seed={site.planet.name} />}
      <header className="topbar">
        <button className="ghost" data-testid="leave-surface" onClick={() => set({ screen: 'system', landing: null })}>
          ← Back to orbit
        </button>
        <div className="uname">
          {site.planet.name} <span className="seed">surface</span>
        </div>
        <div className="spacer" />
        <button className={`ghost ${panelOpen ? 'active' : ''}`} data-testid="readings-toggle" onClick={() => setPanelOpen(!panelOpen)}>
          Readings <kbd>Tab</kbd>
        </button>
        <button className="ghost" onClick={() => set({ screen: 'lab', labReturn: 'surface' })}>
          Chemistry lab
        </button>
      </header>
      {mast && <div className="crosshair" />}
      {!landed && ready && env && <LandingCard site={site} env={env} />}
      {landed && (
        <>
          <div className="hud-hint">
            {nearest ? (
              <span data-testid="sample-prompt">
                {nearest.kind} sample in reach. <kbd>E</kbd> collect · <kbd>Q</kbd> scan
              </span>
            ) : (
              <span>
                <kbd>W</kbd>
                <kbd>S</kbd> drive · <kbd>A</kbd>
                <kbd>D</kbd> steer · <kbd>Shift</kbd> boost · <kbd>Space</kbd> hop · drag to look · <kbd>V</kbd> {mast ? 'chase' : 'mast'} camera · <kbd>Tab</kbd> readings
              </span>
            )}
          </div>
          {env && <StatusHud env={env} time={clock.time} />}
        </>
      )}
      <aside className={`side surface-panel ${panelOpen ? 'open' : 'closed'}`} aria-hidden={!panelOpen}>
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
            <SitePanel site={site} env={env} q={q} scanned={scanned} nearest={nearest} onCollect={() => void collect(nearest)} onScan={() => { setScanned(nearest); audio.cue('scan'); }} />
          ) : (
            <Notebook notes={notes} />
          )}
        </div>
      </aside>
    </div>
  );
}

function SitePanel({ site, env, q, scanned, nearest, onCollect, onScan }: { site: LandingSite; env: SiteEnvironment | null; q: Record<string, Quantity>; scanned: SampleSite | null; nearest: SampleSite | null; onCollect(): void; onScan(): void }) {
  return (
    <div data-testid="scanner">
      <h3>Site readings</h3>
      {Object.entries(SITE_LABELS).map(([k, label]) => (
        <QuantityRow key={k} label={label} q={q[k]} />
      ))}
      {env && (
        <>
          <h3>Weather and sky</h3>
          <QuantityRow label="Length of a day" q={env.quantities().dayLength} />
          <QuantityRow label="Wind" q={env.quantities().wind} />
          <p className="muted small">
            {WEATHER_TEXT[env.weather]} {env.atmosphere ? '' : 'Without air the sky stays black in daylight and sound cannot travel; you only hear the rover through its own frame.'}
          </p>
        </>
      )}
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

const WEATHER_TEXT: Record<string, string> = {
  clear: 'Clear skies.',
  dust: 'A dust storm: dry ground and wind lift fine grains.',
  rain: 'Rain: water is liquid at this temperature, so it falls as rain.',
  storm: 'A thunderstorm: warm, wet air and strong wind.',
  snow: 'Snow: below freezing, water falls as ice crystals.',
  ash: 'Ash and embers from the molten surface.',
  haze: 'Heat haze over a scorching surface.',
};

const WEATHER_ICON: Record<string, string> = { clear: '☀', dust: '≋', rain: '☂', storm: '⚡', snow: '❄', ash: '♨', haze: '〰' };

function formatClock(t: number) {
  const m = Math.floor(t * 24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Minimal exploration HUD: local time and weather. Measurements live in the Readings panel. */
function StatusHud({ env, time }: { env: SiteEnvironment; time: number }) {
  return (
    <div className="status-hud" data-testid="status-hud">
      <span className="sh-icon">{WEATHER_ICON[env.weather]}</span>
      <span>{env.weather === 'clear' ? (env.atmosphere ? 'Clear' : 'No atmosphere') : env.weather[0].toUpperCase() + env.weather.slice(1)}</span>
      <span className="sh-sep" />
      <span className="mono">{env.dayLengthHours == null ? 'Eternal day' : `Local ${formatClock(time)}`}</span>
    </div>
  );
}

/** Title card shown during the landing sequence. */
function LandingCard({ site, env }: { site: LandingSite; env: SiteEnvironment }) {
  const g = site.gravity / 9.80665;
  return (
    <div className="landing-card" data-testid="landing-card">
      <div className="letterbox top" />
      <div className="letterbox bottom" />
      <div className="lc-body">
        <div className="lc-kicker">Landing</div>
        <div className="lc-title">{site.planet.name}</div>
        <div className="lc-facts">
          {Math.round(site.planet.tSurface)} K · {g.toFixed(2)} g · {env.atmosphere ? WEATHER_TEXT[env.weather].split(':')[0].replace('.', '') : 'airless'}
        </div>
        <div className="lc-skip">Press any key to skip</div>
      </div>
    </div>
  );
}
