import { useEffect, useMemo } from 'react';
import { MEDIA, useMedia } from '../media.ts';
import { GYR, ValidationError, formatNumber } from '@genesis/core';
import { FriedmannModel, validateParameters, type CosmologyParameters } from '@genesis/cosmology';
import { UNIVERSE_PRESETS, defaultUniverseConfig } from '@genesis/universe';
import { randomSeed, useGenesis } from '../state/store.ts';
import { simulation } from '../sim/client.ts';
import { KindBadge } from './QuantityRow.tsx';
import { useSettings } from '../state/settings.ts';

interface SliderDef {
  key: keyof CosmologyParameters;
  label: string;
  min: number;
  max: number;
  step: number;
  hint: string;
}

const SLIDERS: SliderDef[] = [
  { key: 'h0', label: 'H₀ (km/s/Mpc)', min: 40, max: 100, step: 0.01, hint: 'Expansion rate today' },
  { key: 'omegaM', label: 'Ω_m matter', min: 0.05, max: 3, step: 0.0001, hint: 'Baryons + dark matter' },
  { key: 'omegaB', label: 'Ω_b baryons', min: 0, max: 0.2, step: 0.0001, hint: 'Ordinary matter (part of Ω_m)' },
  { key: 'omegaLambda', label: 'Ω_Λ dark energy', min: -0.5, max: 2.5, step: 0.0001, hint: 'Used when the universe is not forced flat' },
  { key: 'w', label: 'w (dark energy EoS)', min: -2, max: -0.34, step: 0.01, hint: '−1 = cosmological constant' },
  { key: 'ns', label: 'n_s spectral index', min: 0.8, max: 1.2, step: 0.0001, hint: 'Tilt of primordial fluctuations' },
  { key: 'sigma8', label: 'σ₈ fluctuation amplitude', min: 0.2, max: 2, step: 0.0001, hint: 'Clumpiness on 8 h⁻¹ Mpc today' },
  { key: 'tcmb', label: 'T₀ CMB temperature (K)', min: 1, max: 10, step: 0.0001, hint: 'Defines the reference epoch a = 1' },
];

