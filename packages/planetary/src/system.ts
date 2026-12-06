import { AU, M_EARTH, M_SUN, quantity, type Quantity } from '@genesis/core';
import { Rng, sampleNormal } from '@genesis/mathematics';
import type { SurfaceKind, SurfaceSpec } from '@genesis/procedural';
import {
  bulkDensity,
  chenKippingRadius,
  equilibriumTemperature,
  escapeVelocity,
  greenhouseSurfaceTemperature,
  insolation,
  kopparapuHabitableZone,
  orbitalPeriodYears,
  retainsAtmosphere,
  surfaceGravity,
  tidalLockTimeYears,
  type HabitableZone,
} from './physics.ts';

/**
 * Planet formation, semi-analytic (APPROXIMATION), in the spirit of population-synthesis models
 * (Kokubo & Ida 2002; Ida & Lin 2004):
 *
 * 1. Disk: minimum-mass solar nebula profiles (Hayashi 1981), Σ_solid = 7.1 r⁻³ᐟ² g cm⁻² (×4.2 for
 *    ice beyond the snow line), Σ_gas = 1700 r⁻³ᐟ², T = 280 r⁻¹ᐟ² (L/L☉)¹ᐟ⁴ K, scaled by a disk-mass
 *    factor (log-normal, ∝ M_star) and the host metallicity. Disk lifetime log-normal, median 3 Myr
 *    (Haisch, Lada & Lada 2001).
 * 2. Oligarchic growth: protoplanets reach the isolation mass M_iso = (2π a² b Σ_s)^{3/2} / (3 M_star)^{1/2}
 *    with spacing b = 10 Hill radii, on the Ida & Lin (2004) timescale
 *    τ ≈ 1.2×10⁵ yr η_d⁻¹ η_g^{−2/5} a^{27/10} (M/M⊕)^{1/3} (M_star/M☉)^{−1/6}; slower ones stay smaller.
 * 3. Gas giants: a core that reaches 10 M⊕ before the gas disk disperses accretes gas up to a few
 *    times the thermal gap-opening mass 3h³M_star, and clears its neighbourhood.
 * 4. Giant impacts and scattering after the gas is gone: neighbours closer than 30 mutual Hill radii merge.
 * Not modelled: migration (so no hot Jupiters), moons, resonances, long-term dynamical evolution.
 */

export interface HostStar {
  readonly name: string;
  readonly massSun: number;
  readonly luminositySun: number;
  readonly teff: number;
  readonly radiusSun: number;
  readonly ageGyr: number;
  /** Metallicity relative to solar (Z/Z☉). */
  readonly metallicity: number;
}

export type Composition = 'rocky' | 'icy' | 'ice-giant' | 'gas-giant';

export interface Planet {
  readonly name: string;
  readonly aAU: number;
  readonly eccentricity: number;
  readonly inclinationDeg: number;
  /** Mean anomaly at t = 0 (radians), for drawing orbits. */
  readonly phase: number;
  readonly massEarth: number;
  readonly radiusEarth: number;
  readonly periodYears: number;
  readonly insolation: number;
  readonly albedo: number;
  readonly tEq: number;
  readonly tSurface: number;
  readonly gravity: number;
  readonly vEscape: number;
  readonly density: number;
  readonly composition: Composition;
  readonly atmosphere: boolean;
  readonly tidallyLocked: boolean;
  readonly inHabitableZone: boolean;
  readonly potentiallyHabitable: boolean;
  readonly surface: SurfaceSpec;
  /** Formation record. */
  readonly formation: { readonly growthTimeYr: number; readonly giantCore: boolean; readonly mergers: number };
}

export interface Disk {
  readonly massFactor: number;
  readonly innerAU: number;
  readonly outerAU: number;
  readonly snowLineAU: number;
  readonly lifetimeMyr: number;
  /** Whether the gas disk is still present at the star's current age. */
  readonly present: boolean;
  /** Σ_solid and Σ_gas at 1 AU, g/cm². */
  readonly sigmaSolid1AU: number;
  readonly sigmaGas1AU: number;
}

export interface Belt {
  readonly innerAU: number;
  readonly outerAU: number;
  readonly massEarth: number;
  readonly icy: boolean;
}

