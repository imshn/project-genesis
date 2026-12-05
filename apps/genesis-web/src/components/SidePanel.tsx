import { useState } from 'react';
import { formatSeconds, MODEL_KINDS, MODEL_KIND_DESCRIPTIONS } from '@genesis/core';
import { useGenesis, type Panel } from '../state/store.ts';
import { simulation } from '../sim/client.ts';
import { KindBadge, QuantityRow } from './QuantityRow.tsx';
import { GalaxyPanel } from './GalaxyPanel.tsx';

const TABS: { id: Panel; label: string }[] = [
  { id: 'inspector', label: 'Inspect' },
  { id: 'galaxy', label: 'Galaxy' },
  { id: 'journal', label: 'Journal' },
  { id: 'interventions', label: 'Intervene' },
  { id: 'diagnostics', label: 'Diagnostics' },
  { id: 'saves', label: 'Saves' },
];

const COSMO_LABELS: Record<string, string> = {
  age: 'Cosmic time',
  scaleFactor: 'Scale factor a',
  redshift: 'Redshift z',
  hubble: 'Hubble rate H',
  temperature: 'Radiation temperature',
  criticalDensity: 'Critical density ρ_c',
  omegaMatter: 'Ω_m(a)',
  omegaRadiation: 'Ω_r(a)',
  omegaDarkEnergy: 'Ω_Λ(a)',
  omegaCurvature: 'Ω_k(a)',
  deceleration: 'Deceleration q',
  growthFactor: 'Growth factor D',
  particleHorizon: 'Particle horizon',
  hubbleRadius: 'Hubble radius c/H',
};

const STRUCT_LABELS: Record<string, string> = {
  boxSize: 'Box size',
  smoothingRadius: 'Truncation scale',
  particles: 'Tracer particles',
  voidFraction: 'Voids',
  sheetFraction: 'Sheets',
  filamentFraction: 'Filaments',
  knotFraction: 'Knots',
  shellCrossedFraction: 'Shell-crossed volume',
  nonlinearDeltaRms: 'RMS density contrast (N-body)',
  maxDensity: 'Densest region (N-body)',
  linearDeltaRms: 'RMS linear δ (cell)',
};

const BBN_LABELS: Record<string, string> = {
  eta10: 'Baryon-to-photon ratio η₁₀',
  heliumMassFraction: 'Helium-4 mass fraction Y_p',
  deuteriumToHydrogen: 'D/H',
  lithium7ToHydrogen: '⁷Li/H',
};

const GAL_LABELS: Record<string, string> = {
  galaxies: 'Galaxies (resolved halos)',
  mergers: 'Halo mergers so far',
  collapsedFraction: 'Mass in halos',
  stellarMassDensity: 'Stellar mass density',
  supernovae: 'Core-collapse supernovae',
  meanMetallicity: 'Mean stellar metallicity',
};

export function SidePanel() {
  const panel = useGenesis((s) => s.panel);
  const set = useGenesis((s) => s.set);
  const [open, setOpen] = useState(true);
  return (
    <aside className={open ? 'side open' : 'side'}>
      <button className="side-toggle" onClick={() => setOpen(!open)} title={open ? 'Hide panel' : 'Show panel'}>
        {open ? '›' : '‹'}
      </button>
      {open && (
        <>
          <nav className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={panel === t.id ? 'tab active' : 'tab'} onClick={() => set({ panel: t.id })}>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="side-body">
            {panel === 'inspector' && <Inspector />}
            {panel === 'galaxy' && <GalaxyPanel />}
            {panel === 'journal' && <Journal />}
            {panel === 'interventions' && <Interventions />}
            {panel === 'diagnostics' && <Diagnostics />}
            {panel === 'saves' && <Saves />}
          </div>
        </>
      )}
    </aside>
  );
}

function Inspector() {
  const view = useGenesis((s) => s.view);
  if (!view) return null;
  const c = view.observables.cosmology;
  const st = view.observables.structure;
  const bbn = view.observables.nucleosynthesis;
  const gal = view.observables.galaxies;
  return (
    <div data-testid="inspector">
      <h3>Background cosmology</h3>
      {Object.entries(COSMO_LABELS).map(([k, label]) => c[k] && <QuantityRow key={k} label={label} q={c[k]} />)}
      <h3>Large-scale structure</h3>
      {Object.entries(STRUCT_LABELS).map(([k, label]) => st[k] && <QuantityRow key={k} label={label} q={st[k]} />)}
      <h3>Primordial nucleosynthesis</h3>
      {Object.entries(BBN_LABELS).map(([k, label]) => bbn?.[k] && <QuantityRow key={k} label={label} q={bbn[k]} />)}
      <h3>Galaxies and stars</h3>
      {Object.entries(GAL_LABELS).map(([k, label]) => gal?.[k] && <QuantityRow key={k} label={label} q={gal[k]} />)}
      <details className="legend">
        <summary>What do the badges mean?</summary>
        {MODEL_KINDS.map((k) => (
          <p key={k}>
            <KindBadge kind={k} /> {MODEL_KIND_DESCRIPTIONS[k]}
          </p>
        ))}
      </details>
    </div>
  );
}

