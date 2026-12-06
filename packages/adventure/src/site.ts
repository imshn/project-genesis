import { AU, R_EARTH, R_SUN, quantity, type Quantity } from '@genesis/core';
import { Rng } from '@genesis/mathematics';
import { Noise3, PlanetSurface } from '@genesis/procedural';
import type { HostStar, Planet, PlanetarySystem } from '@genesis/planetary';
import { EARTH_CRUST_MASS_FRACTION, element } from '@genesis/chemistry';

/** Earth's standard gravity (m/s², exact by definition). */
export const G0 = 9.80665;
/** Mass of the player's rover, kg (a game design value). */
export const ROVER_MASS = 180;
/** Take-off speed of the rover's hop thrusters, chosen to give a 0.5 m hop on Earth: √(2 g₀ h). */
export const JUMP_SPEED = Math.sqrt(2 * G0 * 0.5);

/** Half-width of the explorable patch, metres. */
export const PATCH_HALF = 256;

export interface SampleSite {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly kind: 'rock' | 'ice' | 'regolith';
  /** Mass fractions by element symbol (sum 1), plus "H2O" for water ice. */
  readonly composition: Readonly<Record<string, number>>;
}

export interface VolatileState {
  readonly formula: string;
  readonly name: string;
  readonly phase: 'solid' | 'liquid' | 'gas';
}

export interface LandingSite {
  readonly id: string;
  readonly planet: Planet;
  readonly star: HostStar;
  readonly surface: PlanetSurface;
  /** Unit vector of the landing point on the planet. */
  readonly direction: readonly [number, number, number];
  readonly gravity: number;
  readonly samples: readonly SampleSite[];
  /** Height (m) of standing liquid in the patch, or null when there is none. */
  readonly liquidLevel: number | null;
  readonly liquid: 'water' | 'lava' | null;
  readonly skyColor: readonly [number, number, number];
  /** Direction towards the star in local coordinates (x east, y up, z north). */
  readonly sunDirection: readonly [number, number, number];
  readonly starAngularDiameterDeg: number;
  height(x: number, z: number): number;
  quantities(): Record<string, Quantity>;
  volatiles(): VolatileState[];
}

/**
 * Volatile phase changes at 1 atm (CRC Handbook). CO₂ sublimes at 1 atm.
 * APPROXIMATION when applied to other surface pressures.
 */
export const VOLATILES: readonly { formula: string; name: string; melt: number; boil: number }[] = [
  { formula: 'H2O', name: 'water', melt: 273.15, boil: 373.12 },
  { formula: 'CO2', name: 'carbon dioxide', melt: 194.7, boil: 194.7 },
  { formula: 'NH3', name: 'ammonia', melt: 195.4, boil: 239.8 },
  { formula: 'CH4', name: 'methane', melt: 90.7, boil: 111.7 },
  { formula: 'N2', name: 'nitrogen', melt: 63.15, boil: 77.36 },
];

export function volatilePhase(v: { melt: number; boil: number }, T: number): 'solid' | 'liquid' | 'gas' {
  return T < v.melt ? 'solid' : T < v.boil ? 'liquid' : 'gas';
}

/** Height of a jump with the Earth-standard take-off speed: h = v²/(2g). ESTABLISHED (ballistics, no drag). */
export function jumpHeight(gravity: number): number {
  return (JUMP_SPEED * JUMP_SPEED) / (2 * gravity);
}

/** Angular diameter of the star seen from the planet: 2 atan(R_star / a). ESTABLISHED. */
export function starAngularDiameterDeg(star: HostStar, aAU: number): number {
  return (2 * Math.atan((star.radiusSun * R_SUN) / (aAU * AU)) * 180) / Math.PI;
}

export function canLandOn(p: Planet): boolean {
  return p.composition === 'rocky' || p.composition === 'icy';
}

/**
 * Builds the explorable patch around a landing point. The macro terrain is the planet's own
 * procedural surface (same one drawn in the system view); metre-scale relief is added by local
 * noise. Both are FICTIONAL appearance; gravity, temperature and star size come from the planet
 * model. Deterministic in (universe seed, system, planet).
 */
