import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundWindows, percentiles } from './city.ts';
import { daySun, KEY_DAYS } from './day.ts';

test('reads every percentile from the sorted values', () => {
  const values = Array.from({ length: 1001 }, (_, index) => 1000 - index);
  const result = percentiles(values);
  assert.equal(result.length, 101);
  assert.deepEqual([result[0], result[10], result[50], result[100]], [0, 100, 500, 1000]);
});

test('reads the ground row by row from the north-west, past the edges of the city', () => {
  const bounds = { south: -0.23, west: -78.52, north: -0.21, east: -78.5 };
  const ridgeToTheEast = (_lat: number, lon: number) => (lon > -78.45 ? 4000 : 2800);
  const equinox = daySun(KEY_DAYS[0], -0.22, -78.51, 'America/Guayaquil');
  const { grid, windows } = groundWindows(bounds, ridgeToTheEast, [equinox]);
  assert.equal(windows.length, grid.columns * grid.rows);
  assert.ok(grid.west < bounds.west && grid.north > bounds.north);
  assert.ok(grid.west + (grid.columns - 1) * grid.step > bounds.east);
  const middle = Math.floor(grid.rows / 2) * grid.columns;
  const [farthest] = windows[middle];
  const [nearest] = windows[middle + grid.columns - 1];
  assert.ok(nearest.late > farthest.late + 60, `${farthest.late} and ${nearest.late}`);
  assert.equal(nearest.early, 0);
});
