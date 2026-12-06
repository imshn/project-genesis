import { useEffect, useMemo, useRef, useState } from 'react';
import { primordialAbundances } from '@genesis/astrophysics';
import { EarlyUniverse, PLANCK_TIME, type EarlyState, type Epoch } from '@genesis/cosmology';
import { useGenesis } from '../state/store.ts';
import { BigBangRenderer } from '../render/BigBangRenderer.ts';
import { audio } from '../audio/AudioEngine.ts';

/** Story pacing: wall-clock seconds → log10 cosmic time, piecewise linear through each epoch. */
/** Story seconds at which the hot Big Bang begins, and how long its blast plays. */
const BLAST_START = 17;
const BLAST_LENGTH = 7;

function buildKnots(eu: EarlyUniverse): Array<[number, number]> {
  const L = Math.log10;
  const e = (id: string) => eu.epochs.find((x) => x.id === id)!.from;
  return [
    [0, L(PLANCK_TIME) - 0.3],
    [7, e('inflation')],
    // inflation is exponential growth in linear time, so pace it linearly in t
    ...Array.from({ length: 10 }, (_, i): [number, number] => [7 + (i + 1), L(eu.tInflationStart + ((i + 1) / 10) * (eu.tInflationEnd - eu.tInflationStart))]),
    // the blast: hold near the end of inflation for a few seconds so it can be seen and heard
    [BLAST_START + BLAST_LENGTH, L(eu.tInflationEnd) + 0.5],
    [29, -14],
    [34, e('electroweak') + 1.5],
    [42, -3.3],
    [49, e('annihilation') + 0.4],
    [60, L(eu.tBBN) + 0.9],
    [67, 12.3],
    [79, L(eu.tStar) + 0.25],
    [87, eu.span[1]],
  ];
}

function storyToLog(knots: Array<[number, number]>, s: number): number {
  if (s <= knots[0]![0]) return knots[0]![1];
  for (let i = 1; i < knots.length; i++) {
    const [s1, l1] = knots[i]!;
    const [s0, l0] = knots[i - 1]!;
    if (s <= s1) return l0 + ((s - s0) / (s1 - s0)) * (l1 - l0);
  }
  return knots[knots.length - 1]![1];
}

const YEAR = 3.15576e7;
const LY = 9.4607e15;

export function formatTime(t: number): string {
  if (t < 1e-3) {
    const e = Math.floor(Math.log10(t));
    return `${(t / 10 ** e).toFixed(1)} × 10${sup(e)} s`;
  }
  if (t < 1) return `${(t * 1000).toPrecision(3)} ms`;
  if (t < 120) return `${t.toPrecision(3)} s`;
  if (t < 7200) return `${(t / 60).toPrecision(3)} minutes`;
  if (t < 2 * 86400) return `${(t / 3600).toPrecision(3)} hours`;
  if (t < YEAR) return `${(t / 86400).toPrecision(3)} days`;
  return `${Math.round(t / YEAR).toLocaleString()} years`;
}

function sup(n: number): string {
  const m: Record<string, string> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  return String(n).split('').map((c) => m[c] ?? c).join('');
}

function sci(x: number, unit: string): string {
  if (!Number.isFinite(x)) return '—';
  const e = Math.floor(Math.log10(x));
  if (e >= -2 && e < 6) return `${Number(x.toPrecision(3)).toLocaleString('en-US', { maximumSignificantDigits: 3 })} ${unit}`;
  return `${(x / 10 ** e).toFixed(1)} × 10${sup(e)} ${unit}`;
}

function sizeComparison(r: number): string {
  const d = 2 * r;
  if (d < 1.7e-15) return `${sci(1.7e-15 / d, '').trim()} times smaller than a proton`;
  if (d < 1e-10) return 'between a proton and an atom';
  if (d < 1e-6) return 'smaller than a bacterium';
  if (d < 0.05) return 'smaller than a marble';
  if (d < 0.5) return 'about the size of a grapefruit';
  if (d < 200) return 'about the size of a building';
  if (d < 1.3e7) return 'smaller than the Earth';
  if (d < 1.4e9) return 'smaller than the Sun';
  if (d < 9e12) return 'about the size of the Solar System';
  if (d < 0.5 * LY) return 'bigger than the Solar System';
  return `${sci(d / LY, 'light-years')} across`;
}

