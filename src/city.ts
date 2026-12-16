import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { cacheFile } from './cache.ts';
import { loadElevation } from './dem.ts';
import { type Bounds, grow, snap } from './geo.ts';
import { HORIZON_REACH } from './horizon.ts';
import { type Building, loadBuildings } from './overture.ts';
import { typicalYear } from './pvgis.ts';
import { assessRoofs, type ClimateAt, type Roof } from './roofs.ts';
import { type SunPath, sunPath } from './solar.ts';

export const CLIMATE_STEP = 0.05;

const ATTRIBUTION = [
  'Buildings: OpenStreetMap contributors, Microsoft, Google, via Overture Maps (ODbL)',
  'Elevation: Copernicus DEM GLO-30',
  'Climate: PVGIS, European Union',
].join(' · ');

export async function mapCity(bounds: Bounds, output: string) {
  const started = performance.now();
  const [{ release, buildings }, elevationAt, climateAt] = await Promise.all([
    loadBuildings(bounds),
    loadElevation(grow(bounds, HORIZON_REACH)),
    loadClimate(bounds),
  ]);

  const assessing = performance.now();
  const roofs = assessRoofs(buildings, elevationAt, climateAt);
  const assessed = performance.now();

  const features = cacheFile(`roofs ${output}`, '.geojsonseq');
  try {
    await pipeline(Readable.from(lines(buildings, roofs)), createWriteStream(features));
    await tile(features, output);
  } finally {
    await rm(features, { force: true });
  }

  return {
    release,
    buildings,
    roofs,
    seconds: { total: (performance.now() - started) / 1000, roofs: (assessed - assessing) / 1000 },
    bytes: (await stat(output)).size,
  };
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

async function loadClimate(bounds: Bounds) {
  const paths = new Map<string, SunPath>();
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
    }
  }
  return climateLookup(bounds, paths);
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
    yield `{"type":"Feature","properties":${JSON.stringify(properties)},"geometry":${building.geometry}}\n`;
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
    '--drop-densest-as-needed',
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
