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
  for (const { geometry, id, properties } of await featuresIn(map, archive, reach)) {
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

async function featuresIn(map: MapLibre, archive: PMTiles, { west, east, south, north }: Bounds) {
  const low = MercatorCoordinate.fromLngLat([west, north]);
  const high = MercatorCoordinate.fromLngLat([east, south]);
  const drawn = map.style.tileManagers[ROOFS.source];
  const tiles = new Map(
    drawn.getRenderableIds().flatMap((id) => {
      const tile = drawn.getTileByID(id)?.tileID.canonical;
      return tile ? [[tile.key, tile] as const] : [];
    }),
  );
  const reads = [...tiles.values()].map(async ({ z, x, y }) => {
    const across = 2 ** z;
    const [left, top] = [low.x * across - x, low.y * across - y];
    const [right, bottom] = [high.x * across - x, high.y * across - y];
    if (left >= 1 || top >= 1 || right < 0 || bottom < 0) return [];
    const tile = await archive.getZxy(z, x, y);
    const layer = tile && new VectorTile(new PbfReader(tile.data)).layers[ROOFS.sourceLayer];
    if (!layer) return [];
    const { extent } = layer;
    const features = [];
    for (let index = 0; index < layer.length; index++) {
      const feature = layer.feature(index);
      const [minX, minY, maxX, maxY] = feature.bbox();
      if (
        minX <= right * extent &&
        maxX >= left * extent &&
        minY <= bottom * extent &&
        maxY >= top * extent
      )
        features.push(feature.toGeoJSON(x, y, z));
    }
    return features;
  });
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