function Journal() {
  const journal = useGenesis((s) => s.journal);
  if (!journal.length) return <p className="muted">Nothing has happened yet. Press play.</p>;
  return (
    <ol className="journal" data-testid="journal">
      {[...journal].reverse().map((e) => (
        <li key={e.id}>
          <div className="j-head">
            <strong>{e.title}</strong>
            <KindBadge kind={e.kind} />
          </div>
          <div className="j-time">
            {formatSeconds(e.time)}
            {typeof e.payload.redshift === 'number' && ` · z = ${(e.payload.redshift as number).toFixed(2)}`}
          </div>
          {typeof e.payload.description === 'string' && <p>{e.payload.description as string}</p>}
          {typeof e.payload.note === 'string' && <p>{e.payload.note as string}</p>}
        </li>
      ))}
    </ol>
  );
}

function Interventions() {
  const specs = useGenesis((s) => s.interventions);
  const [values, setValues] = useState<Record<string, number>>({});
  return (
    <div>
      <p className="muted">
        Interventions change the laws mid-history. They are recorded in the journal and every quantity they affect is marked <KindBadge kind="fictional" />.
      </p>
      {Object.entries(specs).flatMap(([subsystem, list]) =>
        list.map((spec) => {
          const k = `${subsystem}.${spec.key}`;
          const v = values[k] ?? (spec.min + spec.max) / 2;
          return (
            <div key={k} className="intervention">
              <div className="j-head">
                <strong>{spec.label}</strong>
                <KindBadge kind={spec.kind} />
              </div>
              <p>{spec.note}</p>
              <div className="row">
                <input type="range" min={spec.min} max={spec.max} step={0.01} value={v} onChange={(e) => setValues({ ...values, [k]: Number(e.target.value) })} />
                <span className="num-out">{v.toFixed(2)}</span>
                <button onClick={() => simulation.intervene(subsystem, spec.key, v)}>Apply</button>
              </div>
            </div>
          );
        }),
      )}
    </div>
  );
}

function Diagnostics() {
  const view = useGenesis((s) => s.view);
  const fps = useGenesis((s) => s.fps);
  const tickMs = useGenesis((s) => s.tickMs);
  const renderer = useGenesis((s) => s.renderer);
  const quality = useGenesis((s) => s.quality);
  const set = useGenesis((s) => s.set);
  if (!view) return null;
  return (
    <div>
      <h3>Performance</h3>
      <div className="qrow">
        <span className="qlabel">Renderer</span>
        <span className="qvalue">{renderer}</span>
      </div>
      <div className="qrow">
        <span className="qlabel">Frame rate</span>
        <span className="qvalue">{fps.toFixed(0)} fps</span>
      </div>
      <div className="qrow">
        <span className="qlabel">Simulation tick</span>
        <span className="qvalue">{tickMs.toFixed(2)} ms (worker)</span>
      </div>
      <div className="qrow">
        <span className="qlabel">Engine tick</span>
        <span className="qvalue">{view.tick}</span>
      </div>
      <h3>Quality</h3>
      <label className="slider">
        <span>Particle size</span>
        <input type="range" min={0.2} max={3} step={0.05} value={quality.pointSize} onChange={(e) => set({ quality: { ...quality, pointSize: Number(e.target.value) } })} />
      </label>
      <label className="slider">
        <span>Brightness</span>
        <input type="range" min={0.1} max={3} step={0.05} value={quality.brightness} onChange={(e) => set({ quality: { ...quality, brightness: Number(e.target.value) } })} />
      </label>
      <label className="slider">
        <span>Resolution scale</span>
        <input type="range" min={1} max={2} step={0.25} value={quality.hardwareScaling} onChange={(e) => set({ quality: { ...quality, hardwareScaling: Number(e.target.value) } })} />
      </label>
      <label className="toggle">
        <input type="checkbox" checked={quality.showBox} onChange={(e) => set({ quality: { ...quality, showBox: e.target.checked } })} /> Show simulation box
      </label>
      <label className="toggle">
        <input type="checkbox" checked={quality.preferWebGPU} onChange={(e) => set({ quality: { ...quality, preferWebGPU: e.target.checked } })} /> Prefer WebGPU (falls back to WebGL)
      </label>
      <h3>Numerical health</h3>
      {view.diagnostics.map((d) => (
        <div key={d.subsystem + d.code} className={`diag diag-${d.level}`}>
          <strong>{d.subsystem}</strong> {d.message}
        </div>
      ))}
    </div>
  );
}

function Saves() {
  const saves = useGenesis((s) => s.saves);
  const config = useGenesis((s) => s.config);
  const [name, setName] = useState('');
  return (
    <div>
      <div className="row">
        <input placeholder={config?.name ?? 'Save name'} value={name} onChange={(e) => setName(e.target.value)} />
        <button data-testid="save-button" onClick={() => simulation.save(name || config?.name || 'Universe')}>
          Save
        </button>
      </div>
      <p className="muted">Saves store the full history and engine state in this browser (IndexedDB). They are validated on load.</p>
      <ul className="saves" data-testid="save-list">
        {saves.map((s) => (
          <li key={s.id}>
            <button className="link" onClick={() => void simulation.load(s.id)}>
              {s.name}
            </button>
            <small>
              {s.seed} · {s.events} events · {new Date(s.savedAt).toLocaleString()}
            </small>
            <button className="ghost small" onClick={() => void simulation.remove(s.id)}>
              Delete
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
