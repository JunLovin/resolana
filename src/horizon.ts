import { EARTH_RADIUS, RAD } from './geo.ts';

export const AZIMUTH_BINS = 72;
export const BIN_WIDTH = 360 / AZIMUTH_BINS;
export const HORIZON_REACH = 40_000;

const NEAREST_SAMPLE = 90;
const BASE_STEP = 30;
const STEP_GROWTH = 0.02;

const SINES = Float64Array.from({ length: AZIMUTH_BINS }, (_, bin) =>
  Math.sin(bin * BIN_WIDTH * RAD),
);
const COSINES = Float64Array.from({ length: AZIMUTH_BINS }, (_, bin) =>
  Math.cos(bin * BIN_WIDTH * RAD),
);

export type ElevationAt = (lat: number, lon: number) => number;

export type Footprint = { ring: Float64Array; top: number };

export function terrainHorizon(elevationAt: ElevationAt, lat: number, lon: number): Float64Array {
  const origin = elevationAt(lat, lon);
  const latPerMeter = 1 / (EARTH_RADIUS * RAD);
  const lonPerMeter = latPerMeter / Math.cos(lat * RAD);
  const profile = new Float64Array(AZIMUTH_BINS);

  for (let bin = 0; bin < AZIMUTH_BINS; bin++) {
    const north = COSINES[bin] * latPerMeter;
    const east = SINES[bin] * lonPerMeter;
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

export function buildingHorizon(
  x: number,
  y: number,
  top: number,
  neighbours: Iterable<Footprint>,
): Float64Array {
  const profile = new Float64Array(AZIMUTH_BINS);

  for (const neighbour of neighbours) {
    const rise = neighbour.top - top;
    if (rise <= 0 || contains(neighbour.ring, x, y)) continue;

    const ring = neighbour.ring;
    let ax = ring[0] - x;
    let ay = ring[1] - y;
    let from = azimuthOf(ax, ay);
    for (let i = 2; i + 1 < ring.length; i += 2) {
      const bx = ring[i] - x;
      const by = ring[i + 1] - y;
      const to = azimuthOf(bx, by);
      const ex = bx - ax;
      const ey = by - ay;
      const turn = ((to - from + 540) % 360) - 180;
      const start = Math.min(from, from + turn);

      for (
        let bin = Math.ceil(start / BIN_WIDTH);
        bin * BIN_WIDTH <= start + Math.abs(turn);
        bin++
      ) {
        const index = ((bin % AZIMUTH_BINS) + AZIMUTH_BINS) % AZIMUTH_BINS;
        const distance = (ax * ey - ay * ex) / (SINES[index] * ey - COSINES[index] * ex);
        if (distance > 0)
          profile[index] = Math.max(profile[index], Math.atan(rise / distance) / RAD);
      }

      ax = bx;
      ay = by;
      from = to;
    }
  }

  return profile;
}

const azimuthOf = (x: number, y: number) => (Math.atan2(x, y) / RAD + 360) % 360;

export function contains(ring: ArrayLike<number>, x: number, y: number) {
  let inside = false;
  for (let i = 0; i + 3 < ring.length; i += 2) {
    const ax = ring[i];
    const ay = ring[i + 1];
    const bx = ring[i + 2];
    const by = ring[i + 3];
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside;
  }
  return inside;
}
