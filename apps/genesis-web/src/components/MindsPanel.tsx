import { useMemo } from 'react';
import { formatNumber, quantity } from '@genesis/core';
import {
  advanceDeepTime, BLOCK_TEXT, BRAIN_OXYGEN, FIRE_OXYGEN, humanityStart, MIND_STAGES, mindTimeline, startDeepTime, type DeepTimeState, type MindBlock,
} from '@genesis/biology';
import type { Planet } from '@genesis/planetary';
import { deepTimeWorld, isLiving, useWorlds, worldKey } from '../state/worlds.ts';
import { audio } from '../audio/AudioEngine.ts';
import { KindBadge, QuantityRow } from './QuantityRow.tsx';
import { formatAge, openCodex } from './LineageCodex.tsx';

/** Blocks that more time cannot lift: the world itself lacks land or air. */
const PERMANENT: readonly MindBlock[] = ['no-land', 'no-air'];

/** Human-friendly duration from millions of years. */
function formatSpan(myr: number): string {
  if (myr >= 1) return `${formatNumber(myr, 4)} million years`;
  if (myr >= 0.001) return `${Math.round(myr * 1000).toLocaleString('en')} thousand years`;
  return `${Math.max(1, Math.round(myr * 1e6)).toLocaleString('en')} years`;
}

export function MindsPanel({ planet }: { planet: Planet }) {
  const worlds = useWorlds((s) => s.worlds);
  const setDeep = useWorlds((s) => s.setDeep);
  const world = useMemo(() => deepTimeWorld(planet), [planet]);
  const living = isLiving(planet.name, worlds);
  const state = worlds[worldKey(planet.name)]?.deep ?? startDeepTime(world);
  const tl = mindTimeline(state, world);
  const human = humanityStart(tl);
  const reached = new Map(tl.reached.map((e) => [e.id, e.myr]));

  /** Run deep time until the minds timeline moves on, up to 5 billion years. */
  const runToNext = () => {
    let s: DeepTimeState = state;
    const before = mindTimeline(s, world).reached.length;
    for (let spent = 0; spent < 5000; spent += 25) {
      s = advanceDeepTime(s, world, 25);
      const tl2 = mindTimeline(s, world);
      if (tl2.reached.length > before || tl2.blocked.some((b) => PERMANENT.includes(b))) break;
    }
    setDeep(planet.name, s);
    if (mindTimeline(s, world).reached.length > before) audio.cue('discovery');
  };

  return (
    <section className="card deep minds" data-testid="minds">
      <div className="deep-head">
        <div>
          <h2>Rise of minds</h2>
          <div className="deep-era" data-testid="minds-status">
            {human != null
              ? `Thinking beings arose ${formatSpan(human)} after life began`
              : tl.aquatic
                ? 'Clever swimmers, but no fire'
                : tl.reached.length
                  ? MIND_STAGES[tl.reached.length - 1].title
                  : 'No minds yet'}
          </div>
        </div>
        <div className="deep-buttons">
          {living && tl.next && !tl.blocked.some((b) => PERMANENT.includes(b)) && (
            <button className="primary" data-testid="minds-next" onClick={runToNext} title="Run deep time until the next step toward intelligence, up to 5 billion years">
              Run to the next step
            </button>
          )}
          <button className="ghost" data-testid="open-codex" onClick={() => openCodex('humans')}>
            Earth's family trees
          </button>
        </div>
      </div>
      <div className="deep-grid">
        <div>
          <ol className="milestones" data-testid="mind-stages">
            {MIND_STAGES.map((m, i) => {
              const at = reached.get(m.id);
              const prev = i > 0 ? reached.get(MIND_STAGES[i - 1].id) : undefined;
              return (
                <li key={m.id} className={at != null ? 'done' : ''} data-testid={`mind-${m.id}`}>
                  <strong>{m.title}</strong>
                  <span className="mono muted" title={at != null ? `${formatNumber(at, 7)} Myr after life began` : undefined}>
                    {at == null ? 'not yet' : prev == null ? `${formatNumber(at, 4)} Myr` : `+${formatSpan(at - prev)}`}
                  </span>
                  <p className="small">
                    {at != null ? `${m.summary} ` : ''}
                    <span className="muted">Earth: {m.earth}{m.earth.includes(' ago') ? '' : `, ${formatAge(m.earthMa)}`}.</span>
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
        <div>
          {tl.blocked.length > 0 && (
            <div className="minds-block" data-testid="minds-blocked">
              <strong>What stands in the way</strong>
              <ul className="small">
                {tl.blocked.map((b) => (
                  <li key={b}>{BLOCK_TEXT[b]}</li>
                ))}
              </ul>
            </div>
          )}
          <h3>What intelligence needs here</h3>
          <QuantityRow label="Oxygen now (Earth = 1)" q={quantity(state.oxygen, '× Earth', 'approximation', 'biology.deeptime')} />
          <QuantityRow
            label="Oxygen for big brains"
            q={quantity(BRAIN_OXYGEN, '× Earth', 'approximation', 'biology.sapience', { note: 'The human brain uses about a fifth of the body\'s resting energy; large brains need oxygen-rich air.' })}
          />
          <QuantityRow
            label="Oxygen for fire"
            q={quantity(FIRE_OXYGEN, '× Earth', 'measured', 'biology.sapience', { note: 'Flames do not spread below about 15% oxygen (Belcher & McElwain 2008, Science 321, 1197).' })}
            digits={2}
          />
          <QuantityRow label="Dry land" q={quantity(world.landFraction * 100, '%', 'approximation', 'planetary.surface', { note: 'Upright walking, fire and smelting need dry land.' })} digits={2} />
          <p className="muted small">
            <KindBadge kind="fictional" /> Once a step is possible, the time it takes copies the gap Earth took. Earth is the only example we have, so nobody knows how likely
            intelligence really is: another world could be much faster, or never get there. The physical limits above are real.
          </p>
          <p className="muted small">On Earth, our own species appeared about 4 billion years after life began, and only 315,000 years ago.</p>
        </div>
      </div>
    </section>
  );
}