export interface PlanetarySystem {
  readonly id: string;
  readonly star: HostStar;
  readonly disk: Disk;
  readonly habitableZone: HabitableZone;
  readonly planets: readonly Planet[];
  readonly belts: readonly Belt[];
}

const SIGMA_S_MMSN = 7.1;
const SIGMA_G_MMSN = 1700;
const ICE_FACTOR = 4.2;
const B_OLIGARCH = 10;
const B_FINAL = 30;
const CRITICAL_CORE = 10; // M⊕
const PLANET_MIN_MASS = 0.01; // M⊕; smaller bodies are counted in belts

const AU_CM = AU * 100;
const M_SUN_G = M_SUN * 1000;
const M_EARTH_G = M_EARTH * 1000;

function hill(mEarth: number, aAU: number, mStarSun: number): number {
  return aAU * Math.cbrt((mEarth * M_EARTH) / (3 * mStarSun * M_SUN));
}

/** Isolation mass (M⊕) for surface density Σ (g/cm²) at a (AU) with spacing b Hill radii. */
export function isolationMass(sigma: number, aAU: number, starMassSun: number, b = B_OLIGARCH): number {
  const x = 2 * Math.PI * (aAU * AU_CM) ** 2 * b * sigma;
  return Math.pow(x, 1.5) / Math.sqrt(3 * starMassSun * M_SUN_G) / M_EARTH_G;
}

/** Ida & Lin (2004) oligarchic core growth timescale, years. */
export function coreGrowthTime(mEarth: number, aAU: number, starMassSun: number, etaDust: number, etaGas: number): number {
  return 1.2e5 * Math.pow(etaDust, -1) * Math.pow(etaGas, -0.4) * Math.pow(aAU, 2.7) * Math.cbrt(mEarth) * Math.pow(starMassSun, -1 / 6);
}

const lognormal = (rng: Rng, median: number, sigmaLn: number) => median * Math.exp(sigmaLn * sampleNormal(rng));
const rayleigh = (rng: Rng, sigma: number) => sigma * Math.sqrt(-2 * Math.log(1 - rng.next()));

