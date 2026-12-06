import { useEffect, useMemo, useState } from 'react';
import { tip } from '../state/tips.ts';
import { createPortal } from 'react-dom';
import { formatNumber } from '@genesis/core';
import { NO_TERRAFORM, TERRAFORM_LIMITS, terraformPlanet, type Planet, type PlanetarySystem, type TerraformPlan } from '@genesis/planetary';
import { prebioticHypotheses, vegetationDescription } from '@genesis/biology';
import { eventId } from '@genesis/campaign';
import { planFor, useWorlds, withLife } from '../state/worlds.ts';
import { track } from '../state/campaign.ts';
import { audio } from '../audio/AudioEngine.ts';
import { KindBadge, QuantityRow } from './QuantityRow.tsx';
import { PlanetPortrait } from './SystemView.tsx';

const KIND_TEXT: Record<string, string> = {
  temperate: 'Oceans and land',
  frozen: 'Frozen',
  desert: 'Hot desert',
  lava: 'Molten',
  airless: 'Airless rock',
  icy: 'Ice world',
  'gas-giant': 'Gas giant',
  'ice-giant': 'Ice giant',
};

/** Conditions that describe the planet itself (the system's age cannot be terraformed). */
export function planetConditionsMet(planet: Planet, system: PlanetarySystem): number {
  return prebioticHypotheses(planet, system.star)
    .flatMap((h) => h.conditions)
    .filter((c) => c.met && !c.label.startsWith('Time')).length;
}

export function canTerraform(planet: Planet): boolean {
  return planet.composition === 'rocky' || planet.composition === 'icy';
}

