import { useState } from 'react';
import { GYR, JULIAN_YEAR, formatSeconds, formatNumber } from '@genesis/core';
import { useGenesis } from '../state/store.ts';
import { simulation } from '../sim/client.ts';

const LOG_SPEEDS = [
  { label: '×1.005 / tick', rate: Math.log(1.005) },
  { label: '×1.02 / tick', rate: Math.log(1.02) },
  { label: '×1.1 / tick', rate: Math.log(1.1) },
];
const LINEAR_SPEEDS = [
  { label: '1 Myr / tick', rate: 1e-3 * GYR },
  { label: '10 Myr / tick', rate: 1e-2 * GYR },
  { label: '100 Myr / tick', rate: 1e-1 * GYR },
];

/** Cosmic timeline on a logarithmic time axis with epoch markers from the event history. */
export function Timeline() {
  const view = useGenesis((s) => s.view);
  const journal = useGenesis((s) => s.journal);
  const playing = useGenesis((s) => s.playing);
  const [drag, setDrag] = useState<number | null>(null);
  if (!view) return null;
  const [t0, t1] = view.timeBounds;
  const lo = Math.log10(t0);
  const hi = Math.log10(Math.min(t1, 150 * GYR));
  const pos = drag ?? Math.log10(view.timeSeconds);
  const pct = (t: number) => ((Math.log10(t) - lo) / (hi - lo)) * 100;
  const cosmo = view.observables.cosmology;
  const speeds = view.rateMode === 'logarithmic' ? LOG_SPEEDS : LINEAR_SPEEDS;
  const epochEvents = journal.filter((e) => e.type.startsWith('cosmology.') || e.type.startsWith('structure.'));

  return (
    <div className="timeline">
      <button
        data-testid="play-toggle"
        className="play"
        disabled={view.ended}
        onClick={() => (playing ? simulation.pause() : simulation.play())}
        title={playing ? 'Pause' : 'Play'}
      >
        {playing ? '❚❚' : '▶'}
      </button>
      <div className="readout" data-testid="time-readout">
        <strong>{formatSeconds(view.timeSeconds)}</strong>
        <span>
          z = {formatNumber(cosmo.redshift.value, 4)} · T = {formatNumber(cosmo.temperature.value, 4)} K
        </span>
      </div>
      <div className="track">
        <div className="markers">
          {epochEvents.map((e) => (
            <span key={e.id} className="marker" style={{ left: `${pct(e.time)}%` }} title={`${e.title} — ${formatSeconds(e.time)}`} />
          ))}
        </div>
        <input
          aria-label="Cosmic time"
          type="range"
          min={lo}
          max={hi}
          step={(hi - lo) / 2000}
          value={pos}
          onChange={(e) => setDrag(Number(e.target.value))}
          onPointerUp={() => {
            if (drag !== null) simulation.seek(Math.pow(10, drag));
            setDrag(null);
          }}
          onKeyUp={() => {
            if (drag !== null) simulation.seek(Math.pow(10, drag));
            setDrag(null);
          }}
        />
        <div className="ticks">
          {[
            { t: JULIAN_YEAR * 1e3, label: '1 kyr' },
            { t: JULIAN_YEAR * 1e6, label: '1 Myr' },
            { t: GYR, label: '1 Gyr' },
            { t: 10 * GYR, label: '10 Gyr' },
          ]
            .filter((m) => m.t > t0 && Math.log10(m.t) < hi)
            .map((m) => (
              <span key={m.label} style={{ left: `${pct(m.t)}%` }}>
                {m.label}
              </span>
            ))}
        </div>
        {drag !== null && <div className="drag-hint">Release to jump to {formatSeconds(Math.pow(10, drag))}</div>}
      </div>
      <div className="speed">
        <select
          aria-label="Time axis"
          value={view.rateMode}
          onChange={(e) => {
            const mode = e.target.value as 'linear' | 'logarithmic';
            simulation.setRate((mode === 'logarithmic' ? LOG_SPEEDS : LINEAR_SPEEDS)[1].rate, mode);
          }}
        >
          <option value="logarithmic">Log time</option>
          <option value="linear">Linear time</option>
        </select>
        <select aria-label="Speed" value={speeds.find((s) => Math.abs(s.rate - view.rate) < 1e-9 * Math.max(1, s.rate))?.rate ?? ''} onChange={(e) => simulation.setRate(Number(e.target.value), view.rateMode)}>
          {speeds.map((s) => (
            <option key={s.label} value={s.rate}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
