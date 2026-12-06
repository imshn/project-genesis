import { adaptiveSimpson } from '@genesis/mathematics';
import { C, G, HBAR, K_B, MPC, type Citation } from '@genesis/core';
import { FriedmannModel } from './friedmann.ts';
import type { CosmologyParameters } from './parameters.ts';

/**
 * The first 380 000 years: what the hot Big Bang model says the universe was like, from the end of
 * cosmic inflation to the release of the cosmic microwave background.
 *
 * What is known and what is not:
 *  - Nothing earlier than the Planck time (5.4 × 10⁻⁴⁴ s) can be described with tested physics.
 *    Whether there was a singularity is unknown, so none is drawn.
 *  - Inflation is strongly supported (flatness, horizon problem, the tilt and Gaussianity of the CMB
 *    fluctuations) but its energy scale is not measured. BICEP/Keck 2021 (r < 0.036) caps it at
 *    V¼ ≲ 1.6 × 10¹⁶ GeV. This module ASSUMES V¼ = 10¹⁶ GeV and instant reheating.
 *  - From about 10⁻¹¹ s (electroweak scale, 100 GeV) onward the physics is the tested Standard Model,
 *    and from 1 s onward it is checked against observed element abundances and the CMB.
 *  - "The Big Bang" was not an explosion at a point in space. Space everywhere was hot and dense.
 *    What was tiny is the patch that grew into the part of the universe we can see today.
 */

export const EARLY_UNIVERSE_CITATIONS: Citation[] = [
  { id: 'kolb-turner-1990', text: 'Kolb & Turner (1990), The Early Universe — t = 2.42 g*^{-1/2} (T/MeV)^{-2} s; g*(T)' },
  { id: 'bicep-keck-2021', text: 'BICEP/Keck Collaboration (2021), PRL 127, 151301 — r < 0.036, so inflation energy V¼ ≲ 1.6×10¹⁶ GeV', url: 'https://doi.org/10.1103/PhysRevLett.127.151301' },
  { id: 'planck-2018-inflation', text: 'Planck 2018 results X, Constraints on inflation, A&A 641, A10', url: 'https://doi.org/10.1051/0004-6361/201833887' },
  { id: 'hu-sugiyama-1996', text: 'Hu & Sugiyama (1996), ApJ 471, 542 — fitting formula for the redshift of last scattering z*', url: 'https://doi.org/10.1086/177989' },
  { id: 'pdg-neutron', text: 'Particle Data Group (2024) — neutron lifetime 878.4 s; n–p mass difference 1.293 MeV', url: 'https://pdg.lbl.gov' },
  { id: 'wiki-chronology', text: 'Chronology of the universe (summary table of epochs, temperatures and sizes)', url: 'https://en.wikipedia.org/wiki/Chronology_of_the_universe' },
];

/** Planck time √(ħG/c⁵), s. */
export const PLANCK_TIME = Math.sqrt((HBAR * G) / C ** 5);
const GEV = 1.602176634e-10; // J
const MEV = GEV / 1000;
/** Reduced Planck mass, GeV. */
const MPL_REDUCED_GEV = 2.435e18;
/** kelvin per MeV. */
const K_PER_MEV = MEV / K_B;
const NEUTRON_LIFETIME = 878.4; // s
const Q_NP = 1.293; // MeV

/**
 * Effective relativistic degrees of freedom g*(T), T in MeV. Steps of the Standard Model, smoothed
 * in log T. APPROXIMATION of the Kolb & Turner / Husdal (2016) curve, good to ~10%.
 */
export function gStar(tMeV: number): number {
  const steps: Array<[number, number]> = [
    [1e5, 106.75], // everything, above the top quark / W / Z / Higgs
    [1e3, 86.25], // after t, W, Z, H annihilate
    [150, 61.75], // after b, c, τ; quark–gluon plasma
    [100, 17.25], // hadrons (pions), muons, e±, ν, γ
    [0.5, 10.75], // e±, ν, γ
    [0, 3.36], // γ + colder neutrinos, after e± annihilation
  ];
  for (let i = 0; i < steps.length - 1; i++) {
    const [tHi, gHi] = steps[i]!;
    const [tLo, gLo] = steps[i + 1]!;
    if (tMeV >= tHi) return gHi;
    if (tMeV >= tLo || i === steps.length - 2) {
      // smooth over a factor 3 below each threshold
      const x = Math.log(tHi / Math.max(tMeV, 1e-30)) / Math.log(3);
      const s = Math.min(1, Math.max(0, x));
      const w = s * s * (3 - 2 * s);
      return gHi + (gLo - gHi) * w;
    }
  }
  return 3.36;
}

