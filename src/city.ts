import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import { cacheFile } from './cache.ts';
import { type Day, daySun, KEY_DAYS, packWindows, sunWindow } from './day.ts';
import { loadElevation } from './dem.ts';
import { type Bounds, grow, snap } from './geo.ts';
import { type ElevationAt, HORIZON_REACH, terrainHorizon } from './horizon.ts';
import { type Building, loadBuildings } from './overture.ts';
import { typicalYear } from './pvgis.ts';
import { assessRoofs, type ClimateAt, type Roof } from './roofs.ts';
import { daylight, type SunPath, sunPath } from './solar.ts';

export const CLIMATE_STEP = 0.05;
export const GROUND_STEP = 0.002;
export const GROUND_MARGIN = 5_000;

const ATTRIBUTION = [
  'Buildings: OpenStreetMap contributors, Microsoft, Google, via Overture Maps (ODbL)',
  'Elevation: Copernicus DEM GLO-30',
  'Climate: PVGIS, European Union',
].join(' · ');

export type Grid = { west: number; north: number; step: number; columns: number; rows: number };

export type View = { center: [number, number]; zoom: number; bearing: number; pitch: number };

export type City = { name: string; bounds: Bounds; zone: string; view?: View };

export type CitySummary = City & {
  release: string;
  roofs: number;
  yieldPercentiles: number[];
  daylight: number[];
  sun: { lat: number; lon: number; days: number[]; ground: Grid };
};

export async function mapCity(city: City, output: string) {
  const { bounds, zone } = city;
  const started = performance.now();
  const [{ release, buildings }, elevationAt, climate] = await Promise.all([
    loadBuildings(bounds),
    loadElevation(grow(bounds, HORIZON_REACH)),
    loadClimate(bounds, zone),
  ]);

  const lat = (bounds.south + bounds.north) / 2;
  const lon = (bounds.west + bounds.east) / 2;
  const days = KEY_DAYS.map((day) => daySun(day, lat, lon, zone));
  const assessing = performance.now();
  const roofs = assessRoofs(buildings, elevationAt, climate.climateAt, days);
  const assessed = performance.now();
  const ground = groundWindows(bounds, elevationAt, days);

  const tiles = `${output}.pmtiles`;
  const features = cacheFile(`roofs ${output}`, '.geojsonseq');
  await mkdir(dirname(output), { recursive: true });
  try {
    await pipeline(Readable.from(lines(buildings, roofs)), createWriteStream(features));
    await tile(features, tiles);
  } finally {
    await rm(features, { force: true });
  }
  const summary: CitySummary = {
    ...city,
    release,
    roofs: roofs.length,
    yieldPercentiles: percentiles(roofs.map((roof) => roof.specificYield)).map(Math.round),
    daylight: climate.daylight,
    sun: { lat, lon, days: KEY_DAYS, ground: ground.grid },
  };
  await writeFile(`${output}.json`, JSON.stringify(summary));
  const windows = packWindows([...roofs.map((roof) => roof.sun), ...ground.windows]);
  await writeFile(`${output}.sun.bin`, gzipSync(windows));
  await indexCity(join(dirname(output), 'cities.json'), basename(output), city.name);

  return {
    summary,
    buildings,
    roofs,
    tiles,
    seconds: { total: (performance.now() - started) / 1000, roofs: (assessed - assessing) / 1000 },
    bytes: (await stat(tiles)).size,
  };
}

export async function indexCity(index: string, id: string, name: string) {
  const cities: Record<string, string> = JSON.parse(
    await readFile(index, 'utf8').catch(() => '{}'),
  );
  cities[id] = name;
  const byName = Object.entries(cities).sort(([, a], [, b]) => a.localeCompare(b, 'es'));
  await writeFile(index, JSON.stringify(Object.fromEntries(byName)));
}