export function TerraformPanel({ base, system, onClose }: { base: Planet; system: PlanetarySystem; onClose: () => void }) {
  const [plan, setPlan] = useState<TerraformPlan>(() => planFor(base.name) ?? NO_TERRAFORM);
  const result = useMemo(() => terraformPlanet(base, system.star, plan), [base, system, plan]);
  const before = useMemo(() => prebioticHypotheses(base, system.star), [base, system]);
  const after = useMemo(() => prebioticHypotheses(result.planet, system.star), [result, system]);
  const worlds = useWorlds((s) => s.worlds);
  const setSaved = useWorlds((s) => s.setPlan);
  const upd = (k: keyof TerraformPlan, v: number | boolean) => setPlan((p) => ({ ...p, [k]: v }));
  const met = after.filter((h) => h.conditions.every((c) => c.met));
  useEffect(() => tip('terraform'), []);
  const runaway = result.warnings.some((w) => w.id === 'runaway-greenhouse' || w.id === 'boils');
  useEffect(() => {
    if (runaway) tip('runaway');
  }, [runaway]);

  const apply = () => {
    setSaved(base.name, plan);
    void track({
      type: 'terraformed', id: eventId.terraformed(system.star.name, base.name), system: system.star.name, planet: base.name,
      tSurface: result.planet.tSurface, hypothesesMet: met.map((h) => h.id), stable: result.stable,
    });
    audio.cue(met.length ? 'discovery' : 'objective');
    onClose();
  };
  const slider = (k: 'greenhouse' | 'albedoShift' | 'mirror' | 'water', label: string, hint: string, fmt: (v: number) => string) => (
    <label className="tf-row">
      <span className="tf-label">
        {label}
        <small>{hint}</small>
      </span>
      <input type="range" min={TERRAFORM_LIMITS[k][0]} max={TERRAFORM_LIMITS[k][1]} step={0.01} value={plan[k]} onChange={(e) => upd(k, Number(e.target.value))} data-testid={`tf-${k}`} />
      <span className="tf-val">{fmt(plan[k])}</span>
    </label>
  );
  const dT = result.planet.tSurface - base.tSurface;
  // Portal to <body>: the side panel is transformed, which would trap a fixed-position modal inside it.
  return createPortal(
    <div className="mission-backdrop" onClick={onClose}>
      <div className="mission-log card terraform" data-testid="terraform" onClick={(e) => e.stopPropagation()}>
        <div className="ml-head">
          <div>
            <h2>Terraform {base.name}</h2>
            <p className="muted small">
              Change the inputs; the same climate physics recomputes the world. <KindBadge kind="fictional" /> How the engineering is done, and how
              long it takes, is invented.
            </p>
          </div>
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="ml-body tf-body">
          <div className="tf-controls">
            {slider('greenhouse', 'Greenhouse gases', 'CO₂, methane or fluorocarbon factories', (v) => `τ +${v.toFixed(2)}`)}
            {slider('albedoShift', 'Surface brightness', 'Dark dust (left) to reflective haze (right)', (v) => (v >= 0 ? '+' : '') + v.toFixed(2))}
            {slider('mirror', 'Orbital mirrors', 'Sunshade (left) or mirrors (right)', (v) => `${Math.round(v * 100)}% light`)}
            {slider('water', 'Comet water', 'Steer icy comets into the planet', (v) => `+${Math.round(v * 100)}% ocean`)}
            {!base.atmosphere && (
              <label className="tf-row">
                <span className="tf-label">
                  Build an atmosphere
                  <small>Bake volatiles out of the crust</small>
                </span>
                <input type="checkbox" checked={plan.buildAtmosphere} onChange={(e) => upd('buildAtmosphere', e.target.checked)} data-testid="tf-atmosphere" />
                <span />
              </label>
            )}
            <div className="tf-actions">
              <button className="primary" onClick={apply} data-testid="tf-apply">
                Apply to {base.name.split(' ').pop()}
              </button>
              <button className="ghost" onClick={() => setPlan(NO_TERRAFORM)} data-testid="tf-reset">
                Back to natural
              </button>
            </div>
          </div>
          <div className="tf-preview">
            <div className="tf-portraits">
              <figure>
                <PlanetPortrait planet={withLife(base, system.star, worlds)} size={110} />
                <figcaption>Natural · {Math.round(base.tSurface)} K</figcaption>
              </figure>
              <span className="tf-arrow">→</span>
              <figure>
                <PlanetPortrait planet={withLife(result.planet, system.star, worlds)} size={110} />
                <figcaption data-testid="tf-temp">
                  {KIND_TEXT[result.planet.surface.kind]} · {Math.round(result.planet.tSurface)} K
                </figcaption>
              </figure>
            </div>
            <p className={`tf-delta ${dT > 0 ? 'warm' : dT < 0 ? 'cool' : ''}`}>
              {Math.abs(dT) < 0.5 ? 'No change in temperature.' : `${dT > 0 ? 'Warmer' : 'Cooler'} by ${formatNumber(Math.abs(dT), 3)} K.`}
              {result.planet.surface.kind === 'temperate' && ' Liquid water is stable.'}
            </p>
            {Object.entries(result.quantities).map(([k, q]) => (
              <QuantityRow key={k} label={{ surfaceTemperature: 'Surface temperature', insolation: 'Starlight', albedo: 'Albedo', ocean: 'Ocean cover' }[k] ?? k} q={q} />
            ))}
            {plan.greenhouse > 0 && !result.planet.atmosphere && (
              <p className="tf-warn" data-testid="tf-warn-needs-air">
                ⚠ Greenhouse gases need an atmosphere to hold them. Tick “Build an atmosphere” first.
              </p>
            )}
            {result.warnings.map((w) => (
              <p key={w.id} className="tf-warn" data-testid={`tf-warn-${w.id}`}>
                ⚠ {w.text}
              </p>
            ))}
            <h4>Origin-of-life conditions</h4>
            {after.map((h, i) => {
              const ok = h.conditions.every((c) => c.met);
              const was = before[i].conditions.every((c) => c.met);
              return (
                <div key={h.id} className={`tf-hyp ${ok ? 'ok' : ''}`}>
                  <strong>
                    {ok ? '✓' : '○'} {h.name}
                    {ok && !was && <span className="tf-new"> new</span>}
                  </strong>
                  <span>
                    {h.conditions.map((c) => (
                      <span key={c.label} className={c.met ? 'c-met' : 'c-miss'} title={c.detail}>
                        {c.label}
                      </span>
                    ))}
                  </span>
                </div>
              );
            })}
            {met.length > 0 && (
              <p className="muted small">
                If life takes hold here, expect {vegetationDescription(system.star.teff)} (Kiang et al. 2007, a prediction).
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
