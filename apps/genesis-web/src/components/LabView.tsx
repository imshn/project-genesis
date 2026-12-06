import { useEffect, useMemo, useRef, useState } from 'react';
import { eventId } from '@genesis/campaign';
import { track } from '../state/campaign.ts';
import { quantity, formatNumber, type ModelKind } from '@genesis/core';
import {
  ELEMENTS, ELEMENT_SOURCES, THERMO_SOURCES, MOLECULES, SPECIES_THERMO, phaseAt, molarMass, parseFormula, hillFormula,
  reactionThermo, gasEquilibrium, arrhenius, integrateKinetics, buildGeometry, bondAngle, bondPolarity,
  type ChemicalElement, type ElementCategory,
} from '@genesis/chemistry';
import { useGenesis } from '../state/store.ts';
import { MoleculeRenderer } from '../render/MoleculeRenderer.ts';
import { QuantityRow, KindBadge } from './QuantityRow.tsx';

type Tab = 'table' | 'reactions' | 'kinetics' | 'molecules';

export function LabView() {
  const set = useGenesis((s) => s.set);
  const back = useGenesis((s) => s.labReturn);
  const [tab, setTab] = useState<Tab>('table');
  useEffect(() => {
    void track({ type: 'lab-used', id: eventId.lab(tab), tool: tab });
  }, [tab]);
  return (
    <div className="lab" data-testid="lab">
      <header className="topbar lab-top">
        <button className="ghost" data-testid="leave-lab" onClick={() => set({ screen: back })}>
          ← Back
        </button>
        <div className="uname">Chemistry lab</div>
        <div className="spacer" />
        {(['table', 'reactions', 'kinetics', 'molecules'] as const).map((t) => (
          <button key={t} className={`chip ${tab === t ? 'active' : ''}`} data-testid={`lab-tab-${t}`} onClick={() => setTab(t)}>
            {t === 'table' ? 'Periodic table' : t === 'reactions' ? 'Reactions & energy' : t === 'kinetics' ? 'Reaction rates' : 'Molecules'}
          </button>
        ))}
      </header>
      <div className="lab-body">
        {tab === 'table' && <PeriodicTable />}
        {tab === 'reactions' && <Reactions />}
        {tab === 'kinetics' && <Kinetics />}
        {tab === 'molecules' && <Molecules />}
      </div>
    </div>
  );
}

const CATEGORY_COLORS: Record<ElementCategory, string> = {
  'Alkali metal': '#ff8a65',
  'Alkaline earth metal': '#ffb74d',
  'Transition metal': '#e6c35c',
  'Post-transition metal': '#9ccc65',
  Metalloid: '#4db6ac',
  Nonmetal: '#64b5f6',
  Halogen: '#4dd0e1',
  'Noble gas': '#b39ddb',
  Lanthanide: '#f48fb1',
  Actinide: '#ce93d8',
};

type Colouring = 'category' | 'phase' | 'electronegativity' | 'ionizationEnergy' | 'density' | 'atomicMass';
const NUMERIC: Record<Exclude<Colouring, 'category' | 'phase'>, { label: string; unit: string; log?: boolean }> = {
  electronegativity: { label: 'Electronegativity', unit: 'Pauling' },
  ionizationEnergy: { label: 'First ionization energy', unit: 'eV' },
  density: { label: 'Density', unit: 'g/cm³', log: true },
  atomicMass: { label: 'Atomic mass', unit: 'u' },
};

function heat(t: number): string {
  const h = 230 - 210 * Math.max(0, Math.min(1, t));
  return `hsl(${h} 70% 52%)`;
}