export function generateSystem(id: string, seed: string, star: HostStar): PlanetarySystem {
  const rng = Rng.fromSeed(`${seed}/${id}/planets`);
  const L = star.luminositySun;
  const M = star.massSun;
  const Z = Math.max(0.01, star.metallicity);
  const massFactor = lognormal(rng, 1, 1.0) * M; // ≈ 0.43 dex scatter, like observed disk masses
  const snow = Math.pow(280 / 170, 2) * Math.sqrt(L);
  // Inner edge: dust sublimation (1500 K) or magnetospheric truncation (~0.05 AU), whichever is farther.
  const inner = Math.max(Math.pow(280 / 1500, 2) * Math.sqrt(L), 0.05 * Math.cbrt(M));
  const outer = 30 * Math.sqrt(M);
  const lifetimeMyr = lognormal(rng, 3, 0.6);
  const ageYr = star.ageGyr * 1e9;
  const disk: Disk = {
    massFactor,
    innerAU: inner,
    outerAU: outer,
    snowLineAU: snow,
    lifetimeMyr,
    present: ageYr < lifetimeMyr * 1e6,
    sigmaSolid1AU: SIGMA_S_MMSN * massFactor * Z * (1 > snow ? ICE_FACTOR : 1),
    sigmaGas1AU: SIGMA_G_MMSN * massFactor,
  };
  const sigmaSolid = (a: number) => SIGMA_S_MMSN * massFactor * Z * Math.pow(a, -1.5) * (a > snow ? ICE_FACTOR : 1);

  // 1–2. Oligarchs, limited by growth time.
  interface Body { a: number; m: number; giant: boolean; tGrow: number; mergers: number; icy: boolean }
  let bodies: Body[] = [];
  for (let a = inner; a < outer; ) {
    const mIso = isolationMass(sigmaSolid(a), a, M);
    const eta = massFactor * Z; // Σ_solid relative to the MMSN at the same radius
    const tIso = coreGrowthTime(mIso, a, M, eta, massFactor);
    const tAvail = Math.min(ageYr, 1e9);
    const m = tIso <= tAvail ? mIso : mIso * Math.pow(tAvail / tIso, 3);
    let giant = false;
    if (mIso >= CRITICAL_CORE && coreGrowthTime(CRITICAL_CORE, a, M, eta, massFactor) < Math.min(lifetimeMyr * 1e6, ageYr)) giant = true;
    bodies.push({ a, m, giant, tGrow: tIso, mergers: 0, icy: a > snow });
    a += B_OLIGARCH * hill(mIso, a, M);
  }

  // 3. Gas accretion onto critical cores, then clearing of their feeding zones.
  for (const b of bodies) {
    if (!b.giant) continue;
    const h = 0.034 * Math.pow(b.a, 0.25) * Math.pow(L, 0.125) / Math.sqrt(M);
    const thermal = 3 * h ** 3 * M * (M_SUN / M_EARTH);
    b.m = Math.max(CRITICAL_CORE * 3, thermal * Math.pow(10, rng.uniform(0, 1.2)));
  }
  for (const g of bodies.filter((b) => b.giant)) {
    bodies = bodies.filter((b) => b === g || b.giant || Math.abs(b.a - g.a) > 5 * hill(g.m, g.a, M));
  }

  // 4. Giant impacts: merge pairs closer than B_FINAL mutual Hill radii, closest first.
  for (let guard = 0; guard < 1000; guard++) {
    let worst = -1;
    let worstSep = Infinity;
    for (let i = 0; i + 1 < bodies.length; i++) {
      const p = bodies[i], q = bodies[i + 1];
      const rhm = ((p.a + q.a) / 2) * Math.cbrt(((p.m + q.m) * M_EARTH) / (3 * M * M_SUN));
      const sep = (q.a - p.a) / rhm;
      if (sep < B_FINAL && sep < worstSep) [worst, worstSep] = [i, sep];
    }
    if (worst < 0) break;
    const p = bodies[worst], q = bodies[worst + 1];
    const m = p.m + q.m;
    bodies.splice(worst, 2, { a: (p.a * p.m + q.a * q.m) / m, m, giant: p.giant || q.giant, tGrow: Math.max(p.tGrow, q.tGrow), mergers: p.mergers + q.mergers + 1, icy: (p.icy ? p.m : 0) + (q.icy ? q.m : 0) > m / 2 });
  }

  // Leftover small bodies form belts.
  const belts: Belt[] = [];
  const planetsRaw: Body[] = [];
  for (const b of bodies) {
    if (b.m >= PLANET_MIN_MASS) planetsRaw.push(b);
    else {
      const last = belts[belts.length - 1];
      if (last && last.icy === b.icy && b.a / last.outerAU < 1.6) belts[belts.length - 1] = { ...last, outerAU: b.a, massEarth: last.massEarth + b.m };
      else belts.push({ innerAU: b.a, outerAU: b.a, massEarth: b.m, icy: b.icy });
    }
  }

  const hz = kopparapuHabitableZone(L, star.teff);
  const letters = 'bcdefghijklmnopqrstuvwxyz';
  const planets: Planet[] = planetsRaw.map((b, i) => {
    const composition: Composition = b.giant ? 'gas-giant' : b.m >= 5 && b.icy ? 'ice-giant' : b.icy ? 'icy' : 'rocky';
    const radius = chenKippingRadius(b.m);
    const albedo = composition === 'icy' ? 0.5 : composition === 'gas-giant' ? 0.34 : 0.3;
    const S = insolation(L, b.a);
    const tEq = equilibriumTemperature(L, b.a, albedo);
    const vEsc = escapeVelocity(b.m, radius);
    const giantLike = composition === 'gas-giant' || composition === 'ice-giant';
    const atmosphere = giantLike || retainsAtmosphere(S, vEsc);
    const tSurface = atmosphere && !giantLike ? greenhouseSurfaceTemperature(tEq, 1) : tEq;
    const inHz = b.a >= hz.inner && b.a <= hz.outer;
    const liquid = !giantLike && atmosphere && tSurface > 273 && tSurface < 373;
    const ocean = liquid ? rng.uniform(0.35, 0.85) : composition === 'icy' ? rng.uniform(0.3, 0.9) : 0;
    const iceCover = giantLike ? 0 : iceCoverAt(tSurface);
    const surfaceKind = classifySurface(composition, tSurface, atmosphere, liquid);
    const tLock = tidalLockTimeYears(b.m, radius, b.a, M);
    return {
      name: `${star.name} ${letters[i] ?? String(i)}`,
      aAU: b.a,
      eccentricity: Math.min(0.6, rayleigh(rng, b.giant ? 0.05 : 0.02)),
      inclinationDeg: rayleigh(rng, 1.5),
      phase: rng.uniform(0, 2 * Math.PI),
      massEarth: b.m,
      radiusEarth: radius,
      periodYears: orbitalPeriodYears(b.a, M),
      insolation: S,
      albedo,
      tEq,
      tSurface,
      gravity: surfaceGravity(b.m, radius),
      vEscape: vEsc,
      density: bulkDensity(b.m, radius),
      composition,
      atmosphere,
      tidallyLocked: tLock < ageYr,
      inHabitableZone: inHz,
      potentiallyHabitable: inHz && composition === 'rocky' && atmosphere && b.m >= 0.3 && b.m <= 5,
      surface: { seed: `${seed}/${id}/${i}`, kind: surfaceKind, oceanFraction: ocean, iceCover, reliefMetres: Math.min(20000, 9000 / Math.max(0.2, surfaceGravity(b.m, radius) / 9.81)) },
      formation: { growthTimeYr: b.tGrow, giantCore: b.giant, mergers: b.mergers },
    };
  });

  return { id, star, disk, habitableZone: hz, planets, belts };
}