export function createLandingSite(system: PlanetarySystem, planetIndex: number, universeSeed: string | number): LandingSite {
  const planet = system.planets[planetIndex];
  if (!planet || !canLandOn(planet)) throw new Error('There is no solid surface to land on.');
  const star = system.star;
  const id = `${universeSeed}/${star.name}/${planet.name}`;
  const rng = Rng.fromSeed(`landing:${id}`);
  const surface = new PlanetSurface(planet.surface);
  // Pick a dry landing point (try deterministic random directions).
  let dir: [number, number, number] = [0, 0, 1];
  for (let i = 0; i < 64; i++) {
    const u = rng.uniform(-0.8, 0.8);
    const th = rng.uniform(0, 2 * Math.PI);
    const s = Math.sqrt(1 - u * u);
    const d: [number, number, number] = [s * Math.cos(th), u, s * Math.sin(th)];
    dir = d;
    if (surface.elevation(d[0], d[1], d[2]) > surface.seaLevel + 0.03) break;
  }
  const radius = planet.radiusEarth * R_EARTH;
  // Tangent basis: east = normalize(up × dir), north = dir × east.
  const east = normalize(cross([0, 1, 0], dir));
  const north = cross(dir, east);
  const relief = planet.surface.reliefMetres;
  const local = new Noise3(`local:${id}`);
  const localAmp = Math.max(6, Math.min(40, relief * 0.004));
  const macroAt = (x: number, z: number) => {
    const d = normalize([dir[0] + (east[0] * x + north[0] * z) / radius, dir[1] + (east[1] * x + north[1] * z) / radius, dir[2] + (east[2] * x + north[2] * z) / radius]);
    return surface.elevation(d[0], d[1], d[2]);
  };
  const e0 = macroAt(0, 0);
  const height = (x: number, z: number) => {
    const macro = (macroAt(x, z) - e0) * relief;
    const hills = local.fbm(x / 180, 0.37, z / 180, 5) * localAmp;
    const rocks = local.ridged(x / 23, 4.1, z / 23, 3) * localAmp * 0.12;
    // Flatten the landing spot.
    const flat = Math.min(1, Math.hypot(x, z) / 24);
    return (macro + hills + rocks) * flat + (1 - flat) * 0;
  };
  // Standing liquid: water oceans on temperate worlds, lava on lava worlds, if the patch dips below sea level.
  const liquid: LandingSite['liquid'] = planet.surface.kind === 'lava' ? 'lava' : planet.surface.oceanFraction > 0 && planet.tSurface > 273.15 && planet.tSurface < 373 ? 'water' : null;
  const liquidLevel = liquid ? (surface.seaLevel - e0) * relief - localAmp * 0.6 : null;

  const samples: SampleSite[] = [];
  const kinds = baseKinds(planet);
  for (let i = 0; i < 14; i++) {
    const r = i === 0 ? 7 : rng.uniform(15, PATCH_HALF * 0.85);
    const th = i === 0 ? Math.PI / 2 : rng.uniform(0, 2 * Math.PI);
    const x = i === 0 ? 0 : r * Math.cos(th);
    const z = i === 0 ? r : r * Math.sin(th);
    if (liquidLevel != null && height(x, z) < liquidLevel) continue;
    const kind = kinds[Math.floor(rng.next() * kinds.length)];
    samples.push({ id: `${id}#${i}`, x, z, kind, composition: sampleComposition(kind, planet, rng.fork(`sample${i}`)) });
  }

  const sunDirection = normalize([0.35, 0.55 + 0.4 * rng.next(), 0.6]);
  const skyColor = skyFor(planet, star);
  const gravity = planet.gravity;
  const angular = starAngularDiameterDeg(star, planet.aAU);
  return {
    id, planet, star, surface, direction: dir, gravity, samples, liquidLevel, liquid, skyColor, sunDirection,
    starAngularDiameterDeg: angular,
    height,
    quantities: () => ({
      gravity: quantity(gravity, 'm/s²', 'established', 'planetary.newton', { note: 'GM/R² for this planet.' }),
      gravityEarth: quantity(gravity / G0, 'g', 'established', 'planetary.newton'),
      jump: quantity(jumpHeight(gravity), 'm', 'established', 'adventure.ballistics', { note: 'h = v²/2g. The hop thrusters give the take-off speed of a 0.5 m hop on Earth (3.13 m/s, a game design choice); no air drag.' }),
      weight: quantity(ROVER_MASS * gravity, 'N', 'established', 'adventure.weight', { note: `m g for the ${ROVER_MASS} kg rover.` }),
      temperature: quantity(planet.tSurface, 'K', 'approximation', 'planetary.greenhouse'),
      escape: quantity(planet.vEscape, 'km/s', 'established', 'planetary.escape'),
      star: quantity(angular, '°', 'established', 'adventure.angular-size', { note: 'The Sun seen from Earth is 0.533°.' }),
      year: quantity(planet.periodYears * 365.25, 'days', 'established', 'planetary.kepler'),
    }),
    volatiles: () => VOLATILES.map((v) => ({ formula: v.formula, name: v.name, phase: volatilePhase(v, planet.tSurface) })),
  };
}

