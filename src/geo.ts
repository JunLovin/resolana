export const RAD = Math.PI / 180;
export const EARTH_RADIUS = 6_371_000;
export const METERS_PER_DEGREE = EARTH_RADIUS * RAD;

export type Bounds = { south: number; west: number; north: number; east: number };

export function grow({ south, west, north, east }: Bounds, meters: number): Bounds {
  const dLat = meters / METERS_PER_DEGREE;
  const dLon = dLat / Math.cos(Math.max(Math.abs(south), Math.abs(north)) * RAD);
  return { south: south - dLat, west: west - dLon, north: north + dLat, east: east + dLon };
}

export function snap(value: number, step: number) {
  return Math.round(Math.round(value / step) * step * 1e6) / 1e6;
}

export function localFrame(lat: number, lon: number) {
  const eastPerDegree = METERS_PER_DEGREE * Math.cos(lat * RAD);
  return {
    toMeters: (longitude: number, latitude: number) => [
      (longitude - lon) * eastPerDegree,
      (latitude - lat) * METERS_PER_DEGREE,
    ],
    toDegrees: (x: number, y: number) => ({
      lat: lat + y / METERS_PER_DEGREE,
      lon: lon + x / eastPerDegree,
    }),
  };
}