function densityComparison(rho: number): string {
  if (rho > 2.3e17) return `${sci(rho / 2.3e17, '×').replace(' ×', '×')} an atomic nucleus`;
  if (rho > 1000) return `${sci(rho / 1000, '×').replace(' ×', '×')} water`;
  if (rho > 1.2) return `${sci(rho / 1.2, '×').replace(' ×', '×')} air`;
  return `${sci(1.2 / rho, '×').replace(' ×', '×')} thinner than air`;
}

function lightBand(lambda: number): string {
  if (!Number.isFinite(lambda)) return 'no light yet';
  if (lambda < 1e-11) return 'gamma rays';
  if (lambda < 1e-8) return 'X-rays';
  if (lambda < 3.8e-7) return 'ultraviolet';
  if (lambda < 7.5e-7) return 'visible light';
  if (lambda < 1e-3) return 'infrared';
  return 'microwaves';
}

function energyText(ev: number): string {
  if (ev >= 1e9) return `${sci(ev / 1e9, 'GeV')}${ev > 1.36e13 ? ` (${sci(ev / 1.36e13, '×')} the LHC)`.replace(' ×', '×') : ''}`;
  if (ev >= 1e6) return sci(ev / 1e6, 'MeV');
  if (ev >= 1e3) return sci(ev / 1e3, 'keV');
  return sci(ev, 'eV');
}

const KIND_LABEL: Record<Epoch['kind'], { text: string; cls: string; title: string }> = {
  speculative: { text: 'unknown physics', cls: 'kind-placeholder', title: 'No tested theory describes this stage. What is drawn is a guess.' },
  assumed: { text: 'theory, energy assumed', cls: 'kind-approximation', title: 'Supported by observations, but the energy scale is assumed (10¹⁶ GeV).' },
  established: { text: 'tested physics', cls: 'kind-established', title: 'Standard Model physics, checked against colliders, element abundances or the CMB.' },
};

function contents(s: EarlyState): string {
  if (s.inflation < 1) return s.inflation <= 0 ? 'Unknown' : 'Only the inflaton field: no particles yet';
  const T = s.temperature;
  if (T > 1.6e15) return 'Massless quarks, gluons, leptons, Higgs and their antiparticles';
  if (s.confinement < 0.5) return 'Quark–gluon plasma, leptons, photons';
  if (s.antiquarks > 0.5) return 'Protons, neutrons and antinucleons annihilating';
  if (s.positrons > 0.5) return 'Protons, neutrons, electrons, positrons, neutrinos, photons';
  if (s.helium < 0.01) return 'Free protons and neutrons, electrons, photons';
  if (s.transparency < 0.5) return 'Hydrogen and helium nuclei in a sea of electrons and light';
  return 'Neutral hydrogen and helium atoms; free-flying light';
}

