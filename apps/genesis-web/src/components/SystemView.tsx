import { useEffect, useMemo, useRef, useState } from 'react';
import { tip } from '../state/tips.ts';
import { LoadingScreen } from './LoadingScreen.tsx';
import { quantity } from '@genesis/core';
import { planetQuantities, type Planet, type PlanetarySystem } from '@genesis/planetary';
import { PlanetSurface } from '@genesis/procedural';
import { canLandOn } from '@genesis/adventure';
import { prebioticHypotheses, lifePossible } from '@genesis/biology';
import { useGenesis } from '../state/store.ts';
import { simulation } from '../sim/client.ts';
import { createRenderEngine } from '../render/engine.ts';
import { SystemRenderer } from '../render/SystemRenderer.ts';
import { QuantityRow, KindBadge } from './QuantityRow.tsx';
import { eventId } from '@genesis/campaign';
import { track, planetFacts } from '../state/campaign.ts';
import { systemWithLife, useWorlds, withLife, planFor, isLiving } from '../state/worlds.ts';
import { TerraformPanel, canTerraform, planetConditionsMet } from './TerraformPanel.tsx';

const COMPOSITION_LABEL: Record<Planet['composition'], string> = {
  rocky: 'Rocky planet',
  icy: 'Icy world',
  'ice-giant': 'Ice giant',
  'gas-giant': 'Gas giant',
};

const PLANET_LABELS: Record<string, string> = {
  semiMajorAxis: 'Orbit (semi-major axis)',
  period: 'Year length',
  eccentricity: 'Eccentricity',
  mass: 'Mass',
  radius: 'Radius',
  density: 'Bulk density',
  gravity: 'Surface gravity',
  escapeVelocity: 'Escape velocity',
  insolation: 'Starlight received',
  equilibriumTemperature: 'Equilibrium temperature',
  surfaceTemperature: 'Surface temperature',
};

export function SystemView() {
  const system = useGenesis((s) => s.system);
  useEffect(() => {
    if (system) {
      tip('planet');
      tip('water');
    }
  }, [system]);
  useEffect(() => {
    if (system) void track({ type: 'system-visited', id: eventId.system(system.star.name), system: system.star.name });
  }, [system]);
  return (
    <div className="cosmic">
      {system ? <SystemCanvas system={system} /> : <LoadingScreen text="Forming planets…" seed={String(Date.now() >> 16)} />}
      <header className="topbar">
        <button className="ghost" data-testid="back-to-galaxy" onClick={() => simulation.leaveSystem()}>
          ← Back to the cosmic web
        </button>
        <div className="uname">{system ? `${system.star.name} system` : ''}</div>
      </header>
      {system && <SystemPanel system={system} />}
      <div className="system-hint">Distances are logarithmic and planet sizes exaggerated so everything fits on screen.</div>
    </div>
  );
}

function SystemCanvas({ system: raw }: { system: PlanetarySystem }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const worlds = useWorlds((s) => s.worlds);
  const system = useMemo(() => systemWithLife(raw, worlds), [raw, worlds]);
  const preferWebGPU = useGenesis((s) => s.quality.preferWebGPU);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      const { engine } = await createRenderEngine(canvas, preferWebGPU);
      if (disposed) return engine.dispose();
      const r = new SystemRenderer(engine, system, () => {
        const s = useGenesis.getState();
        return { speed: s.systemSpeed, selected: s.selectedPlanet };
      });
      r.onPick = (i) => i !== null && useGenesis.getState().set({ selectedPlanet: i });
      (window as unknown as { systemRenderer?: SystemRenderer }).systemRenderer = r;
      engine.runRenderLoop(() => r.render());
      const onResize = () => engine.resize();
      window.addEventListener('resize', onResize);
      cleanup = () => {
        window.removeEventListener('resize', onResize);
        engine.stopRenderLoop();
        r.dispose();
        engine.dispose();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, [system, preferWebGPU]);
  return <canvas ref={ref} className="viewport" data-testid="system-canvas" />;
}

