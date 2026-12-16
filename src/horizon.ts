import { EARTH_RADIUS, RAD } from './geo.ts';

export const AZIMUTH_BINS = 72;
export const HORIZON_REACH = 40_000;

const NEAREST_SAMPLE = 90;
const BASE_STEP = 30;
const STEP_GROWTH = 0.02;

export type ElevationAt = (lat: number, lon: number) => number;

export function horizonProfile(elevationAt: ElevationAt, lat: number, lon: number): Float64Array {
  const origin = elevationAt(lat, lon);
  const latPerMeter = 1 / (EARTH_RADIUS * RAD);
  const lonPerMeter = latPerMeter / Math.cos(lat * RAD);
  const profile = new Float64Array(AZIMUTH_BINS);

  for (let bin = 0; bin < AZIMUTH_BINS; bin++) {
    const azimuth = ((bin * 360) / AZIMUTH_BINS) * RAD;
    const north = Math.cos(azimuth) * latPerMeter;
    const east = Math.sin(azimuth) * lonPerMeter;
    let steepest = 0;
    for (
      let distance = NEAREST_SAMPLE;
      distance <= HORIZON_REACH;
      distance += Math.max(BASE_STEP, distance * STEP_GROWTH)
    ) {
      const drop = (distance * distance) / (2 * EARTH_RADIUS);
      const rise = elevationAt(lat + distance * north, lon + distance * east) - origin - drop;
      if (rise > steepest * distance) steepest = rise / distance;
    }
    profile[bin] = Math.atan(steepest) / RAD;
  }

  return profile;
}