export type EpochKind = 'speculative' | 'assumed' | 'established';

export interface Epoch {
  id: string;
  name: string;
  /** log10 of the start time, s (−∞ is written as −44). */
  from: number;
  summary: string;
  /** How well this stage is known. */
  kind: EpochKind;
}

export interface EarlyState {
  /** Cosmic time, s. */
  t: number;
  /** Photon temperature, K (NaN during inflation: no thermal bath). */
  temperature: number;
  /** Typical particle energy kT, eV. */
  energyEV: number;
  /** Radius of the patch that becomes today's observable universe, m. */
  radius: number;
  /** Mass–energy density, kg/m³. */
  density: number;
  /** Wavelength of peak blackbody emission (Wien), m. */
  peakWavelength: number;
  /** Fraction of inflation completed (0 before, 1 after). */
  inflation: number;
  /** Neutron-to-proton ratio of the baryons that exist. */
  neutronToProton: number;
  /** Fraction of baryon mass in helium-4 (0 until nucleosynthesis). */
  helium: number;
  /** 0 = opaque plasma, 1 = transparent (after last scattering). */
  transparency: number;
  /** Matter/antimatter: 1 while pairs are abundant, 0 once they have annihilated. */
  antiquarks: number;
  positrons: number;
  /** Quarks are bound into hadrons (0 → 1 across the QCD transition). */
  confinement: number;
  epoch: Epoch;
}

/** Instant reheating temperature for inflation energy density V = (scale)⁴: ρ_r = (π²/30) g* T⁴. */
function reheatTemperatureGeV(scaleGeV: number): number {
  return Math.pow((30 / (Math.PI ** 2 * 106.75)), 0.25) * scaleGeV;
}

export interface EarlyUniverseOptions {
  /** Assumed inflation energy scale V¼, GeV. ASSUMPTION; only an upper bound (1.6e16) is known. */
  inflationScaleGeV?: number;
  /** Primordial helium mass fraction Y_P from nucleosynthesis (pass the BBN value for these parameters). */
  heliumFraction?: number;
}

export class EarlyUniverse {
  readonly model: FriedmannModel;
  readonly tcmb: number;
  readonly inflationScaleGeV: number;
  /** Hubble rate during inflation, 1/s. */
  readonly hInflation: number;
  /** Number of e-folds needed for today's observable universe to start as one causal patch. */
  readonly efolds: number;
  /** Times of the start and end of inflation, s. */
  readonly tInflationStart: number;
  readonly tInflationEnd: number;
  /** Reheating temperature, K. */
  readonly reheatK: number;
  /** Radius of the patch at the start of inflation (= c/H), m. */
  readonly seedRadius: number;
  /** Mass–energy inside that patch, kg. */
  readonly seedMass: number;
  /** Vacuum energy density during inflation, kg/m³. */
  readonly inflationDensity: number;
  /** Comoving radius of today's observable universe, m. */
  readonly observableRadius: number;
  /** Redshift of last scattering (Hu & Sugiyama 1996). */
  readonly zStar: number;
  readonly tStar: number;
  readonly helium: number;
  /** n/p when the weak interactions froze out, and when nucleosynthesis began. */
  readonly npFreeze: number;
  readonly npBBN: number;
  readonly tBBN = 200; // s, deuterium bottleneck breaks at T ≈ 0.07–0.08 MeV
  readonly epochs: Epoch[];
  private readonly table: Array<{ lt: number; lT: number }> = [];
  private readonly offset: number;

