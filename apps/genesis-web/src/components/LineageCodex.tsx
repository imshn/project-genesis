import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { formatNumber, quantity } from '@genesis/core';
import { aliveAt, earthCalendar, LINEAGES, LINEAGE_SOURCES, type Lineage, type LineageSpecies, type Relation } from '@genesis/biology';
import { audio } from '../audio/AudioEngine.ts';
import { MEDIA, useMedia } from '../media.ts';
import { KindBadge, QuantityRow } from './QuantityRow.tsx';
import { Silhouette } from './Silhouette.tsx';

export const useCodex = create<{ open: Lineage['id'] | null; setOpen(id: Lineage['id'] | null): void }>((set) => ({
  open: null,
  setOpen: (open) => set({ open }),
}));

export function openCodex(id: Lineage['id'] = 'humans') {
  audio.cue('open');
  useCodex.getState().setOpen(id);
}

const RELATION_TEXT: Record<Relation, string> = {
  mainline: 'On or near our line',
  'side-branch': 'Cousin (side branch)',
  debated: 'Place in the tree debated',
  living: 'Alive today',
};

/** Human-friendly age from millions of years ago. */
export function formatAge(ma: number): string {
  if (ma === 0) return 'today';
  if (ma >= 1000) return `${formatNumber(ma / 1000, 3)} billion years ago`;
  if (ma >= 1) return `${formatNumber(ma, 3)} million years ago`;
  if (ma >= 0.001) return `${Math.round(ma * 1000).toLocaleString('en')} thousand years ago`;
  return `${Math.round(ma * 1e6).toLocaleString('en')} years ago`;
}

const range = (s: LineageSpecies) => (s.fromMa === s.toMa ? formatAge(s.fromMa) : `${formatAge(s.fromMa)} to ${formatAge(s.toMa)}`);

export function LineageCodex() {
  const open = useCodex((s) => s.open);
  const setOpen = useCodex((s) => s.setOpen);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  if (!open) return null;
  const close = () => {
    audio.cue('close');
    setOpen(null);
  };
  const l = LINEAGES.find((x) => x.id === open)!;
  return (
    <div className="mission-backdrop" onClick={close}>
      <div className="mission-log card codex" data-testid="codex" onClick={(e) => e.stopPropagation()}>
        <div className="ml-head">
          <h2>Earth's family trees</h2>
          <button className="ghost" onClick={close} data-testid="codex-close">
            Close
          </button>
        </div>
        <div className="tabs">
          {LINEAGES.map((x) => (
            <button key={x.id} className={`tab ${x.id === open ? 'active' : ''}`} onClick={() => setOpen(x.id)} data-testid={`codex-tab-${x.id}`}>
              {x.title}
            </button>
          ))}
        </div>
        <div className="ml-body">
          <LineageView key={l.id} l={l} />
        </div>
      </div>
    </div>
  );
}

function LineageView({ l }: { l: Lineage }) {
  const sorted = useMemo(() => [...l.species].sort((a, b) => b.fromMa - a.fromMa), [l]);
  const [sel, setSel] = useState<string>((sorted.find((s) => s.relation === 'living') ?? sorted[sorted.length - 1]).id);
  const species = l.species.find((s) => s.id === sel) ?? sorted[0];
  const maxMa = Math.max(...l.species.map((s) => s.fromMa)) * 1.04;
  const [at, setAt] = useState(l.id === 'humans' ? 0.1 : maxMa / 2);
  const alive = aliveAt(l, at);
  const firstLiving = sorted.find((s) => s.relation === 'living');
  const cal = firstLiving ? earthCalendar(firstLiving.fromMa) : null;
  const steps = sorted.filter((s) => s.relation === 'mainline' || s.relation === 'living');
  return (
    <div className="lineage" data-testid={`lineage-${l.id}`}>
      <p className="muted">{l.blurb}</p>
      {l.id === 'humans' && (
        <div className="lineage-steps" data-testid="lineage-steps">
          {steps.map((s) => (
            <button key={s.id} className={`step ${s.id === sel ? 'active' : ''}`} onClick={() => setSel(s.id)} title={s.name}>
              <Silhouette s={s} size={84} />
              <span className="small">{s.common ?? s.name.split(' ').slice(-1)[0]}</span>
              <span className="mono muted tiny">{formatNumber(s.fromMa, 2)} Ma</span>
            </button>
          ))}
        </div>
      )}
      {l.id === 'humans' && (
        <p className="muted small">
          This row shows only the species usually placed on or near our own line, oldest first. It is a simplification: the real tree is a bush, and most
          branches below are cousins that died out.
        </p>
      )}
      <TimeBars l={l} sorted={sorted} sel={species.id} onSel={setSel} maxMa={maxMa} at={at} />
      <div className="lb-legend small">
        {(Object.keys(RELATION_TEXT) as Relation[]).map((r) => (
          <span key={r} className={`rel-${r}`}>
            <i /> {RELATION_TEXT[r]}
          </span>
        ))}
        <span className="muted">· Bars span the oldest to the youngest fossil found. Click one for details.</span>
      </div>
      <label className="set-row lineage-scrub">
        <span>Who was alive</span>
        <input type="range" min={0} max={1} step={0.001} value={scale(at, maxMa)} onChange={(e) => setAt(unscale(Number(e.target.value), maxMa))} data-testid="lineage-scrub" />
        <span className="mono muted">{formatAge(at)}</span>
      </label>
      <p className="small" data-testid="lineage-alive">
        {alive.length ? alive.map((s) => s.common ?? s.name).join(' · ') : 'No fossils of this group from this time.'}
        {l.id === 'humans' && alive.length > 1 && <span className="muted"> ({alive.length} kinds of human at once)</span>}
      </p>
      <SpeciesCard s={species} />
      {l.events && (
        <>
          <h3>Firsts known from artefacts</h3>
          <ul className="journal">
            {l.events.map((e) => (
              <li key={e.title}>
                <strong>{e.title}</strong> <span className="mono muted small">{formatAge(e.ma)}</span>
                <div className="small">{e.detail} <Sources ids={e.sources} /></div>
              </li>
            ))}
          </ul>
        </>
      )}
      {cal && firstLiving && (
        <p className="muted small" data-testid="lineage-calendar">
          <KindBadge kind="established" /> If all {formatNumber(4540, 4)} million years of Earth's history were squeezed into one year, {firstLiving.common ?? firstLiving.name} would appear on{' '}
          <strong>{cal.month}</strong> at <strong className="mono">{cal.time}</strong>.
        </p>
      )}
    </div>
  );
}

