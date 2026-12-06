import { useEffect, useMemo } from 'react';
import { tip } from '../state/tips.ts';
import { quantity, formatNumber } from '@genesis/core';
import {
  advanceDeepTime, eraOf, faunaFor, floraFor, flyerLimit, hasMilestone, landAnimalLimit, largestOrganism, MILESTONES, startDeepTime, treeHeightLimit,
  type DeepTimeState, type MilestoneId,
} from '@genesis/biology';
import type { Planet } from '@genesis/planetary';
import { eventId } from '@genesis/campaign';
import { useGenesis } from '../state/store.ts';
import { deepTimeWorld, isLiving, useWorlds, worldKey } from '../state/worlds.ts';
import { track } from '../state/campaign.ts';
import { audio } from '../audio/AudioEngine.ts';
import { QuantityRow, KindBadge } from './QuantityRow.tsx';

/** Human-friendly mass: grams below 1 kg, tonnes above 1000 kg. */
export function formatMass(kg: number): string {
  if (kg < 1e-3) return `${kg.toExponential(0)} kg`;
  if (kg < 1) return `${formatNumber(kg * 1000, 2)} g`;
  if (kg < 1000) return `${formatNumber(kg, 3)} kg`;
  return `${formatNumber(kg / 1000, 3)} t`;
}

