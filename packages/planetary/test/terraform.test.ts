import { describe, expect, it } from 'vitest';
import { generateSystem, terraformPlanet, NO_TERRAFORM, type HostStar, type Planet } from '../src/index.ts';

const SUN: HostStar = { name: 'Sol', massSun: 1, luminositySun: 1, teff: 5772, radiusSun: 1, ageGyr: 4.6, metallicity: 1 };

function marsLike(): Planet {
  const sys = generateSystem('t', 'terraform-test', SUN);
  const rocky = sys.planets.find((p) => p.composition === 'rocky') ?? sys.planets[0];
  // A cold, airless Mars-like planet at 1.52 AU.
  return { ...rocky, aAU: 1.52, massEarth: 0.107, radiusEarth: 0.53, vEscape: 5.0, albedo: 0.25, atmosphere: false, composition: 'rocky', tEq: 210, tSurface: 210, surface: { ...rocky.surface, kind: 'airless', oceanFraction: 0, iceCover: 1 } };
}

describe('terraforming', () => {
  it('no plan leaves an atmosphere-bearing world on the same climate model', () => {
    const p = { ...marsLike(), atmosphere: true, aAU: 1, vEscape: 11.2, albedo: 0.3 };
    const r = terraformPlanet(p, SUN, NO_TERRAFORM);
    expect(r.planet.tSurface).toBeGreaterThan(285);
    expect(r.planet.tSurface).toBeLessThan(300);
  });
  it('more greenhouse gas always warms, more albedo always cools', () => {
    const p = { ...marsLike(), atmosphere: true };
    const a = terraformPlanet(p, SUN, { ...NO_TERRAFORM, greenhouse: 1 }).planet.tSurface;
    const b = terraformPlanet(p, SUN, { ...NO_TERRAFORM, greenhouse: 2 }).planet.tSurface;
    expect(b).toBeGreaterThan(a);
    const c = terraformPlanet(p, SUN, { ...NO_TERRAFORM, albedoShift: 0.2 }).planet.tSurface;
    expect(c).toBeLessThan(terraformPlanet(p, SUN, NO_TERRAFORM).planet.tSurface);
  });
  it('Mars can be warmed into the liquid-water range, but the air leaks above the cosmic shoreline only if starlight is high', () => {
    const r = terraformPlanet(marsLike(), SUN, { greenhouse: 2.5, albedoShift: -0.1, mirror: 1.2, water: 0.4, buildAtmosphere: true });
    expect(r.planet.tSurface).toBeGreaterThan(273.15);
    expect(r.planet.surface.kind).toBe('temperate');
    expect(r.planet.surface.oceanFraction).toBeGreaterThan(0.3);
  });
  it('water on a frozen world becomes ice, not ocean', () => {
    const r = terraformPlanet(marsLike(), SUN, { ...NO_TERRAFORM, water: 0.5, buildAtmosphere: true });
    expect(r.planet.surface.oceanFraction).toBe(0);
    expect(r.planet.surface.iceCover).toBe(1);
  });
  it('a small hot world loses its new atmosphere', () => {
    const p = { ...marsLike(), aAU: 0.4, vEscape: 3 };
    const r = terraformPlanet(p, SUN, { ...NO_TERRAFORM, buildAtmosphere: true });
    expect(r.warnings.some((w) => w.id === 'atmosphere-escapes')).toBe(true);
    expect(r.stable).toBe(false);
  });
  it('refuses giant planets', () => {
    const p = { ...marsLike(), composition: 'gas-giant' as const };
    expect(terraformPlanet(p, SUN, { ...NO_TERRAFORM, greenhouse: 2 }).warnings[0].id).toBe('no-surface');
  });
});
