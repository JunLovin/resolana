import { type Day, type SunWindow, sunWindow } from './day.ts';
import { localFrame, RAD, snap } from './geo.ts';
import {
  AZIMUTH_BINS,
  buildingHorizon,
  type ElevationAt,
  type Footprint,
  terrainHorizon,
} from './horizon.ts';
import type { Building } from './overture.ts';
import { irradiation, PERFORMANCE_RATIO, type SunPath } from './solar.ts';

export const NEIGHBOUR_REACH = 200;
export const TERRAIN_STEP = 0.001;

export type ClimateAt = (lat: number, lon: number) => SunPath;

export type Roof = { area: number; specificYield: number; shade: number; sun: SunWindow[] };

type Shape = {
  x: number;
  y: number;
  lat: number;
  lon: number;
  top: number;
  area: number;
  radius: number;
  footprints: Footprint[];
};

const OPEN_SKY = new Float64Array(AZIMUTH_BINS);

export function assessRoofs(
  buildings: Building[],
  elevationAt: ElevationAt,
  climateAt: ClimateAt,
  days: Day[],
): Roof[] {
  const frame = localFrame(...centreOf(buildings));
  const shapes = buildings.map((building) => {
    const rings = building.rings.map((ring) => {
      const projected = new Float64Array(ring.length);
      for (let i = 0; i < ring.length; i += 2) {
        [projected[i], projected[i + 1]] = frame.toMeters(ring[i], ring[i + 1]);
      }
      return projected;
    });
    const { x, y, area } = centroidOf(rings);
    const { lat, lon } = frame.toDegrees(x, y);
    const top = elevationAt(lat, lon) + building.height;
    const radius = Math.max(...rings.map((ring) => farthestVertex(ring, x, y)));
    return { x, y, lat, lon, top, area, radius, footprints: rings.map((ring) => ({ ring, top })) };
  });

  const cells = new Map<string, Shape[]>();
  for (const shape of shapes) {
    const key = cellOf(shape.x, shape.y);
    const cell = cells.get(key);
    if (cell) cell.push(shape);
    else cells.set(key, [shape]);
  }

  const terrain = new Map<string, Float64Array>();
  const terrainAt = (lat: number, lon: number) => {
    const key = `${snap(lat, TERRAIN_STEP)} ${snap(lon, TERRAIN_STEP)}`;
    let horizon = terrain.get(key);
    if (!horizon) {
      horizon = terrainHorizon(elevationAt, snap(lat, TERRAIN_STEP), snap(lon, TERRAIN_STEP));
      terrain.set(key, horizon);
    }
    return horizon;
  };

  return shapes.map((shape) => {
    const ground = terrainAt(shape.lat, shape.lon);
    const neighbours = visibleNeighbours(shape, cells, Math.min(...ground));
    const horizon = buildingHorizon(shape.x, shape.y, shape.top, neighbours);
    for (let bin = 0; bin < AZIMUTH_BINS; bin++) horizon[bin] = Math.max(horizon[bin], ground[bin]);

    const path = climateAt(shape.lat, shape.lon);
    const open = irradiation(path, OPEN_SKY);
    const shaded = irradiation(path, horizon);
    const total = shaded.beam + shaded.diffuse;
    return {
      area: shape.area,
      specificYield: total * PERFORMANCE_RATIO,
      shade: 1 - total / (open.beam + open.diffuse),
      sun: days.map((day) => sunWindow(day, horizon)),
    };
  });
}

function* visibleNeighbours(shape: Shape, cells: Map<string, Shape[]>, terrainFloor: number) {
  const column = Math.floor(shape.x / NEIGHBOUR_REACH);
  const row = Math.floor(shape.y / NEIGHBOUR_REACH);
  const slope = Math.tan(terrainFloor * RAD);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (const other of cells.get(`${column + dx} ${row + dy}`) ?? []) {
        const rise = other.top - shape.top;
        const gap = Math.hypot(other.x - shape.x, other.y - shape.y);
        if (rise <= 0 || gap > NEIGHBOUR_REACH || rise <= slope * (gap - other.radius)) continue;
        yield* other.footprints;
      }
    }
  }
}

function farthestVertex(ring: Float64Array, x: number, y: number) {
  let farthest = 0;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    farthest = Math.max(farthest, Math.hypot(ring[i] - x, ring[i + 1] - y));
  }
  return farthest;
}

const cellOf = (x: number, y: number) =>
  `${Math.floor(x / NEIGHBOUR_REACH)} ${Math.floor(y / NEIGHBOUR_REACH)}`;

function centreOf(buildings: Building[]): [number, number] {
  let lat = 0;
  let lon = 0;
  for (const { rings } of buildings) {
    lon += rings[0][0] / buildings.length;
    lat += rings[0][1] / buildings.length;
  }
  return [lat, lon];
}

function centroidOf(rings: Float64Array[]) {
  let area = 0;
  let x = 0;
  let y = 0;
  for (const ring of rings) {
    let signed = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const cross = ring[i] * ring[i + 3] - ring[i + 2] * ring[i + 1];
      signed += cross / 2;
      cx += ((ring[i] + ring[i + 2]) * cross) / 6;
      cy += ((ring[i + 1] + ring[i + 3]) * cross) / 6;
    }
    if (signed === 0) continue;
    area += Math.abs(signed);
    x += (cx / signed) * Math.abs(signed);
    y += (cy / signed) * Math.abs(signed);
  }
  if (area === 0) return { x: rings[0][0], y: rings[0][1], area };
  return { x: x / area, y: y / area, area };
}
