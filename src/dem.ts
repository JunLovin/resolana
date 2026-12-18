import { fromArrayBuffer } from 'geotiff';
import { download } from './cache.ts';
import type { Bounds } from './geo.ts';
import type { ElevationAt } from './horizon.ts';

export type Tile = {
  west: number;
  north: number;
  width: number;
  height: number;
  step: { lon: number; lat: number };
  elevations: ArrayLike<number>;
};

export function tileNames({ south, west, north, east }: Bounds): string[] {
  const names = [];
  for (let lat = Math.floor(south); lat <= Math.floor(north); lat++) {
    for (let lon = Math.floor(west); lon <= Math.floor(east); lon++) {
      const latitude = `${lat < 0 ? 'S' : 'N'}${String(Math.abs(lat)).padStart(2, '0')}`;
      const longitude = `${lon < 0 ? 'W' : 'E'}${String(Math.abs(lon)).padStart(3, '0')}`;
      names.push(`Copernicus_DSM_COG_10_${latitude}_00_${longitude}_00_DEM`);
    }
  }
  return names;
}

export async function loadElevation(bounds: Bounds): Promise<ElevationAt> {
  const tiles = await Promise.all(tileNames(bounds).map(loadTile));
  return elevationFrom(tiles.filter((tile) => tile !== undefined));
}

async function loadTile(name: string): Promise<Tile | undefined> {
  const bytes = await download(`https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`);
  if (!bytes) return undefined;
  const image = await (await fromArrayBuffer(bytes)).getImage();
  const [west, north] = image.getOrigin();
  const [lonStep, latStep] = image.getResolution();
  const [elevations] = await image.readRasters();
  if (typeof elevations === 'number') throw new Error(`${name} has no elevation band`);
  return {
    west,
    north,
    width: image.getWidth(),
    height: image.getHeight(),
    step: { lon: lonStep, lat: -latStep },
    elevations,
  };
}

export function elevationFrom(tiles: Tile[]): ElevationAt {
  return (lat, lon) => {
    const tile = tiles.find(
      ({ west, north, width, height, step }) =>
        lon >= west &&
        lon < west + width * step.lon &&
        lat <= north &&
        lat > north - height * step.lat,
    );
    if (!tile) return 0;

    const x = clamp((lon - tile.west) / tile.step.lon - 0.5, 0, tile.width - 1);
    const y = clamp((tile.north - lat) / tile.step.lat - 0.5, 0, tile.height - 1);
    const left = Math.floor(x);
    const top = Math.floor(y);
    const right = Math.min(left + 1, tile.width - 1);
    const bottom = Math.min(top + 1, tile.height - 1);
    const at = (column: number, row: number) => tile.elevations[row * tile.width + column];
    const upper = at(left, top) + (at(right, top) - at(left, top)) * (x - left);
    const lower = at(left, bottom) + (at(right, bottom) - at(left, bottom)) * (x - left);
    return upper + (lower - upper) * (y - top);
  };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
