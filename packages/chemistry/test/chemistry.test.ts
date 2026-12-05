import { describe, expect, it } from 'vitest';
import {
  ELEMENTS, element, tablePosition, valenceElectrons, phaseAt,
  parseFormula, molarMass, hillFormula, balanceEquation, BalanceError,
  reactionThermo, gasEquilibrium, arrhenius, integrateKinetics,
  buildGeometry, moleculeSpec, bondAngle, MOLECULES, bondPolarity, bondLength,
} from '../src/index.ts';

describe('periodic table', () => {
  it('has 118 elements in order with cited core data', () => {
    expect(ELEMENTS).toHaveLength(118);
    ELEMENTS.forEach((e, i) => {
      expect(e.z).toBe(i + 1);
      expect(e.atomicMass).toBeGreaterThan(0);
      expect(e.symbol).toMatch(/^[A-Z][a-z]?$/);
    });
    expect(element('Fe').atomicMass).toBeCloseTo(55.84, 2);
    expect(element('O').electronegativity).toBeCloseTo(3.44, 2);
    expect(element(118).name).toBe('Oganesson');
  });
  it('places elements in the standard 18-column layout', () => {
    expect(tablePosition(1)).toMatchObject({ period: 1, group: 1, x: 1, y: 1 });
    expect(tablePosition(2)).toMatchObject({ group: 18, x: 18 });
    expect(tablePosition(26)).toMatchObject({ period: 4, group: 8, block: 'd' });
    expect(tablePosition(57)).toMatchObject({ block: 'f', y: 9, x: 3 + 1 });
    expect(tablePosition(71)).toMatchObject({ period: 6, group: 3, block: 'd' });
    expect(tablePosition(118)).toMatchObject({ period: 7, group: 18, block: 'p' });
    const cells = new Set(ELEMENTS.map((e) => `${e.tableX},${e.tableY}`));
    expect(cells.size).toBe(118);
  });
  it('derives valence electrons and phase from the data', () => {
    expect(valenceElectrons(element('C'))).toBe(4);
    expect(valenceElectrons(element('Cl'))).toBe(7);
    expect(phaseAt(element('Hg'), 298)).toBe('liquid');
    expect(phaseAt(element('Fe'), 298)).toBe('solid');
    expect(phaseAt(element('N'), 298)).toBe('gas');
  });
});

describe('formulas', () => {
  it('parses nested groups, hydrates and charges', () => {
    expect(Object.fromEntries(parseFormula('Ca(OH)2').counts)).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(Object.fromEntries(parseFormula('CuSO4·5H2O').counts)).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(Object.fromEntries(parseFormula('K4[Fe(CN)6]').counts)).toEqual({ K: 4, Fe: 1, C: 6, N: 6 });
    expect(parseFormula('SO4^2-').charge).toBe(-2);
    expect(() => parseFormula('Xx2')).toThrow();
  });
  it('computes molar mass and Hill formula', () => {
    expect(molarMass('H2O')).toBeCloseTo(18.015, 2);
    expect(molarMass('C6H12O6')).toBeCloseTo(180.16, 1);
    expect(hillFormula(parseFormula('C2H5OH').counts)).toBe('C2H6O');
  });
});

describe('balancing', () => {
  it('balances combustion, redox and ionic equations exactly', () => {
    expect(balanceEquation('H2 + O2 -> H2O').text).toBe('2 H2 + O2 → 2 H2O');
    expect(balanceEquation('C8H18 + O2 -> CO2 + H2O').text).toBe('2 C8H18 + 25 O2 → 16 CO2 + 18 H2O');
    expect(balanceEquation('KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2').text).toBe('2 KMnO4 + 16 HCl → 2 KCl + 2 MnCl2 + 8 H2O + 5 Cl2');
    expect(balanceEquation('Cu + Ag^+ -> Cu^2+ + Ag').text).toBe('Cu + 2 Ag^+ → Cu^2+ + 2 Ag');
  });
  it('rejects impossible reactions', () => {
    expect(() => balanceEquation('H2 -> O2')).toThrow(BalanceError);
  });
});

