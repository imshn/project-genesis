import { useEffect, useMemo, useRef, useState } from 'react';
import { tip } from '../state/tips.ts';
import { LoadingScreen } from './LoadingScreen.tsx';
import { DeepTimePanel } from './DeepTimePanel.tsx';
import { MindsPanel } from './MindsPanel.tsx';
import { quantity, formatNumber } from '@genesis/core';
import { prebioticHypotheses, lifePossible } from '@genesis/biology';
import { useGenesis } from '../state/store.ts';
import type { LifeRequest, LifeSnapshot } from '../sim/life.worker.ts';
import { QuantityRow, KindBadge } from './QuantityRow.tsx';
import { eventId } from '@genesis/campaign';
import { track } from '../state/campaign.ts';
import { useWorlds, worldKey } from '../state/worlds.ts';
import { biosphereKey } from '../sim/biosphere.ts';
import { kvGet } from '../state/kv.ts';

const hueColor = (h: number, l = 60) => `hsl(${Math.round(h * 360)} 75% ${l}%)`;

export function LifeView() {
  const system = useGenesis((s) => s.system);
  const index = useGenesis((s) => s.life);
  const config = useGenesis((s) => s.config);
  const set = useGenesis((s) => s.set);
  const planet = system && index != null ? system.planets[index] : null;
  const hyps = useMemo(() => (planet && system ? prebioticHypotheses(planet, system.star) : []), [planet, system]);
  const possible = lifePossible(hyps);
  useEffect(() => {
    if (!planet || !system) return;
    const met = hyps.filter((h) => h.conditions.every((c) => c.met)).map((h) => h.id);
    void track({ type: 'life-assessed', id: eventId.assessed(system.star.name, planet.name), system: system.star.name, planet: planet.name, hypothesesMet: met });
  }, [hyps]);
  const [seeded, setSeeded] = useState(false);
  /** True when the next start should replace any saved biosphere instead of resuming it. */
  const fresh = useRef(false);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!planet) return;
    let live = true;
    setChecked(false);
    void kvGet(biosphereKey(worldKey(planet.name))).then((rec) => {
      if (!live) return;
      if (rec) setSeeded(true);
      setChecked(true);
    });
    return () => {
      live = false;
    };
  }, [planet?.name]);
  const [attempt, setAttempt] = useState(0);
  const [snap, setSnap] = useState<LifeSnapshot | null>(null);
  const [speed, setSpeed] = useState(5);
  const [running, setRunning] = useState(true);
  const worker = useRef<Worker | null>(null);
  const busy = useRef(false);
  const params = useRef({ speed, running });
  params.current = { speed, running };

  useEffect(() => {
    if (!seeded || !planet || !system) return;
    const w = new Worker(new URL('../sim/life.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<LifeSnapshot>) => {
      busy.current = false;
      setSnap(e.data);
    };
    const req: LifeRequest = {
      type: 'init',
      key: biosphereKey(worldKey(planet.name)),
      resume: !fresh.current,
      options: {
        seed: `${config?.seed ?? 'genesis'}/${system.star.name}/${planet.name}/life/${attempt}`,
        temperature: planet.tSurface,
        temperatureRange: planet.tidallyLocked ? 60 : 30,
        insolation: planet.insolation,
      },
    };
    fresh.current = false;
    busy.current = true;
    w.postMessage(req);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (busy.current || !params.current.running) return;
      busy.current = true;
      w.postMessage({ type: 'run', ticks: params.current.speed } satisfies LifeRequest);
    };
    raf = requestAnimationFrame(loop);
    (window as unknown as { genesisLife?: () => LifeSnapshot | null }).genesisLife = () => snapRef.current;
    return () => {
      cancelAnimationFrame(raf);
      // Save the latest state before the worker goes away.
      w.postMessage({ type: 'save' } satisfies LifeRequest);
      setTimeout(() => w.terminate(), 400);
    };
  }, [seeded, planet, system, attempt]);
  const snapRef = useRef<LifeSnapshot | null>(null);
  snapRef.current = snap;
  // Report the best this biosphere has reached, at most every 100 ticks.
  const best = useRef({ ticks: 0, livingSpecies: 0, totalSpecies: 0, predators: false, reported: -1 });
  useEffect(() => {
    best.current = { ticks: 0, livingSpecies: 0, totalSpecies: 0, predators: false, reported: -1 };
  }, [planet]);
  useEffect(() => {
    if (!snap || !planet || !system) return;
    const b = best.current;
    const living = snap.species.filter((s) => s.count > 0);
    const alive = snap.organisms.length > 0;
    if (alive) b.ticks = Math.max(b.ticks, snap.tick);
    b.livingSpecies = Math.max(b.livingSpecies, living.length);
    b.totalSpecies = Math.max(b.totalSpecies, snap.totalSpecies);
    b.predators ||= living.some((s) => s.predation > 0.5 && s.count >= 3);
    // Once a biosphere has lasted 200 steps with life still present, plants colour the planet's land.
    if (alive && b.ticks >= 200) {
      useWorlds.getState().markLiving(planet.name);
      tip('plants');
    }
    if (alive) tip('life');
    if (b.totalSpecies >= 2) tip('evolution');
    if (b.predators) tip('predators');
    const step = Math.floor(b.ticks / 100);
    if (step === b.reported) return;
    b.reported = step;
    void track({
      type: 'biosphere', id: eventId.biosphere(system.star.name, planet.name), system: system.star.name, planet: planet.name,
      ticks: b.ticks, livingSpecies: b.livingSpecies, totalSpecies: b.totalSpecies, predators: b.predators, conditionsMet: possible,
    });
  }, [snap]);

  if (!planet || !system) return <div className="loading-system">No planet selected.</div>;
  return (
    <div className="lab life" data-testid="life">
      <header className="topbar lab-top">
        <button className="ghost" data-testid="leave-life" onClick={() => set({ screen: 'system', life: null })}>
          ← Back to orbit
        </button>
        <div className="uname">
          Life on {planet.name} <span className="seed">{formatNumber(planet.tSurface, 4)} K · {formatNumber(planet.insolation, 3)} × Earth's starlight</span>
        </div>
        <div className="spacer" />
        {seeded && (
          <>
            <button className="ghost" data-testid="life-pause" onClick={() => setRunning(!running)}>
              {running ? 'Pause' : 'Resume'}
            </button>
            <label className="row">
              <span className="muted">Speed</span>
              <input type="range" min={1} max={40} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
            </label>
          </>
        )}
      </header>
      <div className="lab-body">
        {!checked ? (
          <LoadingScreen text="Looking for a saved biosphere…" seed={planet.name} />
        ) : !seeded ? (
          <div className="lab-grid">
            <div className="card">
              <h2>How might life begin here?</h2>
              <p className="muted">
                Nobody knows how life began on Earth or how likely it is elsewhere, so the simulation gives no probability. It checks which conditions each
                leading hypothesis needs.
              </p>
              {hyps.map((h) => (
                <div key={h.id} className="hyp" data-testid={`hyp-${h.id}`}>
                  <div className="hyp-head">
                    <strong>{h.name}</strong>
                    <span className={h.conditions.every((c) => c.met) ? 'ok' : 'no'}>{h.conditions.every((c) => c.met) ? 'conditions met' : 'conditions missing'}</span>
                  </div>
                  <p className="muted small">{h.summary}</p>
                  {h.conditions.map((c) => (
                    <div key={c.label} className="cond">
                      <span className={c.met ? 'ok' : 'no'}>{c.met ? '✓' : '✗'}</span> {c.label} <span className="muted">({c.detail})</span>
                    </div>
                  ))}
                  <p className="muted source">{h.citation.text}</p>
                </div>
              ))}
            </div>
            <div className="card">
              <h2>Seed life</h2>
              <p>
                {possible
                  ? 'At least one hypothesis has everything it needs here.'
                  : 'No hypothesis has everything it needs here. You can still run the experiment as a what-if.'}
              </p>
              <p className="muted small">
                <KindBadge kind="fictional" /> Starting life is a game action, not a prediction. From there on, nothing is scripted: organisms gain energy from
                starlight or by eating each other, pay metabolic costs that follow Kleiber's law and the metabolic theory of ecology, and pass mutated genes to
                their offspring. Adaptation, predators and new species emerge from who survives.
              </p>
              <button
                className="primary big"
                data-testid="seed-life"
                onClick={() => {
                  fresh.current = true;
                  setSeeded(true);
                }}
              >
                Seed a single-celled ancestor
              </button>
            </div>
          </div>
        ) : !snap ? (
          <LoadingScreen text="Starting the ecosystem…" seed={planet.name} />
        ) : (
          <>
            {snap.organisms.length === 0 && (
              <div className="extinct-banner" data-testid="extinct">
                Life died out after {snap.tick} ticks: no lineage could survive {formatNumber(planet.tSurface, 4)} K on this world.{' '}
                <button
                  className="small"
                  onClick={() => {
                    fresh.current = true;
                    setAttempt(attempt + 1);
                  }}
                >
                  Try another ancestor
                </button>
              </div>
            )}
            <Ecosystem snap={snap} />
            <DeepTimePanel planet={planet} />
            <MindsPanel planet={planet} />
          </>
        )}
      </div>
    </div>
  );
}

