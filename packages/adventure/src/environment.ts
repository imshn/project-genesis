import { quantity, type Quantity } from '@genesis/core';
import { Rng } from '@genesis/mathematics';
import type { LandingSite } from './site.ts';

/**
 * The look, sound and weather of a landing site, derived from the planet model.
 *
 * Physical inputs decide what is possible (no weather or sound without an atmosphere, rain only
 * where water can be liquid, snow only below freezing, ash only on lava worlds, a fixed sun on a
 * tidally locked world). Within those limits, details the planet model does not compute (wind
 * strength, rotation period, which weather is happening today) are drawn from the site's seed and
 * labelled FICTIONAL.
 */

export type Weather = 'clear' | 'dust' | 'rain' | 'storm' | 'snow' | 'ash' | 'haze';

export type TerrainMaterial = 'basalt' | 'regolith' | 'sand' | 'soil' | 'ice' | 'snow' | 'obsidian';

export interface SiteEnvironment {
  atmosphere: boolean;
  weather: Weather;
  /** 0..1 */
  wind: number;
  /** 0..1 cloud cover (0 without an atmosphere). */
  clouds: number;
  /** Rotation period in hours, or null when tidally locked (the star never moves). */
  dayLengthHours: number | null;
  /** Local time at landing, 0..1 of a day (0.5 = noon). */
  startTimeOfDay: number;
  material: TerrainMaterial;
  /** Exponential-fog density for the renderer (atmospheric haze). */
  haze: number;
  /** Heat shimmer and glowing cracks on lava worlds. */
  glowing: boolean;
  quantities(): Record<string, Quantity>;
}

const pick = <T>(rng: Rng, xs: readonly T[]) => xs[Math.floor(rng.next() * xs.length)];

export function siteEnvironment(site: LandingSite): SiteEnvironment {
  const p = site.planet;
  const rng = Rng.fromSeed(`environment:${site.id}`);
  const T = p.tSurface;
  const kind = p.surface.kind;
  const atmosphere = p.atmosphere;

  const material: TerrainMaterial =
    kind === 'lava' ? 'obsidian'
    : kind === 'icy' ? 'ice'
    : kind === 'frozen' ? (atmosphere ? 'snow' : 'ice')
    : kind === 'airless' ? 'regolith'
    : kind === 'desert' ? 'sand'
    : kind === 'temperate' ? 'soil'
    : 'basalt';

  let weather: Weather = 'clear';
  let wind = 0;
  let clouds = 0;
  if (atmosphere) {
    wind = 0.15 + 0.75 * rng.next();
    const liquidWater = T > 273.15 && T < 373.15 && p.surface.oceanFraction > 0;
    const options: Weather[] = ['clear', 'clear'];
    if (liquidWater) options.push('rain', 'rain', 'storm');
    if (T < 273.15) options.push('snow', 'snow');
    if (kind === 'desert' || (!liquidWater && T >= 273.15 && kind !== 'lava')) options.push('dust', 'dust');
    if (kind === 'lava' || T > 700) options.push('ash', 'haze', 'haze');
    weather = pick(rng, options);
    if (weather === 'storm') wind = Math.max(wind, 0.75);
    if (weather === 'dust') wind = Math.max(wind, 0.55);
    clouds = weather === 'rain' || weather === 'storm' ? 0.75 + 0.2 * rng.next() : weather === 'snow' ? 0.6 : weather === 'clear' ? 0.1 + 0.35 * rng.next() : 0.4;
  }
  // Rotation: tidally locked worlds keep one face to the star.
  const dayLengthHours = p.tidallyLocked ? null : Math.exp(Math.log(8) + rng.next() * (Math.log(60) - Math.log(8)));
  const startTimeOfDay = p.tidallyLocked ? 0.5 : 0.3 + 0.25 * rng.next();
  const haze = !atmosphere ? 0 : weather === 'dust' ? 0.012 : weather === 'storm' || weather === 'snow' ? 0.009 : weather === 'ash' || weather === 'haze' ? 0.01 : 0.0035;

  return {
    atmosphere,
    weather,
    wind,
    clouds,
    dayLengthHours,
    startTimeOfDay,
    material,
    haze,
    glowing: kind === 'lava',
    quantities: () => ({
      dayLength: dayLengthHours == null
        ? quantity(Infinity, 'h', 'approximation', 'planetary.tidal-locking', { note: 'Tidally locked: the star stays fixed in the sky.' })
        : quantity(dayLengthHours, 'h', 'fictional', 'adventure.rotation', { note: 'Rotation periods are not modelled yet; drawn log-uniformly between 8 and 60 hours.' }),
      wind: quantity(wind * 100, '% of max', 'fictional', 'adventure.weather', { note: atmosphere ? 'Wind and weather are drawn from what this temperature and atmosphere allow.' : 'No atmosphere, so no wind.' }),
    }),
  };
}

/** Sun direction at a time of day: the star rises in the east, crosses the sky and sets in the west. */
export function sunDirectionAt(site: LandingSite, env: SiteEnvironment, timeOfDay: number): [number, number, number] {
  if (env.dayLengthHours == null) return [...site.sunDirection] as [number, number, number];
  // Latitude of the site sets how high the noon sun climbs.
  const lat = Math.asin(Math.max(-1, Math.min(1, site.direction[1])));
  const h = (timeOfDay - 0.5) * 2 * Math.PI; // hour angle
  const x = -Math.sin(h);
  const y = Math.cos(h) * Math.cos(lat);
  const z = Math.cos(h) * Math.sin(lat) * -0.6 + 0.25;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