describe('thermodynamics', () => {
  it('reproduces the enthalpy of combustion of methane', () => {
    const t = reactionThermo('CH4(g) + O2(g) -> CO2(g) + H2O(l)');
    expect(t.dH).toBeCloseTo(-890.6, 0);
    expect(t.dG).toBeLessThan(-800);
  });
  it('gives the Haber–Bosch equilibrium constant at 298 K (K ≈ 6×10^5)', () => {
    const t = reactionThermo('N2(g) + H2(g) -> NH3(g)');
    expect(t.dG).toBeCloseTo(-32.9, 0);
    expect(Math.log10(t.K)).toBeCloseTo(5.77, 1);
    // Le Chatelier: higher pressure gives more ammonia, higher T gives less.
    const lowP = gasEquilibrium(reactionThermo('N2(g) + H2(g) -> NH3(g)', 700), { 'N2(g)': 1, 'H2(g)': 3 }, 1);
    const highP = gasEquilibrium(reactionThermo('N2(g) + H2(g) -> NH3(g)', 700), { 'N2(g)': 1, 'H2(g)': 3 }, 200);
    expect(highP.moles['NH3(g)']).toBeGreaterThan(lowP.moles['NH3(g)']);
    const cold = gasEquilibrium(reactionThermo('N2(g) + H2(g) -> NH3(g)', 500), { 'N2(g)': 1, 'H2(g)': 3 }, 200);
    expect(cold.moles['NH3(g)']).toBeGreaterThan(highP.moles['NH3(g)']);
  });
  it('flags missing data instead of inventing it', () => {
    const t = reactionThermo('Xe(g) + F2(g) -> XeF2(g)');
    expect(t.missing.length).toBeGreaterThan(0);
    expect(Number.isNaN(t.dG)).toBe(true);
  });
});

describe('kinetics', () => {
  it('matches the analytic first-order decay', () => {
    const k = 0.3;
    const r = integrateKinetics([{ reactants: { A: 1 }, products: { B: 1 }, k }], { A: 1 }, 10, 50);
    const a = r.concentrations[r.species.indexOf('A')];
    for (let i = 0; i <= 50; i++) expect(a[i]).toBeCloseTo(Math.exp(-k * r.times[i]), 6);
  });
  it('conserves mass in a reversible second-order reaction and reaches K = kf/kr', () => {
    const r = integrateKinetics(
      [
        { reactants: { A: 1, B: 1 }, products: { C: 1 }, k: 2 },
        { reactants: { C: 1 }, products: { A: 1, B: 1 }, k: 0.5 },
      ],
      { A: 1, B: 1 }, 50, 100,
    );
    const [A, B, C] = ['A', 'B', 'C'].map((s) => r.concentrations[r.species.indexOf(s)][100]);
    expect(A + C).toBeCloseTo(1, 8);
    expect(C / (A * B)).toBeCloseTo(4, 3);
  });
  it('follows the Arrhenius law', () => {
    expect(arrhenius(1e13, 50, 310) / arrhenius(1e13, 50, 300)).toBeCloseTo(Math.exp((50000 / 8.314462618) * (1 / 300 - 1 / 310)), 10);
  });
});

describe('molecular geometry', () => {
  const angle = (name: string, a: number, c: number, b: number) => bondAngle(buildGeometry(moleculeSpec(name)), a, c, b);
  it('reproduces VSEPR shapes', () => {
    expect(angle('carbon dioxide', 1, 0, 2)).toBeCloseTo(180, 0);
    expect(angle('boron trifluoride', 1, 0, 2)).toBeCloseTo(120, 0);
    expect(angle('methane', 1, 0, 2)).toBeCloseTo(109.47, 0);
    expect(angle('water', 1, 0, 2)).toBeGreaterThan(102);
    expect(angle('water', 1, 0, 2)).toBeLessThan(106);
    expect(angle('ammonia', 1, 0, 2)).toBeGreaterThan(105);
    expect(angle('ammonia', 1, 0, 2)).toBeLessThan(109);
    const sf = angle('sulfur hexafluoride', 1, 0, 2) % 90;
    expect(Math.min(sf, 90 - sf)).toBeLessThan(1);
    expect(angle('benzene', 0, 1, 2)).toBeCloseTo(120, 0);
  });
  it('converges for every library molecule and is deterministic', () => {
    for (const m of MOLECULES) expect(buildGeometry(m).converged).toBe(true);
    expect([...buildGeometry(moleculeSpec('glycine')).positions]).toEqual([...buildGeometry(moleculeSpec('glycine')).positions]);
  });
  it('estimates bond lengths and polarity', () => {
    expect(bondLength('C', 'C', 1)).toBeCloseTo(1.5, 1);
    expect(bondLength('C', 'O', 2)).toBeCloseTo(1.2, 1);
    expect(bondPolarity('Na', 'Cl').kind).toBe('ionic');
    expect(bondPolarity('O', 'H').kind).toBe('polar covalent');
    expect(bondPolarity('C', 'H').kind).toBe('nonpolar covalent');
  });
});