function baseKinds(p: Planet): SampleSite['kind'][] {
  if (p.composition === 'icy' || p.surface.kind === 'icy') return ['ice', 'ice', 'regolith'];
  if (p.surface.kind === 'frozen') return ['rock', 'ice', 'regolith'];
  if (p.surface.kind === 'airless') return ['regolith', 'regolith', 'rock'];
  return ['rock', 'rock', 'regolith'];
}

/**
 * Sample composition: Earth's crustal mass fractions with log-normal scatter (σ_ln = 0.35) per
 * element, plus water ice for icy samples, renormalised. STATISTICAL; a stand-in until a
 * geochemical differentiation model exists.
 */
export function sampleComposition(kind: SampleSite['kind'], planet: Planet, rng: Rng): Record<string, number> {
  const out: Record<string, number> = {};
  let total = 0;
  for (const [el, f] of Object.entries(EARTH_CRUST_MASS_FRACTION)) {
    const z = Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
    let v = f * Math.exp(0.35 * z);
    if (kind === 'regolith' && (el === 'Fe' || el === 'Mg')) v *= 1.5; // space-weathered, mafic-rich fines
    if (planet.tSurface > 700 && (el === 'Na' || el === 'K' || el === 'S')) v *= 0.2; // volatile loss on hot worlds
    out[el] = v;
    total += v;
  }
  const ice = kind === 'ice' ? rng.uniform(0.55, 0.92) : planet.tSurface < 273 && kind === 'regolith' ? rng.uniform(0, 0.15) : 0;
  for (const k of Object.keys(out)) out[k] = (out[k] / total) * (1 - ice);
  if (ice > 0) out.H2O = ice;
  return out;
}

function skyFor(p: Planet, star: HostStar): [number, number, number] {
  if (!p.atmosphere) return [0.01, 0.012, 0.02];
  // Rayleigh-like blue tinted by the star's colour; dimmer with lower insolation. APPROXIMATION.
  const t = star.teff;
  const warm = Math.max(0, Math.min(1, (6500 - t) / 4000));
  const b = Math.max(0.15, Math.min(1, Math.sqrt(p.insolation)));
  return [(0.35 + 0.45 * warm) * b, (0.55 + 0.1 * warm) * b, (0.9 - 0.35 * warm) * b];
}

function cross(a: readonly number[], b: readonly number[]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize(v: readonly number[]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Molar composition for the scanner (mole fractions from mass fractions). */
export function moleFractions(massFractions: Readonly<Record<string, number>>): Record<string, number> {
  const mol: Record<string, number> = {};
  let total = 0;
  for (const [k, f] of Object.entries(massFractions)) {
    const m = k === 'H2O' ? 18.015 : element(k).atomicMass;
    mol[k] = f / m;
    total += mol[k];
  }
  for (const k of Object.keys(mol)) mol[k] /= total;
  return mol;
}