function SystemPanel({ system }: { system: PlanetarySystem }) {
  const selected = useGenesis((s) => s.selectedPlanet);
  const speed = useGenesis((s) => s.systemSpeed);
  const set = useGenesis((s) => s.set);
  const st = system.star;
  const p = selected !== null ? system.planets[selected] : null;
  return (
    <aside className="side open" data-testid="system-panel">
      <div className="side-body">
        <h3>Star</h3>
        <QuantityRow label="Mass" q={quantity(st.massSun, 'M☉', 'statistical', 'astrophysics.imf')} />
        <QuantityRow label="Luminosity" q={quantity(st.luminositySun, 'L☉', 'statistical', 'astrophysics.eker2018')} />
        <QuantityRow label="Surface temperature" q={quantity(st.teff, 'K', 'statistical', 'astrophysics.eker2018')} />
        <QuantityRow label="Age" q={quantity(st.ageGyr * 1000, 'Myr', 'approximation', 'astrophysics.population')} />
        <QuantityRow label="Metallicity" q={quantity(st.metallicity, 'Z☉', 'statistical', 'astrophysics.mass-metallicity')} />
        <QuantityRow label="Habitable zone" q={quantity((system.habitableZone.inner + system.habitableZone.outer) / 2, 'AU (centre)', 'approximation', 'planetary.kopparapu-2013', { note: `Conservative ${system.habitableZone.inner.toFixed(2)}–${system.habitableZone.outer.toFixed(2)} AU (runaway to maximum greenhouse); optimistic ${system.habitableZone.optimisticInner.toFixed(2)}–${system.habitableZone.optimisticOuter.toFixed(2)} AU.${system.habitableZone.valid ? '' : ' Star outside the fit range 2600–7200 K: extrapolated.'}` })} />
        <QuantityRow label="Snow line" q={quantity(system.disk.snowLineAU, 'AU', 'approximation', 'planetary.mmsn', { note: 'Where the disk midplane reached 170 K (MMSN temperature profile).' })} />
        <p className="muted small">
          {system.disk.present
            ? `Gas disk still present (lifetime ≈ ${system.disk.lifetimeMyr.toFixed(1)} Myr): planets are still forming.`
            : `Gas disk dispersed after ≈ ${system.disk.lifetimeMyr.toFixed(1)} Myr.`}{' '}
          {system.planets.length} planets{system.belts.length ? `, ${system.belts.length} debris belt${system.belts.length > 1 ? 's' : ''}` : ''}.
        </p>
        <label className="slider">
          <span>Orbit speed: {speed < 1 ? `${(speed * 365.25).toFixed(0)} days` : `${speed.toFixed(1)} years`} per second</span>
          <input type="range" min={-3} max={1} step={0.05} value={Math.log10(speed)} onChange={(e) => set({ systemSpeed: 10 ** Number(e.target.value) })} />
        </label>
        <h3>Planets</h3>
        <ul className="planet-list">
          {system.planets.map((pl, i) => (
            <li key={pl.name}>
              <button className={selected === i ? 'link active' : 'link'} onClick={() => set({ selectedPlanet: i })} data-testid={`planet-${i}`}>
                <span className={`dot kind-${pl.surface.kind}`} />
                {pl.name.split(' ').pop()} · {COMPOSITION_LABEL[pl.composition]} · {pl.aAU < 0.1 ? pl.aAU.toFixed(3) : pl.aAU.toFixed(2)} AU
                {pl.potentiallyHabitable && <span className="hab"> potentially habitable</span>}
              </button>
            </li>
          ))}
        </ul>
        {p && <PlanetDetail planet={p} index={selected!} />}
      </div>
    </aside>
  );
}

