import { RAD } from '../geo.ts';
import type { HourlyIrradiance } from '../solar.ts';
import { sunPosition } from '../sun.ts';

const HOUR_MS = 3_600_000;

export function syntheticYear(lat: number, lon: number, brightness = 1): HourlyIrradiance[] {
  return Array.from({ length: 8760 }, (_, index) => {
    const time = Date.UTC(2023, 0, 1) + (index + 0.5) * HOUR_MS;
    const sine = Math.max(0, Math.sin(sunPosition(time, lat, lon).altitude * RAD));
    return { time, global: 1000 * brightness * sine, diffuse: 300 * brightness * sine };
  });
}