export function DeepTimePanel({ planet }: { planet: Planet }) {
  const system = useGenesis((s) => s.system)!;
  const worlds = useWorlds((s) => s.worlds);
  const setDeep = useWorlds((s) => s.setDeep);
  const world = useMemo(() => deepTimeWorld(planet), [planet]);
  const living = isLiving(planet.name, worlds);
  const saved = worlds[worldKey(planet.name)]?.deep;
  const state = saved ?? startDeepTime(world);
  useEffect(() => {
    if (living) tip('deep');
  }, [living]);

  const run = (myr: number, untilNext = false) => {
    let s: DeepTimeState = state;
    const before = s.milestones.length;
    if (untilNext) {
      for (let spent = 0; spent < 3000 && s.milestones.length === before; spent += 50) s = advanceDeepTime(s, world, 50);
    } else s = advanceDeepTime(s, world, myr);
    setDeep(planet.name, s);
    const fresh = s.milestones.slice(before);
    if (fresh.length) audio.cue('discovery');
    void track({
      type: 'deep-time', id: eventId.deepTime(system.star.name, planet.name), system: system.star.name, planet: planet.name,
      milestones: s.milestones.map((m) => m.id), myr: s.myr, oxygen: s.oxygen,
    });
  };

  const era = eraOf(state);
  const flora = floraFor(state, world);
  const fauna = faunaFor(state, world);
  const reached = new Map(state.milestones.map((m) => [m.id, m.myr]));

  return (
    <section className="card deep" data-testid="deep-time">
      <div className="deep-head">
        <div>
          <h2>Deep time</h2>
          <div className="deep-era" data-testid="deep-era">
            {era.title} <span className="muted mono">· {formatNumber(state.myr, 4)} million years after life began</span>
          </div>
        </div>
        {living && (
          <div className="deep-buttons">
            <button className="ghost" data-testid="deep-100" onClick={() => run(100)}>+100 Myr</button>
            <button className="ghost" data-testid="deep-500" onClick={() => run(500)}>+500 Myr</button>
            <button className="primary" data-testid="deep-next" onClick={() => run(0, true)} title="Run until the next major transition, up to 3 billion years">
              Run to the next change
            </button>
            {saved && (
              <button className="ghost small" data-testid="deep-reset" onClick={() => setDeep(planet.name, null)}>
                Restart deep time
              </button>
            )}
          </div>
        )}
      </div>
      {!living ? (
        <p className="muted" data-testid="deep-locked">
          Keep this biosphere alive for 200 time steps first. Deep time then runs it forward millions of years at a time.
        </p>
      ) : (
        <div className="deep-grid">
          <div>
            <h3>Major transitions</h3>
            <ol className="milestones">
              {MILESTONES.map((m) => {
                const at = reached.get(m.id as MilestoneId);
                return (
                  <li key={m.id} className={at != null ? 'done' : ''} data-testid={`ms-${m.id}`}>
                    <strong>{m.title}</strong>
                    <span className="mono muted">{at != null ? `${formatNumber(at, 4)} Myr` : 'not yet'}</span>
                    {at != null && <p className="small">{m.summary}</p>}
                  </li>
                );
              })}
            </ol>
            <p className="muted small">On Earth these took about 4 billion years in total. Each world takes its own path: some never get past microbes.</p>
          </div>
          <div>
            <h3>Oxygen in the air</h3>
            <OxygenChart state={state} />
            <QuantityRow label="Oxygen (Earth today = 1)" q={quantity(state.oxygen, '× Earth', 'approximation', 'biology.deeptime', { note: 'One-box model: sinks first, then a steady state set by productivity.' })} />
            <h3>What this world allows</h3>
            <QuantityRow label="Tallest possible tree" q={quantity(treeHeightLimit(world), 'm', 'approximation', 'biology.deeptime', { note: 'Water transport (∝ 1/g) or buckling (∝ g^-1/3), whichever is tighter. Earth: about 120 m.' })} />
            <QuantityRow label="Largest possible land animal" q={quantity(landAnimalLimit(world, state.oxygen) / 1000, 't', 'approximation', 'biology.deeptime', { note: 'Square–cube law (∝ g^-3) and oxygen. Earth: about 70 t.' })} />
            <QuantityRow label="Largest possible flyer" q={quantity(flyerLimit(world), 'kg', 'approximation', 'biology.deeptime', { note: 'Grows with air density, falls fast with gravity. Earth: about 250 kg.' })} />
            <QuantityRow label="Largest organism now" q={quantity(largestOrganism(state, world), 'kg', 'approximation', 'biology.deeptime')} />
            {flora.cover > 0 && <QuantityRow label="Land covered by plants" q={quantity(flora.cover * 100, '%', 'approximation', 'biology.deeptime')} />}
            {fauna.length > 0 && (
              <>
                <h3>Animals on land</h3>
                <ul className="fauna-list" data-testid="fauna">
                  {fauna.map((c) => (
                    <li key={c.id}>
                      <span className="dot" style={{ background: `hsl(${Math.round(c.hue * 360)} 55% 55%)` }} />
                      {c.name} <span className="muted small">· {c.plan === 'flyer' ? 'flyer' : c.diet} · {formatMass(c.mass)} · {formatNumber(c.length, 2)} m</span>
                    </li>
                  ))}
                </ul>
                <p className="muted small">
                  <KindBadge kind="fictional" /> Names, shapes and colours are invented. Sizes obey the limits above. Land on this world to meet them.
                </p>
              </>
            )}
            {hasMilestone(state, 'land-plants') && !world.liquidWater && <p className="muted small">The surface water is frozen or boiling now, so the land is bare.</p>}
          </div>
        </div>
      )}
    </section>
  );
}

function OxygenChart({ state }: { state: DeepTimeState }) {
  const W = 320;
  const H = 90;
  const pts = state.history;
  const maxT = Math.max(100, state.myr);
  // Log scale from 1e-5 to 2 PAL.
  const y = (o: number) => H - ((Math.log10(Math.max(1e-5, o)) + 5) / (Math.log10(2) + 5)) * H;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((p.myr / maxT) * W).toFixed(1)},${y(p.oxygen).toFixed(1)}`).join(' ');
  return (
    <svg className="o2-chart" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} aria-label="Oxygen over time">
      <line x1={0} x2={W} y1={y(1)} y2={y(1)} className="o2-ref" />
      <text x={4} y={y(1) - 3} className="o2-label">Earth today</text>
      <path d={d} className="o2-line" />
    </svg>
  );
}