export function groundWindows(bounds: Bounds, elevationAt: ElevationAt, days: Day[]) {
  const grown = grow(bounds, GROUND_MARGIN);
  const west = snap(grown.west, GROUND_STEP);
  const north = snap(grown.north, GROUND_STEP);
  const columns = Math.round((snap(grown.east, GROUND_STEP) - west) / GROUND_STEP) + 1;
  const rows = Math.round((north - snap(grown.south, GROUND_STEP)) / GROUND_STEP) + 1;
  const windows = Array.from({ length: columns * rows }, (_, cell) => {
    const lat = north - Math.floor(cell / columns) * GROUND_STEP;
    const lon = west + (cell % columns) * GROUND_STEP;
    const horizon = terrainHorizon(elevationAt, lat, lon);
    return days.map((day) => sunWindow(day, horizon));
  });
  return { grid: { west, north, step: GROUND_STEP, columns, rows }, windows };
}

export function climateLookup(bounds: Bounds, paths: Map<string, SunPath>): ClimateAt {
  return (lat, lon) => {
    const key = cellKey(
      Math.min(bounds.north, Math.max(bounds.south, lat)),
      Math.min(bounds.east, Math.max(bounds.west, lon)),
    );
    const path = paths.get(key);
    if (!path) throw new Error(`No climate sampled for ${key}`);
    return path;
  };
}

async function loadClimate(bounds: Bounds, zone: string) {
  const paths = new Map<string, SunPath>();
  const days: number[][] = [];
  for (
    let lat = snap(bounds.south, CLIMATE_STEP);
    lat <= bounds.north + CLIMATE_STEP / 2;
    lat = snap(lat + CLIMATE_STEP, CLIMATE_STEP)
  ) {
    for (
      let lon = snap(bounds.west, CLIMATE_STEP);
      lon <= bounds.east + CLIMATE_STEP / 2;
      lon = snap(lon + CLIMATE_STEP, CLIMATE_STEP)
    ) {
      const { hours } = await typicalYear(lat, lon);
      paths.set(cellKey(lat, lon), sunPath(hours, lat, lon));
      days.push(daylight(hours, zone));
    }
  }
  return {
    climateAt: climateLookup(bounds, paths),
    daylight: days[0].map((_, hour) => days.reduce((sum, day) => sum + day[hour], 0) / days.length),
  };
}

export function percentiles(values: number[]) {
  const sorted = Float64Array.from(values).sort();
  return Array.from(
    { length: 101 },
    (_, percent) => sorted[Math.round((percent / 100) * (sorted.length - 1))],
  );
}

const cellKey = (lat: number, lon: number) =>
  `${snap(lat, CLIMATE_STEP)} ${snap(lon, CLIMATE_STEP)}`;

function* lines(buildings: Building[], roofs: Roof[]) {
  for (const [index, building] of buildings.entries()) {
    const roof = roofs[index];
    const properties = {
      height: Math.round(building.height),
      source: building.source,
      area: Math.round(roof.area),
      specificYield: Math.round(roof.specificYield),
      shade: Math.round(roof.shade * 1000) / 10,
    };
    yield `{"type":"Feature","id":${index},"properties":${JSON.stringify(properties)},"geometry":${building.geometry}}\n`;
  }
}

async function tile(features: string, output: string) {
  await promisify(execFile)('tippecanoe', [
    `--output=${output}`,
    '--force',
    '--layer=roofs',
    '--name=Resolana',
    `--attribution=${ATTRIBUTION}`,
    '--minimum-zoom=12',
    '--maximum-zoom=16',
    '--maximum-tile-bytes=2500000',
    '--drop-densest-as-needed',
    '--no-tiny-polygon-reduction-at-maximum-zoom',
    '--read-parallel',
    '--quiet',
    features,
  ]).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT')
      throw new Error(
        'Resolana needs tippecanoe to write tiles: https://github.com/felt/tippecanoe',
      );
    throw error;
  });
}
