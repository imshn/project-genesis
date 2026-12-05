import { GYR, JULIAN_YEAR } from './constants.ts';

/** Human-readable formatting of physical quantities. */

export function formatSeconds(seconds: number): string {
  const abs = Math.abs(seconds);
  if (abs < 1e-3) return `${seconds.toExponential(2)} s`;
  if (abs < 60) return `${seconds.toPrecision(3)} s`;
  if (abs < 86400) return `${(seconds / 3600).toPrecision(3)} h`;
  if (abs < JULIAN_YEAR) return `${(seconds / 86400).toPrecision(3)} d`;
  const years = seconds / JULIAN_YEAR;
  if (Math.abs(years) < 1e3) return `${years.toPrecision(3)} yr`;
  if (Math.abs(years) < 1e6) return `${(years / 1e3).toPrecision(3)} kyr`;
  if (Math.abs(years) < 1e9) return `${(years / 1e6).toPrecision(3)} Myr`;
  return `${(seconds / GYR).toPrecision(4)} Gyr`;
}

export function formatNumber(x: number, digits = 4): string {
  if (!Number.isFinite(x)) return String(x);
  if (x === 0) return '0';
  const abs = Math.abs(x);
  if (abs >= 1e5 || abs < 1e-3) {
    const [m, e] = x.toExponential(digits - 1).split('e');
    return `${m}×10^${Number(e)}`;
  }
  return x.toPrecision(digits).replace(/\.?0+$/, (m) => (m.includes('.') ? '' : m));
}
