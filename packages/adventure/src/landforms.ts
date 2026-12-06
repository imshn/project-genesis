import { Rng } from '@genesis/mathematics';
import { Noise3 } from '@genesis/procedural';
import { PATCH_HALF, type LandingSite } from './site.ts';
import type { SiteEnvironment } from './environment.ts';

/**
 * Landforms on the explorable patch, chosen by the processes the world can run:
 *
 * - Impact craters where there is little or no air to erode them (simple-crater profile:
 *   depth ≈ 0.2 D, a raised rim that falls off as (R/r)³ outside; Melosh 1989).
 * - Dunes on sandy worlds with wind: a gentle windward slope and a steep lee face held near the
 *   angle of repose (~33°; Bagnold 1941).
 * - Mesas and buttes where wind or water erodes layered rock: flat caps, steep terraced sides.
 * - Pressure ridges on ice, and ropy flow lobes on lava.
 *
 * Shapes and counts are approximations made for play; which landforms appear follows the
 * planet's computed surface and atmosphere. The landing spot is always kept flat.
 */

export type LandformKind = 'crater' | 'mesa' | 'dunes' | 'ridges' | 'flows';

export interface Crater {
  readonly x: number;
  readonly z: number;
  /** Rim radius, m. */
  readonly r: number;
}

export interface Mesa {
  readonly x: number;
  readonly z: number;
  /** Cap radius, m. */
  readonly r: number;
  /** Height above the plain, m. */
  readonly h: number;
}

export interface Landforms {
  readonly kinds: readonly LandformKind[];
  readonly craters: readonly Crater[];
  readonly mesas: readonly Mesa[];
  /** Extra relief to add to the site's height, m. */
  height(x: number, z: number): number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function landformsFor(site: LandingSite, env: SiteEnvironment): Landforms {
  const rng = Rng.fromSeed(`landforms:${site.id}`);
  const noise = new Noise3(`landforms:${site.id}`);
  const p = site.planet;
  const air = env.atmosphere;
  const kinds: LandformKind[] = [];
  const craters: Crater[] = [];
  const mesas: Mesa[] = [];
  const keepClear = (x: number, z: number, r: number) => Math.hypot(x, z) > r + 34;

  // Craters survive where nothing erodes them: airless worlds, icy moons and thin-aired basalt plains.
  if (!air || env.material === 'regolith' || (env.material === 'ice' && !air)) {
    kinds.push('crater');
    // Cumulative size-frequency N(>D) ∝ D^-2: many small craters, few large ones.
    const n = 26;
    for (let i = 0; i < n && craters.length < 22; i++) {
      const r = Math.min(70, 6 * Math.pow(1 - rng.next() * 0.97, -0.5));
      const x = rng.uniform(-PATCH_HALF + 20, PATCH_HALF - 20);
      const z = rng.uniform(-PATCH_HALF + 20, PATCH_HALF - 20);
      if (keepClear(x, z, r)) craters.push({ x, z, r });
    }
  }
  const sandy = env.material === 'sand';
  if (sandy && air && env.wind > 0.1) kinds.push('dunes');
  // Layered rock eroded into tablelands needs air (wind or water).
  if (air && (env.material === 'sand' || env.material === 'soil' || env.material === 'basalt')) {
    kinds.push('mesa');
    const n = env.material === 'soil' ? 3 : 5;
    for (let i = 0; i < 20 && mesas.length < n; i++) {
      const r = rng.uniform(14, 45);
      const a = rng.uniform(0, 2 * Math.PI);
      const d = rng.uniform(70, PATCH_HALF - 30);
      const x = d * Math.cos(a), z = d * Math.sin(a);
      if (keepClear(x, z, r + 10) && mesas.every((m) => Math.hypot(m.x - x, m.z - z) > m.r + r + 20)) mesas.push({ x, z, r, h: rng.uniform(9, 26) * Math.min(1.6, Math.sqrt(9.81 / Math.max(1, p.gravity))) });
    }
  }
  if (env.material === 'ice' || env.material === 'snow') kinds.push('ridges');
  if (env.material === 'obsidian') kinds.push('flows');

  // Dune crests run across the wind; the wind direction is fixed per site.
  const windA = rng.uniform(0, 2 * Math.PI);
  const wx = Math.cos(windA), wz = Math.sin(windA);
  const duneLen = rng.uniform(38, 70);
  const duneAmp = rng.uniform(1.8, 4.5) * env.wind;

  const height = (x: number, z: number): number => {
    let h = 0;
    for (const c of craters) {
      const dx = x - c.x, dz = z - c.z;
      const r2 = dx * dx + dz * dz;
      if (r2 > 9 * c.r * c.r) continue;
      const r = Math.sqrt(r2) / c.r;
      const depth = 0.2 * c.r, rim = 0.04 * c.r;
      // Bowl inside the rim, ejecta blanket outside.
      h += r < 1 ? (depth + rim) * (r * r) - depth : rim * Math.pow(1 / r, 3);
    }
    if (kinds.includes('dunes')) {
      const along = (x * wx + z * wz) / duneLen + 0.35 * noise.fbm(x / 90, 1.3, z / 90, 3);
      const ph = along - Math.floor(along);
      // Long windward rise, short steep slip face.
      const saw = ph < 0.78 ? ph / 0.78 : (1 - ph) / 0.22;
      const shaped = saw * saw * (3 - 2 * saw);
      const fade = 0.55 + 0.45 * noise.noise(x / 140, 7.7, z / 140);
      h += duneAmp * shaped * fade;
    }
    for (const m of mesas) {
      const dx = x - m.x, dz = z - m.z;
      const d = Math.hypot(dx, dz);
      if (d > m.r * 1.8) continue;
      // An irregular outline, a flat cap, and stepped sides (harder layers weather into ledges).
      const edge = m.r * (1 + 0.22 * noise.noise(dx / 18 + m.x, 3.1, dz / 18 + m.z));
      const t = 1 - smooth(edge * 0.82, edge * 1.12, d);
      const steps = 3;
      const stepped = Math.floor(t * steps) / steps + smooth(0.75, 1, (t * steps) % 1) / steps;
      h += m.h * (0.4 * t + 0.6 * stepped);
    }
    if (kinds.includes('ridges')) {
      // Pressure ridges where ice plates push together.
      const rdg = noise.ridged(x / 60, 2.2, z / 60, 3);
      h += Math.max(0, rdg - 0.55) * 9;
    }
    if (kinds.includes('flows')) {
      // Lobes of cooled flows with ropy surfaces.
      const lobe = noise.fbm(x / 55, 5.5, z / 55, 3);
      const rope = Math.sin((x * 0.7 + z * 0.4) + 6 * noise.noise(x / 12, 1, z / 12)) * 0.18;
      h += Math.max(0, lobe) * 5 + rope * Math.max(0, lobe + 0.3);
    }
    // Keep the landing spot level.
    return h * smooth(24, 44, Math.hypot(x, z));
  };
  return { kinds, craters, mesas, height };
}

/** The landing site with its landforms folded into the terrain height. */
export function withLandforms(site: LandingSite, forms: Landforms): LandingSite {
  return { ...site, height: (x: number, z: number) => site.height(x, z) + forms.height(x, z) };
}
