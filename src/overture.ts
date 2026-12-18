import { existsSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { DuckDBInstance } from '@duckdb/node-api';
import { cacheFile, download } from './cache.ts';
import type { Bounds } from './geo.ts';

export const FLOOR_HEIGHT = 3;
export const ASSUMED_FLOORS = 2;

const BUCKET = 'overturemaps-us-west-2';

export type Building = {
  geometry: string;
  rings: Float64Array[];
  height: number;
  source: 'height' | 'floors' | 'assumed';
};

export type BuildingRow = {
  height: number | null;
  num_floors: number | null;
  geometry: string;
};

type Geometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] };

export async function loadBuildings(
  bounds: Bounds,
): Promise<{ release: string; buildings: Building[] }> {
  const release = await latestRelease();
  const file = cacheFile(`overture ${release} ${JSON.stringify(bounds)}`, '.parquet');
  const connection = await (await DuckDBInstance.create(':memory:')).connect();

  if (!existsSync(file)) {
    await connection.run(
      `INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs; SET s3_region = 'us-west-2';`,
    );
    await connection.run(`
      COPY (
        SELECT height, num_floors, ST_AsGeoJSON(geometry) AS geometry
        FROM read_parquet('s3://${BUCKET}/release/${release}/theme=buildings/type=building/*')
        WHERE bbox.xmin < ${bounds.east} AND bbox.xmax > ${bounds.west}
          AND bbox.ymin < ${bounds.north} AND bbox.ymax > ${bounds.south}
      ) TO '${file}.partial' (FORMAT parquet)
    `);
    await rename(`${file}.partial`, file);
  }

  const rows = (await connection.runAndReadAll(`SELECT * FROM '${file}'`)).getRowObjectsJS();
  return { release, buildings: rows.map((row) => toBuilding(row as BuildingRow)) };
}

export function toBuilding(row: BuildingRow): Building {
  const geometry = JSON.parse(row.geometry) as Geometry;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const rings = polygons.map(([outer]) => Float64Array.from(outer.flat()));
  return { geometry: row.geometry, rings, ...heightOf(row) };
}

function heightOf({ height, num_floors }: BuildingRow) {
  if (height && height > 0) return { height, source: 'height' } as const;
  if (num_floors && num_floors > 0) {
    return { height: num_floors * FLOOR_HEIGHT, source: 'floors' } as const;
  }
  return { height: ASSUMED_FLOORS * FLOOR_HEIGHT, source: 'assumed' } as const;
}

async function latestRelease() {
  const listing = await download(
    `https://${BUCKET}.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/`,
  );
  const releases = new TextDecoder()
    .decode(listing)
    .match(/release\/\d{4}-\d{2}-\d{2}\.\d+/g)
    ?.map((prefix) => prefix.slice('release/'.length))
    .sort();
  const latest = releases?.at(-1);
  if (!latest) throw new Error('Overture has no releases listed');
  return latest;
}
