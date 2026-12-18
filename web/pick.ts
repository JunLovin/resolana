import { VectorTile } from '@mapbox/vector-tile';
import { type Map as MapLibre, MercatorCoordinate, type PointLike } from 'maplibre-gl';
import { PbfReader } from 'pbf';
import type { PMTiles } from 'pmtiles';
import { type Bounds, RAD } from '../src/geo.ts';
import { firstHit, type Point3, type Prism } from '../src/ray.ts';
import { ROOFS } from './basemap.ts';
import type { RoofProperties } from './panel.ts';

const TILE_SIZE = 512;
const TALLEST = 250;

export type Roof = { id: number; properties: RoofProperties };

export async function roofAt(
  map: MapLibre,
  archive: PMTiles,
  point: PointLike,
): Promise<Roof | undefined> {
  const spot = map.unproject(point);
  const ground = MercatorCoordinate.fromLngLat(spot, map.queryTerrainElevation(spot) ?? 0);
  if (!drawnAt(map, ground)) return undefined;
  const camera = cameraPosition(map);
  const share = (TALLEST * ground.meterInMercatorCoordinateUnits()) / (camera.z - ground.z);
  const far = new MercatorCoordinate(
    ground.x + share * (camera.x - ground.x),
    ground.y + share * (camera.y - ground.y),
  ).toLngLat();
  const reach = {
    west: Math.min(spot.lng, far.lng),
    east: Math.max(spot.lng, far.lng),
    south: Math.min(spot.lat, far.lat),
    north: Math.max(spot.lat, far.lat),
  };

  const roofs: Roof[] = [];
  const prisms: Prism[] = [];
  for (const { geometry, id, properties } of await featuresIn(archive, reach)) {
    if (typeof id !== 'number') continue;
    const polygons: number[][][][] =
      geometry.type === 'Polygon'
        ? [geometry.coordinates]
        : geometry.type === 'MultiPolygon'
          ? geometry.coordinates
          : [];
    const outlines = polygons.map((polygon) => polygon[0]);
    for (const outline of outlines) {
      if (!overlaps(outline, reach)) continue;
      const middle = outline.reduce(
        ([lng, lat], vertex) => [
          lng + vertex[0] / outline.length,
          lat + vertex[1] / outline.length,
        ],
        [0, 0],
      );
      const footing = MercatorCoordinate.fromLngLat(
        [middle[0], middle[1]],
        map.queryTerrainElevation([middle[0], middle[1]]) ?? 0,
      );
      const roof = properties as RoofProperties;
      roofs.push({ id, properties: roof });
      prisms.push({
        ring: outline.flatMap(([lng, lat]) => {
          const { x, y } = MercatorCoordinate.fromLngLat([lng, lat]);
          return [x, y];
        }),
        base: footing.z,
        top: footing.z + roof.height * footing.meterInMercatorCoordinateUnits(),
      });
    }
  }
  return roofs[firstHit(camera, ground, prisms)];
}

function drawnAt(map: MapLibre, { x, y }: MercatorCoordinate) {
  const tiles = map.style.tileManagers[ROOFS.source];
  return tiles.getRenderableIds().some((id) => {
    const tile = tiles.getTileByID(id)?.tileID.canonical;
    return tile && Math.floor(x * 2 ** tile.z) === tile.x && Math.floor(y * 2 ** tile.z) === tile.y;
  });
}

async function featuresIn(archive: PMTiles, { west, east, south, north }: Bounds) {
  const { maxZoom } = await archive.getHeader();
  const across = 2 ** maxZoom;
  const corner = (lng: number, lat: number) => {
    const { x, y } = MercatorCoordinate.fromLngLat([lng, lat]);
    return [Math.floor(x * across), Math.floor(y * across)];
  };
  const [left, top] = corner(west, north);
  const [right, bottom] = corner(east, south);
  const reads = [];
  for (let x = left; x <= right; x++) {
    for (let y = top; y <= bottom; y++) {
      reads.push(
        archive.getZxy(maxZoom, x, y).then((tile) => {
          const layer = tile && new VectorTile(new PbfReader(tile.data)).layers[ROOFS.sourceLayer];
          if (!layer) return [];
          return Array.from({ length: layer.length }, (_, index) =>
            layer.feature(index).toGeoJSON(x, y, maxZoom),
          );
        }),
      );
    }
  }
  return (await Promise.all(reads)).flat();
}

function cameraPosition(map: MapLibre): Point3 {
  const pitch = map.getPitch() * RAD;
  const bearing = map.getBearing() * RAD;
  const halfView = (map.getVerticalFieldOfView() * RAD) / 2;
  const worldSize = TILE_SIZE * 2 ** map.getZoom();
  const toCenter = map.getCanvas().clientHeight / 2 / Math.tan(halfView) / worldSize;
  const center = MercatorCoordinate.fromLngLat(map.getCenter(), map.getCameraTargetElevation());
  return {
    x: center.x - Math.sin(bearing) * Math.sin(pitch) * toCenter,
    y: center.y + Math.cos(bearing) * Math.sin(pitch) * toCenter,
    z: center.z + Math.cos(pitch) * toCenter,
  };
}

function overlaps(outline: number[][], { west, east, south, north }: Bounds) {
  let [left, right, bottom, top] = [180, -180, 90, -90];
  for (const [lng, lat] of outline) {
    left = Math.min(left, lng);
    right = Math.max(right, lng);
    bottom = Math.min(bottom, lat);
    top = Math.max(top, lat);
  }
  return left <= east && right >= west && bottom <= north && top >= south;
}