/** Polar ice extent for a surface temperature (FICTIONAL appearance thresholds; Earth ≈ 0.15 at 288 K). */
export function iceCoverAt(tSurface: number): number {
  return tSurface < 230 ? 1 : tSurface < 273 ? 0.45 : tSurface < 295 ? 0.15 : 0;
}

/** Surface archetype from the physical state. */
export function classifySurface(composition: Composition, tSurface: number, atmosphere: boolean, liquid: boolean): SurfaceKind {
  return composition === 'gas-giant' ? 'gas-giant'
    : composition === 'ice-giant' ? 'ice-giant'
    : tSurface > 700 ? 'lava'
    : composition === 'icy' ? 'icy'
    : !atmosphere ? 'airless'
    : liquid ? 'temperate'
    : tSurface >= 373 ? 'desert'
    : 'frozen';
}

const MODEL = 'planetary.formation';

/** Quantities for the planet inspector, each tagged with its model kind. */
export function planetQuantities(p: Planet): Record<string, Quantity> {
  return {
    semiMajorAxis: quantity(p.aAU, 'AU', 'approximation', MODEL, { note: 'Formation location; no migration.' }),
    period: quantity(p.periodYears * 365.25, 'days', 'established', 'planetary.kepler', { note: "Kepler's third law." }),
    eccentricity: quantity(p.eccentricity, '', 'statistical', MODEL, { note: 'Rayleigh-distributed (σ = 0.02 rocky, 0.05 giants).' }),
    mass: quantity(p.massEarth, 'M⊕', 'approximation', MODEL),
    radius: quantity(p.radiusEarth, 'R⊕', 'statistical', 'planetary.chen-kipping-2017', { note: 'Mean mass–radius relation; real planets scatter by ~5–15%.' }),
    density: quantity(p.density, 'g/cm³', 'statistical', 'planetary.chen-kipping-2017'),
    gravity: quantity(p.gravity, 'm/s²', 'established', 'planetary.newton', { note: 'GM/R² for the mass and radius above.' }),
    escapeVelocity: quantity(p.vEscape, 'km/s', 'established', 'planetary.newton'),
    insolation: quantity(p.insolation, 'S⊕', 'established', 'planetary.inverse-square'),
    equilibriumTemperature: quantity(p.tEq, 'K', 'approximation', 'planetary.energy-balance', { note: `Bond albedo ${p.albedo} assumed; full heat redistribution.` }),
    surfaceTemperature: quantity(p.tSurface, 'K', 'approximation', 'planetary.grey-greenhouse', {
      note: p.atmosphere && p.composition !== 'gas-giant' && p.composition !== 'ice-giant' ? 'Grey Eddington greenhouse with assumed IR optical depth τ = 1.' : 'No greenhouse term (no atmosphere, or giant planet: temperature at the cloud tops).',
    }),
  };
}