  constructor(params: CosmologyParameters, opts: EarlyUniverseOptions = {}) {
    this.model = new FriedmannModel({ ...params, includeRadiation: true });
    this.tcmb = params.tcmb;
    const h = params.h0 / 100;
    this.inflationScaleGeV = opts.inflationScaleGeV ?? 1e16;
    this.helium = opts.heliumFraction ?? 0.247;

    // Inflation: H² = V / (3 M̄p²) in natural units.
    const hGeV = Math.sqrt(this.inflationScaleGeV ** 4 / (3 * MPL_REDUCED_GEV ** 2));
    this.hInflation = (hGeV * GEV) / HBAR;
    this.reheatK = (reheatTemperatureGeV(this.inflationScaleGeV) * 1000) * K_PER_MEV;
    const energyDensity = (this.inflationScaleGeV * GEV) ** 4 / (HBAR * C) ** 3; // J/m³
    this.inflationDensity = energyDensity / C ** 2;

    // Comoving radius of the observable universe today: χ = c ∫ da/(a² H).
    const H0 = (params.h0 * 1000) / MPC;
    const aMin = 1e-8;
    const late = adaptiveSimpson((lna) => { const a = Math.exp(lna); return 1 / (a * this.model.E(a)); }, Math.log(aMin), 0, 1e-10).value;
    this.observableRadius = (C / H0) * (this.model.earlyHorizon(aMin) + late);

    // e-folds: the observable patch at the end of inflation, shrunk by e^N, equals the Hubble radius c/H.
    const rEnd = this.observableRadius * this.scaleFactor(this.reheatK);
    this.seedRadius = C / this.hInflation;
    this.efolds = Math.log(rEnd / this.seedRadius);
    this.seedMass = this.inflationDensity * (4 / 3) * Math.PI * this.seedRadius ** 3;
    this.tInflationStart = 1 / this.hInflation;
    this.tInflationEnd = this.tInflationStart + this.efolds / this.hInflation;

    // Hot phase t(T): radiation era with g*(T) when hot, the full Friedmann model once cool. The two are
    // blended in log space across 10⁸–10⁹ K (after e± annihilation both describe the same physics).
    const tRad = (TK: number) => { const m = TK / K_PER_MEV; return 2.42 / Math.sqrt(gStar(m)) / (m * m); };
    this.offset = this.tInflationEnd - tRad(this.reheatK);
    const tFried = (TK: number) => this.model.ageSeconds(this.tcmb / TK);
    for (let lT = Math.log10(this.reheatK); lT >= Math.log10(this.tcmb * 30); lT -= 0.02) {
      const TK = 10 ** lT;
      let t: number;
      if (TK > 1e9) t = tRad(TK) + this.offset;
      else if (TK < 1e8) t = tFried(TK);
      else {
        const w = (9 - lT); // 0 at 10⁹ K, 1 at 10⁸ K
        t = 10 ** ((1 - w) * Math.log10(tRad(TK) + this.offset) + w * Math.log10(tFried(TK)));
      }
      this.table.push({ lt: Math.log10(t), lT });
    }

    // Last scattering, Hu & Sugiyama (1996) eq. E1.
    const ob = params.omegaB * h * h;
    const om = params.omegaM * h * h;
    const g1 = (0.0783 * Math.pow(ob, -0.238)) / (1 + 39.5 * Math.pow(ob, 0.763));
    const g2 = 0.56 / (1 + 21.1 * Math.pow(ob, 1.81));
    this.zStar = 1048 * (1 + 0.00124 * Math.pow(ob, -0.738)) * (1 + g1 * Math.pow(om, g2));
    this.tStar = this.model.ageSeconds(1 / (1 + this.zStar));

    // n/p: equilibrium e^{−Q/kT} until weak freeze-out (~0.8 MeV), then free-neutron decay until BBN.
    // The freeze-out value is set so that decay to t_BBN reproduces the helium fraction passed in:
    // Y = 2 (n/p) / (1 + n/p) at BBN. APPROXIMATION of a full network calculation.
    this.npBBN = this.helium / (2 - this.helium);
    this.npFreeze = this.npBBN * Math.exp(this.tBBN / NEUTRON_LIFETIME);

    const L = Math.log10;
    this.epochs = [
      { id: 'planck', name: 'Planck epoch', from: -44, kind: 'speculative', summary: 'Before 10⁻⁴³ s gravity itself needs a quantum theory we do not have. Nobody knows what happened here, or whether "before" even means anything.' },
      { id: 'inflation', name: 'Inflation', from: L(this.tInflationStart), kind: 'assumed', summary: `A patch far smaller than a proton doubles in size about every ${(Math.LN2 / this.hInflation).toExponential(0)} s. ${this.efolds.toFixed(0)} e-folds later it is ${Math.exp(this.efolds).toExponential(0)} times larger. Quantum jitters are stretched into the seeds of every future galaxy.` },
      { id: 'reheating', name: 'Reheating: the hot Big Bang', from: L(this.tInflationEnd), kind: 'assumed', summary: 'The energy that drove inflation turns into a searing soup of every kind of particle. This is the moment the hot Big Bang begins — everywhere at once, not at a point.' },
      { id: 'qgp', name: 'Quark–gluon plasma', from: L(this.tInflationEnd) + 1, kind: 'speculative', summary: 'Quarks, gluons, leptons and their antiparticles fly at nearly light speed. For every billion antiquarks there are a billion and one quarks; why is still unknown (baryogenesis).' },
      { id: 'electroweak', name: 'Electroweak transition', from: L(this.timeAtTemperature(1.6e15)), kind: 'established', summary: 'The Higgs field switches on. Particles gain mass, and the weak and electromagnetic forces become separate. From here on, every step is physics tested in particle colliders.' },
      { id: 'qcd', name: 'Quarks become protons', from: L(this.timeAtTemperature(1.8e12)), kind: 'established', summary: 'At about 2 trillion kelvin quarks are trapped in threes: protons and neutrons. Antiprotons annihilate almost all the protons, leaving the one-in-a-billion excess that makes up all matter.' },
      { id: 'neutrinos', name: 'Neutrinos break free', from: L(this.timeAtTemperature(1.2e10)), kind: 'established', summary: 'Neutrinos stop interacting and stream away. They still fill space today as a background 1.95 K cold. Neutron–proton conversions freeze; free neutrons start to decay.' },
      { id: 'annihilation', name: 'Electrons and positrons annihilate', from: L(this.timeAtTemperature(4e9)), kind: 'established', summary: 'Light can no longer make electron–positron pairs. They annihilate, heating the photons, and leave one electron for every proton.' },
      { id: 'bbn', name: 'The first nuclei', from: L(this.timeAtTemperature(1.2e9)), kind: 'established', summary: `In about three minutes every surviving neutron is locked into helium. Result: ${(this.helium * 100).toFixed(1)}% helium by mass, the rest hydrogen, with traces of deuterium and lithium — exactly what astronomers measure in the oldest gas.` },
      { id: 'plasma', name: 'The glowing fog', from: L(this.timeAtTemperature(3e8)), kind: 'established', summary: 'For hundreds of thousands of years light cannot travel far: it bounces off free electrons. The universe is a hot, opaque, almost perfectly smooth glowing gas.' },
      { id: 'recombination', name: 'Recombination: first light', from: L(this.timeAtTemperature(this.tcmb * 1.6 * (1 + this.zStar))), kind: 'established', summary: `At about ${(this.tcmb * (1 + this.zStar)).toFixed(0)} K electrons settle onto nuclei and the fog clears. That released light still arrives today, stretched ${(1 + this.zStar).toFixed(0)} times into microwaves: the cosmic microwave background.` },
      { id: 'dark-ages', name: 'Dark ages', from: L(this.tStar * 2.5), kind: 'established', summary: 'The glow reddens into infrared and the universe goes dark. Gravity quietly pulls the slightly denser regions together. In a hundred million years the first stars will ignite.' },
    ];
  }