export function BigBangView() {
  const config = useGenesis((s) => s.config);
  const draft = useGenesis((s) => s.draftConfig);
  const progress = useGenesis((s) => s.progress);
  const set = useGenesis((s) => s.set);
  const params = (config ?? draft).cosmology;
  const seed = (config ?? draft).seed;
  const eu = useMemo(() => {
    const h = params.h0 / 100;
    return new EarlyUniverse(params, { heliumFraction: primordialAbundances(params.omegaB * h * h, params.nEff).heliumMassFraction });
  }, [params]);
  const knots = useMemo(() => buildKnots(eu), [eu]);
  const total = knots[knots.length - 1]![0];
  const glRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const story = useRef(0);
  const shake = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(true);
  const playingRef = useRef(true);
  playingRef.current = playing;
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  speedRef.current = speed;
  const [shown, setShown] = useState<{ s: EarlyState; story: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = !!config && !progress;

  useEffect(() => {
    if (!glRef.current || !fxRef.current) return;
    let r: BigBangRenderer;
    try {
      r = new BigBangRenderer(glRef.current, fxRef.current, eu, seed, params.ns);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    const fit = () => r.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
    fit();
    window.addEventListener('resize', fit);
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    let lastEpoch = '';
    let lastLt = -100;
    const flashAt = Math.log10(eu.tInflationEnd);
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playingRef.current) story.current = Math.min(total, story.current + dt * speedRef.current);
      const lt = storyToLog(knots, story.current);
      const s = eu.at(10 ** lt);
      // the flash of reheating: the hot Big Bang begins
      if (lastLt < flashAt && lt >= flashAt && playingRef.current) {
        audio.cue('bang');
        shake.current = 1;
      }
      lastLt = lt;
      const flash = lt >= flashAt ? Math.max(0, 1 - (story.current - BLAST_START) / 1.2) : 0;
      // blast progress, 0 → 1 over the blast, then held; expansion keeps going for the rest of the story
      const blast = lt >= flashAt ? Math.min(1, (story.current - BLAST_START) / BLAST_LENGTH) : -1;
      const expansion = Math.max(0, story.current - BLAST_START);
      if (wrapRef.current) {
        shake.current = Math.max(0, shake.current - dt * 0.45);
        const k = shake.current ** 2 * 14;
        wrapRef.current.style.transform = k > 0.1 ? `translate(${(Math.random() - 0.5) * k}px, ${(Math.random() - 0.5) * k}px)` : '';
      }
      if (s.epoch.id !== lastEpoch) {
        if (lastEpoch) audio.cue('whoosh');
        lastEpoch = s.epoch.id;
      }
      r.draw(s, dt, flash, blast, expansion);
      if (now - lastUi > 90) {
        lastUi = now;
        setShown({ s, story: story.current });
      }
      if (story.current >= total && playingRef.current) setPlaying(false);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', fit);
      r.dispose();
    };
  }, [eu, knots, total, seed, params.ns]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === 'ArrowRight') story.current = Math.min(total, story.current + 3);
      else if (e.code === 'ArrowLeft') story.current = Math.max(0, story.current - 3);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const leave = () => set({ screen: config ? 'cosmic' : 'create' });
  const s = shown?.s;
  const kind = s ? KIND_LABEL[s.epoch.kind] : null;
  const atEnd = (shown?.story ?? 0) >= total - 0.01;

  return (
    <div className="bigbang" data-testid="bigbang">
      <div className="bb-stage" ref={wrapRef}>
        <canvas ref={glRef} className="bb-gl" />
        <canvas ref={fxRef} className="bb-fx" />
      </div>
      {error && <div className="surface-failure"><strong>The Big Bang could not be drawn.</strong><p>{error}</p></div>}
      <header className="topbar">
        <div className="brand small"><span className="brand-mark" />THE FIRST 380 000 YEARS</div>
        <div className="spacer" />
        {!ready && config === null && progress && <span className="perf">Building your universe… {Math.round(progress.fraction * 100)}%</span>}
        <button className={ready && atEnd ? 'primary' : 'ghost'} data-testid="bigbang-leave" disabled={!config && !!progress} onClick={leave}>
          {config ? (atEnd ? 'Enter your universe' : 'Skip to your universe') : progress ? 'Building…' : 'Back'}
        </button>
      </header>
      {s && (
        <>
          <section className="bb-epoch" key={s.epoch.id} data-testid="bigbang-epoch">
            <h1>{s.epoch.name}</h1>
            {kind && <span className={`kind ${kind.cls}`} title={kind.title}>{kind.text}</span>}
            <p>{s.epoch.summary}</p>
            {s.epoch.id === 'planck' && <p className="bb-note">No point is drawn. The idea that everything began as a single point of infinite density is what the equations say if you trust them all the way back, but they stop working here. What was certainly tiny is the patch that grew into everything we can see.</p>}
            {s.epoch.id === 'inflation' && <p className="bb-note">The seed: a region about {sci(2 * eu.seedRadius, 'm')} across, {sci(1.7e-15 / (2 * eu.seedRadius), '').trim()} times smaller than a proton, holding only about {(eu.seedMass * 1000).toFixed(0)} grams of energy at {sci(eu.inflationDensity, 'kg/m³')}. Inflation's vacuum energy keeps the same density as space grows, so the total grows with it.</p>}
            {s.epoch.id === 'reheating' && <p className="bb-note">Drawn as a blast so you can see the moment it begins. In reality there was no centre and no outside: every point of space heated up at once and has been moving apart from every other point ever since.</p>}
            {(s.epoch.id === 'qgp' || s.epoch.id === 'qcd') && <p className="bb-note">Close-up not to scale. Rings are antimatter. Here 6 of 40 quarks survive the annihilation so you can see them; the real survivors were about 1 in 1.6 billion.</p>}
          </section>
          <aside className="bb-dials">
            <Dial label="Time since the start" value={s.inflation < 1 && s.inflation <= 0 ? `< ${formatTime(eu.tInflationStart)}` : formatTime(s.t)} />
            <Dial label="Temperature" value={Number.isFinite(s.temperature) ? sci(s.temperature, 'K') : s.inflation > 0 ? 'no heat yet: cold, empty vacuum energy' : 'unknown'} />
            <Dial label="Typical particle energy" value={s.inflation > 0 ? energyText(s.energyEV) : 'unknown'} />
            <Dial label="Our observable universe" value={s.inflation > 0 ? sci(2 * s.radius, 'm').replace(/ m$/, ' m') + ' across' : 'unknown'} sub={s.inflation > 0 ? sizeComparison(s.radius) : undefined} />
            <Dial label="Density" value={s.inflation > 0 ? sci(s.density, 'kg/m³') : 'unknown'} sub={s.inflation > 0 ? densityComparison(s.density) : undefined} />
            <Dial label="Light" value={lightBand(s.peakWavelength)} sub={Number.isFinite(s.peakWavelength) ? `peak ${sci(s.peakWavelength, 'm')}${s.temperature > 1e4 ? ' · shown in false colour' : ''}` : undefined} />
            <Dial label="Contains" value={contents(s)} />
            {Number.isFinite(s.neutronToProton) && s.confinement > 0.9 && <Dial label="Neutrons per proton" value={`1 : ${(1 / s.neutronToProton).toFixed(1)}`} sub={s.helium > 0 ? `helium ${(s.helium * 100).toFixed(1)}% of mass` : undefined} />}
          </aside>
          <footer className="bb-controls">
            <button className="ghost" data-testid="bigbang-play" onClick={() => { if (atEnd) story.current = 0; setPlaying((p) => !p || atEnd); }}>{playing && !atEnd ? 'Pause' : atEnd ? 'Replay' : 'Play'}</button>
            <div className="bb-track">
              <input type="range" min={0} max={total} step={0.01} value={shown?.story ?? 0} aria-label="Cosmic time" data-testid="bigbang-scrub"
                onChange={(e) => { story.current = Number(e.target.value); setShown({ s: eu.at(10 ** storyToLog(knots, story.current)), story: story.current }); }} />
              <div className="bb-marks">
                {eu.epochs.filter((x) => x.id !== 'qgp').map((x) => {
                  const at = storyOf(knots, x.from) / total;
                  return <span key={x.id} style={{ left: `${(at * 100).toFixed(2)}%` }} className={s.epoch.id === x.id ? 'on' : ''} title={x.name} onClick={() => { story.current = storyOf(knots, x.from) + 0.05; }} />;
                })}
              </div>
            </div>
            <button className="ghost small" onClick={() => setSpeed((v) => (v === 1 ? 2 : v === 2 ? 0.5 : 1))}>{speed}×</button>
          </footer>
          {atEnd && <div className="bb-end"><p>In about 100 million years, gravity will light the first stars.</p>{config ? <button className="primary big" data-testid="bigbang-enter" onClick={leave}>Enter your universe</button> : progress ? <p className="perf">Building your universe… {Math.round(progress.fraction * 100)}%</p> : null}</div>}
        </>
      )}
    </div>
  );
}

function storyOf(knots: Array<[number, number]>, lt: number): number {
  for (let i = 1; i < knots.length; i++) {
    const [s1, l1] = knots[i]!;
    const [s0, l0] = knots[i - 1]!;
    if (lt <= l1) return s0 + ((lt - l0) / Math.max(1e-9, l1 - l0)) * (s1 - s0);
  }
  return knots[knots.length - 1]![0];
}

function Dial({ label, value, sub }: { label: string; value: string; sub?: string | undefined }) {
  return (
    <div className="bb-dial">
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}