/** Square-root time axis, so the crowded recent past gets more room. */
const scale = (ma: number, max: number) => 1 - Math.sqrt(Math.max(0, ma) / max);
const unscale = (x: number, max: number) => (1 - x) ** 2 * max;

function TimeBars({ l, sorted, sel, onSel, maxMa, at }: { l: Lineage; sorted: LineageSpecies[]; sel: string; onSel(id: string): void; maxMa: number; at: number }) {
  const W = 640;
  const row = 15;
  const left = 170;
  const H = sorted.length * row + 22;
  const x = (ma: number) => left + scale(ma, maxMa) * (W - left - 8);
  const ticks = l.id === 'long-line' ? [4000, 2000, 1000, 500, 200, 50, 0] : l.id === 'humans' ? [7, 5, 3, 2, 1, 0.5, 0.1, 0] : [maxMa * 0.9, maxMa / 2, maxMa / 5, maxMa / 20, 0];
  return (
    <svg className="lineage-bars" viewBox={`0 0 ${W} ${H}`} width="100%" data-testid="lineage-bars">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={0} y2={H - 16} className="lb-grid" />
          <text x={x(t)} y={H - 4} className="lb-tick" textAnchor="middle">
            {t === 0 ? 'now' : t >= 1 ? `${formatNumber(t, 2)} Ma` : `${Math.round(t * 1000)} ka`}
          </text>
        </g>
      ))}
      <line x1={x(at)} x2={x(at)} y1={0} y2={H - 16} className="lb-now" />
      {sorted.map((s, i) => {
        const y = i * row + 2;
        const x0 = x(s.fromMa);
        const x1 = Math.max(x0 + 4, x(s.toMa));
        return (
          <g key={s.id} className={`lb-row rel-${s.relation} ${s.id === sel ? 'sel' : ''}`} onClick={() => onSel(s.id)} data-testid={`lb-${s.id}`}>
            <text x={left - 6} y={y + 10} textAnchor="end" className="lb-name">
              {s.name.split(' (')[0].replace('Australopithecus', 'Au.').replace('Paranthropus', 'P.').replace('Ardipithecus', 'Ar.')}
            </text>
            <rect className="lb-hit" x={0} y={y} width={W} height={row} />
            <rect className="lb-bar" x={x0} y={y + 2} width={x1 - x0} height={row - 5} rx={3} />
          </g>
        );
      })}
    </svg>
  );
}

function SpeciesCard({ s }: { s: LineageSpecies }) {
  const art = useMedia(MEDIA.species(s.id));
  const mid = (s.fromMa + s.toMa) / 2;
  return (
    <div className="species-card" data-testid="species-card">
      <div className="sc-art">{art ? <img src={art} alt={s.name} /> : <Silhouette s={s} size={120} />}</div>
      <div>
        <h3>
          {s.name} {s.common && <span className="muted">· {s.common}</span>}
        </h3>
        <div className={`rel-tag rel-${s.relation}`}>{RELATION_TEXT[s.relation]}</div>
        <QuantityRow label="Lived" q={quantity(mid, 'Ma', 'measured', 'biology.lineage', { note: range(s) })} digits={3} />
        <p className="small mono muted">{range(s)}</p>
        {s.brainCc && (
          <QuantityRow
            label={s.brainCc[0] === s.brainCc[1] ? 'Brain volume' : `Brain volume (${s.brainCc[0]}–${s.brainCc[1]})`}
            q={quantity((s.brainCc[0] + s.brainCc[1]) / 2, 'cm³', 'measured', 'biology.lineage', { note: 'Range across known skulls. A chimpanzee: about 400 cm³.' })}
          />
        )}
        {s.sizeM && <QuantityRow label={s.plan === 'hominin' ? 'Typical height' : 'Typical length'} q={quantity(s.sizeM, 'm', 'measured', 'biology.lineage')} digits={2} />}
        <p className="small">
          <strong>Where:</strong> {s.where}
        </p>
        <ul className="small traits">
          {s.traits.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        {s.debate && <p className="small debate">Open question: {s.debate}</p>}
        <p className="small">
          Sources: <Sources ids={s.sources} />
        </p>
      </div>
    </div>
  );
}

function Sources({ ids }: { ids: readonly (keyof typeof LINEAGE_SOURCES)[] }) {
  return (
    <>
      {ids.map((id, i) => {
        const src = LINEAGE_SOURCES[id];
        return (
          <span key={id}>
            {i > 0 && ', '}
            <a href={src.url} target="_blank" rel="noreferrer" title={src.text}>
              {src.text.split(/[,:.]/)[0]}
            </a>
          </span>
        );
      })}
    </>
  );
}