  /** Scale factor relative to today, a = (g*s,0 / g*s)^{1/3} T₀/T (entropy conservation). */
  scaleFactor(TK: number): number {
    return Math.cbrt(3.91 / Math.max(3.91, gStar(TK / K_PER_MEV) * (TK > 5e9 ? 1 : 3.91 / 3.36))) * (this.tcmb / TK);
  }

  /** Cosmic time (s) at which the photon temperature is TK. */
  timeAtTemperature(TK: number): number {
    const lT = Math.log10(TK);
    const tab = this.table;
    if (lT >= tab[0]!.lT) return 10 ** tab[0]!.lt;
    for (let i = 1; i < tab.length; i++) {
      if (tab[i]!.lT <= lT) {
        const a = tab[i - 1]!;
        const b = tab[i]!;
        const f = (lT - a.lT) / (b.lT - a.lT);
        return 10 ** (a.lt + f * (b.lt - a.lt));
      }
    }
    return this.model.ageSeconds(this.tcmb / TK);
  }

  /** Photon temperature (K) at cosmic time t (s), after inflation. */
  temperatureAt(t: number): number {
    const lt = Math.log10(t);
    const tab = this.table;
    if (lt <= tab[0]!.lt) return 10 ** tab[0]!.lT;
    for (let i = 1; i < tab.length; i++) {
      if (tab[i]!.lt >= lt) {
        const a = tab[i - 1]!;
        const b = tab[i]!;
        const f = (lt - a.lt) / (b.lt - a.lt);
        return 10 ** (a.lT + f * (b.lT - a.lT));
      }
    }
    // late: invert the Friedmann age
    const tau = t * this.model.derived.h0PerSecond;
    return this.tcmb / this.model.aOfTau(tau);
  }