function PeriodicTable() {
  const [selected, setSelected] = useState<ChemicalElement>(ELEMENTS[0]);
  const [colouring, setColouring] = useState<Colouring>('category');
  const [temperature, setTemperature] = useState(298);
  const range = useMemo(() => {
    if (colouring === 'category' || colouring === 'phase') return null;
    const vals = ELEMENTS.map((e) => e[colouring]).filter((v): v is number => v != null && v > 0);
    const f = NUMERIC[colouring].log ? Math.log10 : (x: number) => x;
    return { min: Math.min(...vals.map(f)), max: Math.max(...vals.map(f)), f };
  }, [colouring]);
  const colourOf = (e: ChemicalElement): string => {
    if (colouring === 'category') return CATEGORY_COLORS[e.category];
    if (colouring === 'phase') {
      const p = phaseAt(e, temperature);
      return p === 'solid' ? '#8d9bb5' : p === 'liquid' ? '#4fc3f7' : p === 'gas' ? '#ffcc80' : '#3a4152';
    }
    const v = e[colouring];
    if (v == null || !range || v <= 0) return '#2b3140';
    return heat((range.f(v) - range.min) / (range.max - range.min || 1));
  };
  return (
    <div className="ptable-wrap">
      <div className="ptable-controls">
        <label className="row">
          <span className="muted">Colour by</span>
          <select data-testid="ptable-colour" value={colouring} onChange={(e) => setColouring(e.target.value as Colouring)}>
            <option value="category">Element family</option>
            <option value="phase">State at a temperature</option>
            <option value="electronegativity">Electronegativity</option>
            <option value="ionizationEnergy">Ionization energy</option>
            <option value="density">Density (log scale)</option>
            <option value="atomicMass">Atomic mass</option>
          </select>
        </label>
        {colouring === 'phase' && (
          <label className="row temp-slider">
            <span className="muted">Temperature</span>
            <input type="range" min={0} max={6000} step={1} value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} />
            <span className="mono">{temperature} K ({formatNumber(temperature - 273.15, 4)} °C) at 1 atm</span>
          </label>
        )}
        {colouring === 'phase' && (
          <span className="legend-inline">
            <i style={{ background: '#8d9bb5' }} /> solid <i style={{ background: '#4fc3f7' }} /> liquid <i style={{ background: '#ffcc80' }} /> gas{' '}
            <i style={{ background: '#3a4152' }} /> no data
          </span>
        )}
        {colouring === 'category' && (
          <span className="legend-inline">
            {Object.entries(CATEGORY_COLORS).map(([k, c]) => (
              <span key={k}>
                <i style={{ background: c }} /> {k}
              </span>
            ))}
          </span>
        )}
      </div>
      <div className="ptable" data-testid="ptable">
        {ELEMENTS.map((e) => (
          <button
            key={e.z}
            className={`pcell ${selected.z === e.z ? 'sel' : ''}`}
            style={{ gridColumn: e.tableX, gridRow: e.tableY, background: colourOf(e) }}
            onClick={() => setSelected(e)}
            data-testid={`el-${e.symbol}`}
            title={e.name}
          >
            <span className="pz">{e.z}</span>
            <span className="psym">{e.symbol}</span>
          </button>
        ))}
      </div>
      <ElementCard e={selected} />
    </div>
  );
}

function Row({ label, value, unit, kind = 'measured', note }: { label: string; value: number | string | null; unit?: string; kind?: ModelKind; note?: string }) {
  return (
    <div className="qrow" title={note}>
      <span className="qlabel">{label}</span>
      <span className="qvalue">
        {value == null || value === '' ? <span className="muted">no data</span> : typeof value === 'number' ? formatNumber(value, 5) : value}
        {value != null && value !== '' && unit && <span className="qunit"> {unit}</span>}
      </span>
      <KindBadge kind={kind} />
    </div>
  );
}

