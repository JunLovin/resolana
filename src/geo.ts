export const RAD = Math.PI / 180;
export const EARTH_RADIUS = 6_371_000;
export const METERS_PER_DEGREE = EARTH_RADIUS * RAD;

export type Bounds = { south: number; west: number; north: number; east: number };

export function around(lat: number, lon: number, meters: number): Bounds {
  const dLat = meters / METERS_PER_DEGREE;
  const dLon = dLat / Math.cos(lat * RAD);
  return { south: lat - dLat, west: lon - dLon, north: lat + dLat, east: lon + dLon };
}