  epochAt(t: number): Epoch {
    const lt = Math.log10(t);
    let e = this.epochs[0]!;
    for (const x of this.epochs) if (lt >= x.from) e = x;
    return e;
  }

  /** The state of the universe at cosmic time t, s. */
  at(t: number): EarlyState {
    const epoch = this.epochAt(t);
    const smooth = (x: number) => { const s = Math.min(1, Math.max(0, x)); return s * s * (3 - 2 * s); };
    if (t < this.tInflationEnd) {
      const f = Math.max(0, (t - this.tInflationStart) / (this.tInflationEnd - this.tInflationStart));
      return {
        t, temperature: NaN, energyEV: (this.inflationScaleGeV * 1e9), radius: this.seedRadius * Math.exp(this.efolds * f),
        density: this.inflationDensity, peakWavelength: NaN, inflation: f, neutronToProton: NaN, helium: 0, transparency: 0,
        antiquarks: 1, positrons: 1, confinement: 0, epoch,
      };
    }
    const T = this.temperatureAt(t);
    const mev = T / K_PER_MEV;
    const a = this.scaleFactor(T);
    const radiation = ((Math.PI ** 2 / 30) * gStar(mev) * (K_B * T) ** 4) / (HBAR * C) ** 3 / C ** 2;
    const matter = T < 1e9 ? this.model.criticalDensity(1) * this.model.params.omegaM / a ** 3 : 0;
    // n/p
    let np: number;
    const tFreeze = this.timeAtTemperature(0.8 * K_PER_MEV);
    if (T > 2e12) np = NaN;
    else if (t < tFreeze) np = Math.max(this.npFreeze, Math.exp(-Q_NP / mev));
    else np = this.npFreeze * Math.exp(-Math.min(t, this.tBBN) / NEUTRON_LIFETIME);
    const bbn = smooth((Math.log10(t) - Math.log10(this.tBBN) + 0.35) / 0.5);
    const tStarLog = Math.log10(this.tStar);
    return {
      t, temperature: T, energyEV: (K_B * T) / 1.602176634e-19, radius: this.observableRadius * a, density: radiation + matter,
      peakWavelength: 2.897771955e-3 / T, inflation: 1, neutronToProton: np, helium: this.helium * bbn,
      transparency: smooth((Math.log10(t) - tStarLog + 0.25) / 0.45),
      antiquarks: 1 - smooth((Math.log10(1.8e12) - Math.log10(T)) / 0.6),
      positrons: 1 - smooth((Math.log10(6e9) - Math.log10(T)) / 0.7),
      confinement: smooth((Math.log10(2.2e12) - Math.log10(T)) / 0.25),
      epoch,
    };
  }

  /** log10 range of the story: from the Planck time to the start of the dark ages. */
  get span(): [number, number] {
    return [Math.log10(PLANCK_TIME), Math.log10(this.tStar * 4)];
  }
}