export function CreateUniverse() {
  const progress = useGenesis((s) => s.progress);
  const draft = useGenesis((s) => s.draftConfig);
  const saves = useGenesis((s) => s.saves);
  const error = useGenesis((s) => s.error);
  const set = useGenesis((s) => s.set);
  const p = draft.cosmology;

  useEffect(() => {
    void simulation.refreshSaves();
  }, []);

  const derived = useMemo(() => {
    try {
      validateParameters(p);
      const m = new FriedmannModel(p);
      return {
        ok: true as const,
        age: m.ageSeconds(1) / GYR,
        omegaR: m.derived.omegaR,
        omegaK: m.derived.omegaK,
        omegaL: m.derived.omegaLambda,
        q0: m.deceleration(1),
        zEq: m.params.omegaM / m.derived.omegaR - 1,
      };
    } catch (e) {
      return { ok: false as const, issues: e instanceof ValidationError ? e.issues : [(e as Error).message] };
    }
  }, [p]);

  const update = (patch: Partial<CosmologyParameters>) => set({ draftConfig: { ...draft, cosmology: { ...p, ...patch } } });

  const art = useMedia(MEDIA.keyArt);
  return (
    <div className={`create ${art ? 'with-art' : ''}`} style={art ? { ['--key-art' as string]: `url(${art})` } : undefined}>
      <header className="create-head">
        <div className="brand">
          <span className="brand-mark" />
          PROJECT GENESIS
        </div>
        <p className="tagline">Set the initial conditions. Every number below comes from the model you choose.</p>
        <button className="ghost small lab-link" data-testid="open-lab-create" onClick={() => set({ screen: 'lab', labReturn: 'create' })}>
          Open the chemistry lab
        </button>
        <button className="ghost small" data-testid="watch-bigbang" onClick={() => set({ screen: 'bigbang' })}>
          Watch the Big Bang
        </button>
      </header>

      <div className="create-grid">
        <section className="card">
          <h2>Universe</h2>
          <label className="field">
            <span>Name</span>
            <input value={draft.name} onChange={(e) => set({ draftConfig: { ...draft, name: e.target.value } })} />
          </label>
          <label className="field">
            <span>Seed</span>
            <div className="row">
              <input data-testid="seed-input" value={draft.seed} onChange={(e) => set({ draftConfig: { ...draft, seed: e.target.value } })} />
              <button className="ghost" onClick={() => set({ draftConfig: { ...draft, seed: randomSeed() } })}>
                Randomise
              </button>
            </div>
            <small>The seed fixes every random draw. Same seed and parameters → the same universe, bit for bit.</small>
          </label>
          <h3>Presets</h3>
          <div className="presets">
            {Object.entries(UNIVERSE_PRESETS).map(([key, preset]) => (
              <button
                key={key}
                className="preset"
                onClick={() => set({ draftConfig: { ...draft, cosmology: { ...defaultUniverseConfig().cosmology, ...preset.cosmology } } })}
              >
                <strong>{preset.label}</strong>
                <span>{preset.description}</span>
              </button>
            ))}
          </div>
          <h3>Structure resolution</h3>
          <div className="row">
            {([32, 64, 128] as const).map((n) => (
              <button key={n} className={draft.structure.gridSize === n ? 'chip active' : 'chip'} onClick={() => set({ draftConfig: { ...draft, structure: { ...draft.structure, gridSize: n } } })}>
                {n}³ = {(n ** 3).toLocaleString()} particles
              </button>
            ))}
          </div>
          <small>{draft.structure.boxSize} h⁻¹ Mpc comoving box. 128³ needs a discrete GPU and takes a few seconds to generate.</small>
        </section>

        <section className="card">
          <h2>Initial conditions</h2>
          <label className="toggle">
            <input type="checkbox" checked={p.flat} onChange={(e) => update({ flat: e.target.checked })} />
            Spatially flat (Ω_Λ = 1 − Ω_m − Ω_r)
          </label>
          {SLIDERS.map((s) => {
            const disabled = s.key === 'omegaLambda' && p.flat;
            const value = s.key === 'omegaLambda' && p.flat && derived.ok ? derived.omegaL : (p[s.key] as number);
            return (
              <label key={s.key} className={disabled ? 'slider disabled' : 'slider'} title={s.hint}>
                <span>{s.label}</span>
                <input type="range" min={s.min} max={s.max} step={s.step} value={value} disabled={disabled} onChange={(e) => update({ [s.key]: Number(e.target.value) })} />
                <input
                  className="num"
                  type="number"
                  step={s.step}
                  value={Number(value.toFixed(4))}
                  disabled={disabled}
                  onChange={(e) => Number.isFinite(e.target.valueAsNumber) && update({ [s.key]: e.target.valueAsNumber })}
                />
              </label>
            );
          })}
        </section>

        <section className="card">
          <h2>Consequences</h2>
          {derived.ok ? (
            <dl className="derived">
              <dt>Age at a = 1</dt>
              <dd>{derived.age.toFixed(3)} Gyr</dd>
              <dt>Radiation Ω_r</dt>
              <dd>{formatNumber(derived.omegaR)}</dd>
              <dt>Dark energy Ω_Λ</dt>
              <dd>{formatNumber(derived.omegaL)}</dd>
              <dt>Curvature Ω_k</dt>
              <dd>{formatNumber(derived.omegaK)}</dd>
              <dt>Deceleration q₀</dt>
              <dd>
                {formatNumber(derived.q0)} {derived.q0 < 0 ? '(accelerating)' : '(decelerating)'}
              </dd>
              <dt>Matter–radiation equality</dt>
              <dd>{Number.isFinite(derived.zEq) ? `z ≈ ${derived.zEq.toFixed(0)}` : 'never (no radiation)'}</dd>
            </dl>
          ) : (
            <div className="invalid">
              <strong>These initial conditions cannot be simulated:</strong>
              <ul>
                {derived.issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="model-note">
            <KindBadge kind="established" /> Friedmann equations, evaluated live as you move the sliders.
          </p>
          <button data-testid="create-universe" className="primary big" disabled={!derived.ok || !!progress} onClick={() => {
            simulation.create(draft);
            // Watch the Big Bang while gravity builds the universe (skipped under automated tests).
            if (useSettings.getState().bigBangIntro && !navigator.webdriver) set({ screen: 'bigbang', config: null });
          }}>
            {progress ? `${progress.label}… ${Math.round(progress.fraction * 100)}%` : 'Create universe'}
          </button>
          {progress && <ProgressBar fraction={progress.fraction} />}
          {error && <p className="error-inline">{error.message}</p>}
          {saves.length > 0 && (
            <>
              <h3>Saved universes</h3>
              <ul className="saves">
                {saves.slice(0, 6).map((s) => (
                  <li key={s.id}>
                    <button className="link" onClick={() => void simulation.load(s.id)}>
                      {s.name}
                    </button>
                    <small>
                      {s.seed} · {new Date(s.savedAt).toLocaleString()}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function ProgressBar({ fraction }: { fraction: number }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(fraction * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${(fraction * 100).toFixed(1)}%` }} />
    </div>
  );
}

