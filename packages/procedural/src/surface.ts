import { Noise3 } from './noise.ts';

/** Surface archetypes; chosen from the planet's physical state by @genesis/planetary. */
export type SurfaceKind = 'lava' | 'desert' | 'temperate' | 'frozen' | 'icy' | 'airless' | 'gas-giant' | 'ice-giant';

export interface SurfaceSpec {
  readonly seed: string;
  readonly kind: SurfaceKind;
  /** Fraction of the surface below sea level (0 = dry). */
  readonly oceanFraction: number;
  /** Polar ice extent 0..1 (0 = none, 1 = snowball). */
  readonly iceCover: number;
  /** Relief amplitude in metres (used by terrain meshes). */
  readonly reliefMetres: number;
  /**
   * Colour of photosynthetic life, or absent for a lifeless world. Set only once a biosphere has
   * actually survived on the planet, so land is never painted green without a living simulation.
   */
  readonly vegetation?: Rgb | null;
}

export type Rgb = [number, number, number];

/**
 * Procedural planet surface: elevation and colour as functions of direction on the unit sphere.
 * FICTIONAL appearance driven by physical inputs (temperature, water, ice) from the planet model.
 * Deterministic: the same spec always gives the same planet.
 */
export class PlanetSurface {
  private readonly noise: Noise3;
  private readonly detail: Noise3;
  readonly seaLevel: number;

  constructor(readonly spec: SurfaceSpec) {
    this.noise = new Noise3(spec.seed);
    this.detail = new Noise3(`${spec.seed}/detail`);
    // Elevation noise is ~symmetric around 0; pick the level that floods `oceanFraction` of it.
    this.seaLevel = spec.oceanFraction <= 0 ? -2 : inverseNormalApprox(spec.oceanFraction) * 0.32;
  }

  /** Elevation in roughly [−1, 1] for a unit direction (x, y, z). */
  elevation(x: number, y: number, z: number): number {
    const s = this.spec;
    if (s.kind === 'gas-giant' || s.kind === 'ice-giant') return 0;
    const continents = this.noise.fbm(x * 1.6, y * 1.6, z * 1.6, 5);
    const mountains = this.detail.ridged(x * 4.2, y * 4.2, z * 4.2, 5);
    let e = continents * 1.1 + (mountains - 0.35) * 0.45 * Math.max(0, continents + 0.15);
    if (s.kind === 'airless') {
      // Craters: inverted bowls from a cellular-like threshold on high-frequency noise.
      const c = this.detail.noise(x * 9, y * 9, z * 9);
      if (c > 0.45) e -= (c - 0.45) * 1.2;
    }
    return Math.max(-1, Math.min(1, e));
  }

  /** Surface colour (linear RGB 0..1). */
  color(x: number, y: number, z: number): Rgb {
    const s = this.spec;
    const lat = Math.abs(y);
    if (s.kind === 'gas-giant' || s.kind === 'ice-giant') {
      const turb = this.noise.fbm(x * 2, y * 8, z * 2, 4) * 0.35;
      const band = 0.5 + 0.5 * Math.sin((y + turb) * 18);
      return s.kind === 'gas-giant'
        ? mix([0.78, 0.62, 0.45], [0.95, 0.9, 0.8], band)
        : mix([0.35, 0.6, 0.85], [0.6, 0.82, 0.95], band * 0.6);
    }
    const e = this.elevation(x, y, z);
    const ice = lat > 1 - s.iceCover * 0.9 || (s.iceCover > 0.9 && e > -1);
    if (e < this.seaLevel) {
      if (ice) return [0.85, 0.9, 0.95];
      const depth = Math.min(1, (this.seaLevel - e) * 3);
      return s.kind === 'lava' ? mix([1, 0.45, 0.1], [0.5, 0.08, 0.02], depth) : mix([0.12, 0.38, 0.55], [0.03, 0.1, 0.28], depth);
    }
    if (ice) return [0.92, 0.95, 0.98];
    const h = (e - this.seaLevel) / (1 - this.seaLevel);
    switch (s.kind) {
      case 'lava':
        return mix([0.22, 0.12, 0.1], [0.08, 0.06, 0.06], h);
      case 'desert':
        return this.living(mix([0.82, 0.62, 0.38], [0.55, 0.35, 0.22], h), x, y, z, lat, h, 0.2);
      case 'temperate': {
        // Bare basalt and wet soil until life arrives.
        const soil = mix([0.42, 0.38, 0.33], [0.3, 0.28, 0.27], this.detail.fbm(x * 6, y * 6, z * 6, 3) * 0.5 + 0.5);
        return this.living(mix(soil, [0.6, 0.58, 0.56], Math.max(0, h - 0.5) * 2), x, y, z, lat, h, 1);
      }
      case 'frozen':
        return this.living(mix([0.7, 0.72, 0.75], [0.9, 0.92, 0.95], h), x, y, z, lat, h, 0.15);
      case 'icy':
        return mix([0.78, 0.8, 0.82], [0.62, 0.66, 0.72], h);
      default:
        return mix([0.5, 0.48, 0.46], [0.34, 0.32, 0.31], h);
    }
  }

  private living(base: Rgb, x: number, y: number, z: number, lat: number, h: number, strength: number): Rgb {
    const veg = this.spec.vegetation;
    if (!veg) return base;
    return vegetate(base, veg, this.noise.fbm(x * 5 + 7, y * 5, z * 5, 3), lat, h, strength);
  }
}

/** Blend in vegetation where land is low, not polar, and patchy; `strength` < 1 for lichen-like cover. */
function vegetate(base: Rgb, veg: Rgb, patch: number, lat: number, h: number, strength: number): Rgb {
  const cover = Math.max(0, 1 - lat * 1.3) * Math.max(0, 1 - h * 2) * Math.min(1, Math.max(0, patch * 1.6 + 0.55));
  return mix(base, veg, cover * strength);
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const u = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/** Rough inverse standard-normal CDF (Acklam-style rational approximation, |err| < 1e-3 is plenty here). */
function inverseNormalApprox(p: number): number {
  const q = Math.min(0.999, Math.max(0.001, p));
  const t = Math.sqrt(-2 * Math.log(q < 0.5 ? q : 1 - q));
  const z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
  return q < 0.5 ? -z : z;
}
