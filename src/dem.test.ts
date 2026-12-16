import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elevationFrom, tileNames } from './dem.ts';

test('names every Copernicus tile a box touches, across the equator', () => {
  assert.deepEqual(tileNames({ south: -0.6, west: -78.9, north: 0.3, east: -78.1 }), [
    'Copernicus_DSM_COG_10_S01_00_W079_00_DEM',
    'Copernicus_DSM_COG_10_N00_00_W079_00_DEM',
  ]);
  assert.deepEqual(tileNames({ south: 51.2, west: -0.4, north: 51.7, east: 0.2 }), [
    'Copernicus_DSM_COG_10_N51_00_W001_00_DEM',
    'Copernicus_DSM_COG_10_N51_00_E000_00_DEM',
  ]);
});

const tile = {
  west: 0,
  north: 2,
  width: 2,
  height: 2,
  step: { lon: 1, lat: 1 },
  elevations: [100, 200, 300, 400],
};
const elevationAt = elevationFrom([tile]);

test('reads elevations at pixel centres and blends between them', () => {
  assert.equal(elevationAt(1.5, 0.5), 100);
  assert.equal(elevationAt(0.5, 1.5), 400);
  assert.equal(elevationAt(1, 1), 250);
  assert.equal(elevationAt(1.5, 1), 150);
});

test('holds the edge value at the border of a tile', () => {
  assert.equal(elevationAt(1.9, 0.1), 100);
});

test('treats places without a tile as sea level, as Copernicus leaves out open sea', () => {
  assert.equal(elevationAt(5, 5), 0);
});