function ElementCard({ e }: { e: ChemicalElement }) {
  return (
    <div className="card element-card" data-testid="element-card">
      <div className="el-head">
        <div className="el-big" style={{ borderColor: CATEGORY_COLORS[e.category] }}>
          <span>{e.z}</span>
          <strong>{e.symbol}</strong>
        </div>
        <div>
          <div className="el-name">{e.name}</div>
          <div className="muted">
            {e.category} · period {e.period} · {e.group ? `group ${e.group}` : 'f-block'} · {e.block}-block
          </div>
        </div>
      </div>
      <Row label="Atomic mass" value={e.atomicMass} unit="u" />
      <Row label="Electron configuration" value={e.electronConfiguration} />
      <Row label="Electronegativity" value={e.electronegativity} unit="Pauling" />
      <Row label="First ionization energy" value={e.ionizationEnergy} unit="eV" />
      <Row label="Electron affinity" value={e.electronAffinity} unit="eV" />
      <Row label="Van der Waals radius" value={e.vdwRadius} unit="pm" />
      <Row label="Covalent radius (single bond)" value={e.covalentRadius} unit="pm" />
      <Row label="Oxidation states" value={e.oxidationStates.map((x) => (x > 0 ? `+${x}` : String(x))).join(', ')} />
      <Row label="Standard state" value={e.standardState} />
      <Row label="Melting point" value={e.meltingPoint} unit="K" />
      <Row label="Boiling point" value={e.boilingPoint} unit="K" />
      <Row label="Density" value={e.density} unit="g/cm³" />
      <Row label="Discovered" value={e.yearDiscovered === 'ancient' ? 'antiquity' : e.yearDiscovered} />
      <p className="muted source">
        Sources: {ELEMENT_SOURCES.pubchem.text} Covalent radii: {ELEMENT_SOURCES.pyykko.text}
      </p>
    </div>
  );
}

const REACTION_PRESETS = [
  { label: 'Burning methane', eq: 'CH4(g) + O2(g) -> CO2(g) + H2O(l)' },
  { label: 'Making ammonia (Haber–Bosch)', eq: 'N2(g) + H2(g) -> NH3(g)' },
  { label: 'Hydrogen + oxygen', eq: 'H2(g) + O2(g) -> H2O(g)' },
  { label: 'Photosynthesis', eq: 'CO2(g) + H2O(l) -> C6H12O6(s) + O2(g)' },
  { label: 'Rusting iron', eq: 'Fe(s) + O2(g) -> Fe2O3(s)' },
  { label: 'Limestone to lime', eq: 'CaCO3(s) -> CaO(s) + CO2(g)' },
  { label: 'Water-gas shift', eq: 'CO(g) + H2O(g) -> CO2(g) + H2(g)' },
  { label: 'Hydrogen cyanide from methane', eq: 'CH4(g) + NH3(g) -> HCN(g) + H2(g)' },
];