function Ecosystem({ snap }: { snap: LifeSnapshot }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const S = 8;
    cv.width = snap.width * S;
    cv.height = snap.height * S;
    const ctx = cv.getContext('2d')!;
    let maxR = 0.001;
    for (const r of snap.resources) maxR = Math.max(maxR, r);
    for (let y = 0; y < snap.height; y++)
      for (let x = 0; x < snap.width; x++) {
        const r = snap.resources[y * snap.width + x] / maxR;
        const T = snap.temperatureAt[y];
        const warm = Math.max(0, Math.min(1, (T - 250) / 100));
        ctx.fillStyle = `rgb(${Math.round(10 + 30 * warm)}, ${Math.round(14 + 70 * r)}, ${Math.round(28 + 20 * (1 - warm))})`;
        ctx.fillRect(x * S, y * S, S, S);
      }
    const o = snap.organisms;
    for (let i = 0; i < o.length; i += 6) {
      const r = 1.6 + (o[i + 3] + 1) * 1.3;
      ctx.beginPath();
      ctx.arc(o[i] * S, o[i + 1] * S, r, 0, Math.PI * 2);
      ctx.fillStyle = hueColor(o[i + 2]);
      ctx.fill();
      if (o[i + 4] > 0.3) {
        ctx.strokeStyle = 'rgba(255,90,90,0.9)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }, [snap]);
  const last = snap.history[snap.history.length - 1];
  const living = snap.species.filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  return (
    <div className="life-grid">
      <div className="card life-world">
        <canvas ref={canvas} data-testid="life-canvas" />
        <div className="muted small">
          Each dot is an organism, coloured by a neutral marker gene, so related organisms share a colour. Red rings: mostly predators. Background: green is
          food (light-driven resources), and the equator (middle rows) is warmest.
        </div>
        <PopulationChart snap={snap} />
      </div>
      <div className="card life-side">
        <h2>Biosphere</h2>
        <QuantityRow label="Time steps" q={quantity(snap.tick, 'ticks', 'fictional', 'biology.ecosystem.tick', { note: 'Model time; one tick is not calibrated to years.' })} />
        <QuantityRow label="Organisms alive" q={quantity(last?.population ?? 0, '', 'statistical', 'biology.ecosystem')} />
        <QuantityRow label="Living species" q={quantity(living.length, '', 'statistical', 'biology.speciation')} />
        <QuantityRow label="Species that have ever lived" q={quantity(snap.totalSpecies, '', 'statistical', 'biology.speciation')} />
        <QuantityRow label="Mean preferred temperature" q={quantity(last?.meanTempOpt ?? 0, 'K', 'statistical', 'biology.evolution', { note: 'Evolves under selection from the thermal performance curve.' })} />
        <QuantityRow label="Mean body mass" q={quantity(last?.meanMass ?? 0, 'g', 'statistical', 'biology.evolution')} />
        <QuantityRow label="Mean investment in predation" q={quantity((last?.meanPredation ?? 0) * 100, '%', 'statistical', 'biology.evolution')} />
        <h3>Most common species</h3>
        <div className="species-rows" data-testid="species-list">
          {living.slice(0, 10).map((s) => (
            <div key={s.id} className="sp-row" title={`Appeared at tick ${s.bornTick}${s.parent ? `, from species #${s.parent}` : ''}`}>
              <i style={{ background: hueColor(s.hue) }} />
              <span className="sp-name">{s.name}</span>
              <span className="mono">{s.count}</span>
              <span className="muted small">
                {s.predation > 0.5 ? 'predator' : s.predation > 0.2 ? 'mixotroph' : 'phototroph'} · {formatNumber(s.mass, 2)} g · {Math.round(s.tempOpt)} K
              </span>
            </div>
          ))}
        </div>
        <h3>Family tree of living species</h3>
        <Phylogeny snap={snap} />
        <p className="muted small">
          <KindBadge kind="approximation" /> A new species is named when a lineage drifts more than a set genetic distance from its founder (a morphological
          species concept). Trait ranges and rates are calibrated for play.
        </p>
      </div>
    </div>
  );
}

function PopulationChart({ snap }: { snap: LifeSnapshot }) {
  const W = 760;
  const H = 150;
  const hist = snap.history;
  if (hist.length < 2) return null;
  const top = [...snap.species].filter((s) => s.count > 0).sort((a, b) => b.count - a.count).slice(0, 6);
  const maxPop = Math.max(10, ...hist.map((h) => h.population));
  const t0 = hist[0].tick;
  const t1 = hist[hist.length - 1].tick || 1;
  const X = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
  const Y = (v: number) => H - (v / maxPop) * H;
  const total = hist.map((h) => `${X(h.tick).toFixed(1)},${Y(h.population).toFixed(1)}`).join(' ');
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="pop-chart" data-testid="population-chart">
        <polyline points={total} className="pop-total" />
        {top.map((s) => (
          <polyline key={s.id} points={hist.map((h) => `${X(h.tick).toFixed(1)},${Y(h.bySpecies[s.id] ?? 0).toFixed(1)}`).join(' ')} style={{ stroke: hueColor(s.hue) }} className="pop-sp" />
        ))}
      </svg>
      <div className="muted small">Population over the last {t1 - t0} ticks: white is everyone, colours are the six most common species (peak {maxPop}).</div>
    </div>
  );
}

function Phylogeny({ snap }: { snap: LifeSnapshot }) {
  const byId = new Map(snap.species.map((s) => [s.id, s]));
  const children = new Map<number | null, number[]>();
  for (const s of snap.species) {
    const p = s.parent !== null && byId.has(s.parent) ? s.parent : null;
    if (!children.has(p)) children.set(p, []);
    children.get(p)!.push(s.id);
  }
  const rows: { id: number; depth: number }[] = [];
  const walk = (p: number | null, depth: number) => {
    for (const id of children.get(p) ?? []) {
      if (rows.length > 40) return;
      // Collapse long chains of extinct single-child ancestors.
      rows.push({ id, depth });
      walk(id, depth + 1);
    }
  };
  walk(null, 0);
  return (
    <div className="phylo" data-testid="phylogeny">
      {rows.map(({ id, depth }) => {
        const s = byId.get(id)!;
        return (
          <div key={id} className={`ph-row ${s.count ? '' : 'extinct'}`} style={{ paddingLeft: Math.min(depth, 14) * 10 }}>
            <i style={{ background: hueColor(s.hue) }} /> {s.name} <span className="muted small">{s.count ? `${s.count} alive` : `extinct at ${s.extinctTick ?? '?'}`}</span>
          </div>
        );
      })}
    </div>
  );
}