function PlanetDetail({ planet, index }: { planet: Planet; index: number }) {
  const q = planetQuantities(planet);
  const set = useGenesis((s) => s.set);
  const system = useGenesis((s) => s.system)!;
  const base = useGenesis((s) => s.baseSystem?.planets[index]) ?? planet;
  const worlds = useWorlds((s) => s.worlds);
  const [terraform, setTerraform] = useState(false);
  const terraformed = !!planFor(planet.name);
  const unlocked = canTerraform(base) && planetConditionsMet(base, system) > 0;
  useEffect(() => {
    if (canLandOn(planet)) tip('land');
    tip('hypotheses');
  }, [planet]);
  useEffect(() => {
    void track({ type: 'planet-surveyed', id: eventId.survey(system.star.name, planet.name), system: system.star.name, planet: planet.name, facts: planetFacts(planet) });
  }, [planet, system]);
  return (
    <div data-testid="planet-detail">
      <h3>{planet.name}</h3>
      <PlanetPortrait planet={withLife(planet, system.star, worlds)} />
      {(terraformed || isLiving(planet.name, worlds)) && (
        <p className="world-tags">
          {terraformed && <span className="tag tag-tf">Terraformed</span>}
          {isLiving(planet.name, worlds) && <span className="tag tag-life">Living world</span>}
        </p>
      )}
      {canLandOn(planet) ? (
        <button className="primary land-btn" data-testid="land" onClick={() => set({ screen: 'surface', landing: index })}>
          Land and explore
        </button>
      ) : (
        <p className="muted small">No solid surface to land on.</p>
      )}
      {canLandOn(planet) && (
        <button className="ghost life-btn" data-testid="open-life" onClick={() => set({ screen: 'life', life: index })}>
          {lifePossible(prebioticHypotheses(planet, system.star)) ? 'Could life start here? (conditions met)' : 'Could life start here?'}
        </button>
      )}
      {canTerraform(base) &&
        (unlocked ? (
          <button className="ghost tf-btn" data-testid="open-terraform" onClick={() => setTerraform(true)}>
            {terraformed ? 'Adjust terraforming' : 'Terraform this world'}
          </button>
        ) : (
          <p className="muted small">Terraforming needs at least one origin-of-life condition already met on this world.</p>
        ))}
      {terraform && <TerraformPanel base={base} system={system} onClose={() => setTerraform(false)} />}
      <p className="muted small">
        {COMPOSITION_LABEL[planet.composition]}
        {planet.atmosphere ? ', keeps an atmosphere' : ', no lasting atmosphere'}
        {planet.tidallyLocked ? ', tidally locked' : ''}
        {planet.inHabitableZone ? ', in the habitable zone' : ''}. Formed {planet.formation.mergers ? `from ${planet.formation.mergers + 1} protoplanets` : 'as a single protoplanet'}
        {planet.formation.giantCore ? ' around a 10 M⊕ core that captured gas' : ''}.
      </p>
      {Object.entries(PLANET_LABELS).map(([k, label]) => q[k] && <QuantityRow key={k} label={label} q={q[k]} />)}
      <p className="muted small">
        <KindBadge kind="fictional" /> The surface picture is procedural: its colours follow the computed temperature, water and ice, but the
        continents are invented.
      </p>
    </div>
  );
}

export function PlanetPortrait({ planet, size = 160 }: { planet: Planet; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const N = 160;
    cv.width = N;
    cv.height = N;
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(N, N);
    const s = new PlanetSurface(planet.surface);
    const light = [-0.5, 0.35, 0.8];
    const ln = Math.hypot(...light);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = (2 * (i + 0.5)) / N - 1, y = 1 - (2 * (j + 0.5)) / N;
        const r2 = x * x + y * y;
        const o = 4 * (j * N + i);
        if (r2 > 1) {
          img.data[o + 3] = 0;
          continue;
        }
        const z = Math.sqrt(1 - r2);
        const c = s.color(x, y, z);
        const shade = Math.max(0.06, (x * light[0] + y * light[1] + z * light[2]) / ln);
        img.data[o] = c[0] * 255 * shade;
        img.data[o + 1] = c[1] * 255 * shade;
        img.data[o + 2] = c[2] * 255 * shade;
        img.data[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  }, [planet]);
  return <canvas ref={ref} className="portrait" style={{ width: size, height: size }} />;
}