function Reactions() {
  const [eq, setEq] = useState(REACTION_PRESETS[1].eq);
  const [T, setT] = useState(298.15);
  const [P, setP] = useState(1);
  const [formula, setFormula] = useState('C6H12O6');
  const result = useMemo(() => {
    try {
      return { ok: true as const, t: reactionThermo(eq, T) };
    } catch (err) {
      return { ok: false as const, message: (err as Error).message };
    }
  }, [eq, T]);
  const eqm = useMemo(() => {
    if (!result.ok || result.t.missing.length || !Number.isFinite(result.t.K)) return null;
    const gasReactants = result.t.equation.reactants.filter((r) => r.formula.endsWith('(g)'));
    if (!gasReactants.length || !result.t.equation.products.some((p) => p.formula.endsWith('(g)'))) return null;
    const allGas = [...result.t.equation.reactants, ...result.t.equation.products].every((s) => s.formula.endsWith('(g)'));
    if (!allGas) return null;
    const initial = Object.fromEntries(gasReactants.map((r) => [r.formula, r.coefficient]));
    const out = gasEquilibrium(result.t, initial, P);
    const first = result.t.equation.reactants[0];
    return { out, conversion: 1 - out.moles[first.formula] / first.coefficient };
  }, [result, P]);
  const molar = useMemo(() => {
    try {
      const c = parseFormula(formula);
      return { ok: true as const, m: molarMass(c), hill: hillFormula(c.counts) };
    } catch (err) {
      return { ok: false as const, message: (err as Error).message };
    }
  }, [formula]);
  const kind: ModelKind = result.ok && result.t.extrapolated ? 'approximation' : 'established';
  return (
    <div className="lab-grid">
      <div className="card">
        <h2>Reaction</h2>
        <div className="presets compact">
          {REACTION_PRESETS.map((p) => (
            <button key={p.label} className={`chip ${eq === p.eq ? 'active' : ''}`} onClick={() => setEq(p.eq)}>
              {p.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Reactants → products (give each species a phase: (s), (l), (g))</span>
          <input data-testid="reaction-input" value={eq} onChange={(e) => setEq(e.target.value)} spellCheck={false} />
        </label>
        {result.ok ? (
          <>
            <div className="balanced" data-testid="balanced">
              {result.t.equation.text}
            </div>
            <label className="row temp-slider">
              <span className="muted">Temperature</span>
              <input type="range" min={200} max={2000} step={1} value={T} onChange={(e) => setT(Number(e.target.value))} />
              <span className="mono">{formatNumber(T, 5)} K</span>
            </label>
            {result.t.missing.length > 0 ? (
              <p className="muted">No reference data for {result.t.missing.join(', ')}, so no energies are shown. The equation is still balanced exactly.</p>
            ) : (
              <>
                <QuantityRow label="Enthalpy change ΔH" q={quantity(result.t.dH, 'kJ/mol', kind, 'chemistry.thermo.hess')} />
                <QuantityRow label="Entropy change ΔS" q={quantity(result.t.dS, 'J/(mol·K)', kind, 'chemistry.thermo.hess')} />
                <QuantityRow label="Gibbs energy ΔG" q={quantity(result.t.dG, 'kJ/mol', kind, 'chemistry.thermo.gibbs', { note: result.t.extrapolated ? 'ΔH and ΔS held at 298 K values (ΔCp neglected).' : undefined })} />
                <QuantityRow label="Equilibrium constant K" q={quantity(result.t.K, '', kind, 'chemistry.thermo.K')} />
                <p className="verdict">
                  {result.t.dH < 0 ? 'Releases heat (exothermic). ' : 'Absorbs heat (endothermic). '}
                  {result.t.dG < 0 ? 'Products are favoured at this temperature.' : 'Reactants are favoured at this temperature.'}
                </p>
                {eqm && (
                  <>
                    <h3>Equilibrium mixture (ideal gases)</h3>
                    <label className="row temp-slider">
                      <span className="muted">Pressure</span>
                      <input type="range" min={0} max={3} step={0.01} value={Math.log10(P)} onChange={(e) => setP(10 ** Number(e.target.value))} />
                      <span className="mono">{formatNumber(P, 3)} bar</span>
                    </label>
                    <QuantityRow label={`Conversion of ${result.t.equation.reactants[0].formula}`} q={quantity(eqm.conversion * 100, '%', kind, 'chemistry.equilibrium.ideal-gas')} />
                    <div className="bars">
                      {Object.entries(eqm.out.moles).map(([k, v]) => (
                        <div key={k} className="bar-row">
                          <span>{k}</span>
                          <div className="bar">
                            <i style={{ width: `${Math.min(100, (v / Math.max(...Object.values(eqm.out.moles))) * 100)}%` }} />
                          </div>
                          <span className="mono">{formatNumber(v, 3)} mol</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <p className="error-text">{result.message}</p>
        )}
        <p className="muted source">Data: {THERMO_SOURCES.codata.text} {THERMO_SOURCES.crc.text}</p>
      </div>
      <div className="card">
        <h2>Molar mass</h2>
        <label className="field">
          <span>Formula (brackets, hydrates and charges allowed)</span>
          <input data-testid="formula-input" value={formula} onChange={(e) => setFormula(e.target.value)} spellCheck={false} />
        </label>
        {molar.ok ? (
          <>
            <QuantityRow label="Molar mass" q={quantity(molar.m, 'g/mol', 'established', 'chemistry.formula.molar-mass')} digits={6} />
            <Row label="Hill formula" value={molar.hill} kind="established" />
          </>
        ) : (
          <p className="error-text">{molar.message}</p>
        )}
        <h3>Species with reference data</h3>
        <div className="species-list">
          {SPECIES_THERMO.map((s) => (
            <span key={s.key} title={`${s.name}: ΔfH° ${s.dHf} kJ/mol, S° ${s.S} J/(mol·K)`}>
              {s.key}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Kinetics() {
  const [T, setT] = useState(300);
  const [EaF, setEaF] = useState(50);
  const [EaR, setEaR] = useState(65);
  const [tEnd, setTEnd] = useState(60);
  const A = 1e8;
  const kf = arrhenius(A, EaF, T);
  const kr = arrhenius(A, EaR, T);
  const run = useMemo(
    () =>
      integrateKinetics(
        [
          { reactants: { A: 1 }, products: { B: 1 }, k: kf },
          { reactants: { B: 1 }, products: { A: 1 }, k: kr },
        ],
        { A: 1 },
        tEnd,
        160,
      ),
    [kf, kr, tEnd],
  );
  const W = 560;
  const H = 240;
  const path = (s: string) => {
    const c = run.concentrations[run.species.indexOf(s)];
    return Array.from(run.times, (t, i) => `${((t / tEnd) * W).toFixed(1)},${(H - c[i] * H).toFixed(1)}`).join(' ');
  };
  return (
    <div className="lab-grid">
      <div className="card">
        <h2>A ⇌ B</h2>
        <svg className="kplot" viewBox={`0 0 ${W} ${H}`} data-testid="kinetics-plot">
          <polyline points={path('A')} className="kA" />
          <polyline points={path('B')} className="kB" />
        </svg>
        <div className="row muted">
          <span className="kA-sw" /> [A] <span className="kB-sw" /> [B] · time axis 0–{tEnd} s · concentration 0–1 mol/L
        </div>
        <Slider label="Temperature" min={250} max={450} value={T} onChange={setT} unit="K" />
        <Slider label="Forward activation energy" min={20} max={90} value={EaF} onChange={setEaF} unit="kJ/mol" />
        <Slider label="Reverse activation energy" min={20} max={90} value={EaR} onChange={setEaR} unit="kJ/mol" />
        <Slider label="Time shown" min={1} max={600} value={tEnd} onChange={setTEnd} unit="s" />
      </div>
      <div className="card">
        <h2>Rates</h2>
        <QuantityRow label="Forward rate constant" q={quantity(kf, '1/s', 'established', 'chemistry.kinetics.arrhenius', { note: 'Pre-exponential factor A = 1e8 1/s is an illustrative choice.' })} />
        <QuantityRow label="Reverse rate constant" q={quantity(kr, '1/s', 'established', 'chemistry.kinetics.arrhenius')} />
        <QuantityRow label="Equilibrium constant kf/kr" q={quantity(kf / kr, '', 'established', 'chemistry.kinetics.detailed-balance')} />
        <QuantityRow label="Half-life to equilibrium" q={quantity(Math.LN2 / (kf + kr), 's', 'established', 'chemistry.kinetics.first-order')} />
        <p className="muted">
          Mass-action kinetics integrated with fourth-order Runge–Kutta. Raising the temperature speeds both directions up, and speeds up more the direction with the higher
          activation energy, which is why heating shifts the balance of an exothermic reaction back towards the reactants.
        </p>
      </div>
    </div>
  );
}

function Slider({ label, min, max, value, onChange, unit }: { label: string; min: number; max: number; value: number; onChange(v: number): void; unit: string }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="mono">
        {value} {unit}
      </span>
    </label>
  );
}

function Molecules() {
  const [name, setName] = useState('water');
  const geometry = useMemo(() => buildGeometry(MOLECULES.find((m) => m.name === name)!), [name]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<MoleculeRenderer | null>(null);
  useEffect(() => {
    if (!canvas.current) return;
    viewer.current = new MoleculeRenderer(canvas.current);
    return () => viewer.current?.dispose();
  }, []);
  useEffect(() => viewer.current?.show(geometry), [geometry]);
  const angles = useMemo(() => {
    const out: { label: string; value: number }[] = [];
    const nb = geometry.spec.atoms.map(() => [] as number[]);
    for (const [i, j] of geometry.spec.bonds) {
      nb[i].push(j);
      nb[j].push(i);
    }
    const seen = new Set<string>();
    nb.forEach((list, c) => {
      for (let a = 0; a < list.length; a++)
        for (let b = a + 1; b < list.length; b++) {
          const at = geometry.spec.atoms;
          const key = `${at[list[a]]}-${at[c]}-${at[list[b]]}`;
          const rev = `${at[list[b]]}-${at[c]}-${at[list[a]]}`;
          if (seen.has(key) || seen.has(rev)) continue;
          seen.add(key);
          out.push({ label: `${key.replace(/-/g, '–')} angle`, value: bondAngle(geometry, list[a], c, list[b]) });
        }
    });
    return out.slice(0, 6);
  }, [geometry]);
  return (
    <div className="lab-grid molecules">
      <div className="card mol-list">
        <h2>Molecules</h2>
        {MOLECULES.map((m) => (
          <button key={m.name} className={`chip ${m.name === name ? 'active' : ''}`} data-testid={`mol-${m.name}`} onClick={() => setName(m.name)}>
            {m.name}
          </button>
        ))}
      </div>
      <div className="card mol-view">
        <canvas ref={canvas} data-testid="molecule-canvas" />
        <div className="muted">Drag to rotate, scroll to zoom. Ball sizes are scaled van der Waals radii.</div>
      </div>
      <div className="card">
        <h2>{name}</h2>
        <QuantityRow label="Formula" q={quantity(geometry.molarMass, 'g/mol', 'established', 'chemistry.formula.molar-mass')} digits={6} />
        <div className="muted formula">{geometry.formula}</div>
        {angles.map((a) => (
          <QuantityRow key={a.label} label={a.label} q={quantity(a.value, '°', 'approximation', 'chemistry.geometry.vsepr', { note: 'VSEPR domain-repulsion model; qualitative shape, not quantum chemistry.' })} />
        ))}
        <h3>Bonds</h3>
        {geometry.spec.bonds.slice(0, 8).map(([i, j, o], k) => {
          const pol = bondPolarity(geometry.spec.atoms[i], geometry.spec.atoms[j]);
          return (
            <QuantityRow
              key={k}
              label={`${geometry.spec.atoms[i]}${o === 3 ? '≡' : o === 2 ? '=' : o === 1.5 ? '⋯' : '–'}${geometry.spec.atoms[j]} · ${pol.kind}`}
              q={quantity(geometry.bondLengths[k] * 100, 'pm', 'approximation', 'chemistry.geometry.bond-length', { note: 'Sum of Pyykkö covalent radii, ×0.87 double, ×0.78 triple.' })}
            />
          );
        })}
        <p className="muted">
          Lone pairs:{' '}
          {geometry.lonePairs
            .map((n, i) => (n && geometry.spec.bonds.some(([a, b]) => a === i || b === i) ? `${geometry.spec.atoms[i]}${i} ${n}` : ''))
            .filter(Boolean)
            .join(', ') || 'none on central atoms'}
        </p>
      </div>
    </div>
  );
}
