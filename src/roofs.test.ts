import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daySun, KEY_DAYS } from './day.ts';
import { syntheticYear } from './fixtures/synthetic-year.ts';
import { localFrame } from './geo.ts';
import type { Building } from './overture.ts';
import { assessRoofs } from './roofs.ts';
import { sunPath } from './solar.ts';

const LAT = -0.22;
const LON = -78.51;
const frame = localFrame(LAT, LON);
const flat = () => 2800;
const path = sunPath(syntheticYear(LAT, LON), LAT, LON);
const everywhere = () => path;

function block(x: number, y: number, width: number, depth: number, height: number): Building {
  const corners = [
    [x - width / 2, y - depth / 2],
    [x + width / 2, y - depth / 2],
    [x + width / 2, y + depth / 2],
    [x - width / 2, y + depth / 2],
    [x - width / 2, y - depth / 2],
  ].flatMap(([east, north]) => {
    const { lat, lon } = frame.toDegrees(east, north);
    return [lon, lat];
  });
  return { geometry: '', rings: [Float64Array.from(corners)], height, source: 'height' };
}

test('measures the area of each roof', () => {
  const [roof] = assessRoofs([block(0, 0, 10, 20, 6)], flat, everywhere, []);
  assert.ok(Math.abs(roof.area - 200) < 0.01, `${roof.area}`);
});

test('a tower shades the house beside it, never the other way round', () => {
  const [house, tower] = assessRoofs(
    [block(0, 0, 10, 10, 6), block(0, 25, 10, 10, 60)],
    flat,
    everywhere,
    [],
  );
  assert.ok(house.shade > 0.03, `house loses ${house.shade}`);
  assert.equal(tower.shade, 0);
  assert.ok(house.specificYield < tower.specificYield);
});

test('leaves out towers beyond the neighbour reach', () => {
  const [house] = assessRoofs(
    [block(0, 0, 10, 10, 6), block(0, 300, 10, 10, 60)],
    flat,
    everywhere,
    [],
  );
  assert.equal(house.shade, 0);
});

test('adds the shade of the terrain to the shade of the neighbours', () => {
  const ridgeToTheEast = (_lat: number, lon: number) => (lon > LON + 0.01 ? 3800 : 2800);
  const [house] = assessRoofs([block(0, 0, 10, 10, 6)], ridgeToTheEast, everywhere, []);
  assert.ok(house.shade > 0.05, `house loses ${house.shade}`);
});

test('reads the climate where each roof stands', () => {
  const brighter = sunPath(syntheticYear(LAT, LON, 1.1), LAT, LON);
  const asked: { lat: number; lon: number }[] = [];
  const climateAt = (lat: number, lon: number) => {
    asked.push({ lat, lon });
    return lon > LON ? brighter : path;
  };
  const [west, east] = assessRoofs(
    [block(-1000, 0, 10, 10, 6), block(1000, 0, 10, 10, 6)],
    flat,
    climateAt,
    [],
  );
  assert.ok(Math.abs(east.specificYield / west.specificYield - 1.1) < 1e-9);
  const expected = [frame.toDegrees(-1000, 0), frame.toDegrees(1000, 0)];
  asked.forEach((place, index) => {
    assert.ok(Math.abs(place.lat - expected[index].lat) < 1e-9);
    assert.ok(Math.abs(place.lon - expected[index].lon) < 1e-9);
  });
});

test('a tower to the east keeps the morning sun off the house beside it', () => {
  const equinox = daySun(KEY_DAYS[0], LAT, LON, 'America/Guayaquil');
  const [house, tower] = assessRoofs(
    [block(0, 0, 10, 10, 6), block(25, 0, 10, 10, 60)],
    flat,
    everywhere,
    [equinox],
  );
  assert.ok(house.sun[0].late > 120, `first light ${house.sun[0].late} min after sunrise`);
  assert.equal(house.sun[0].early, 0);
  assert.deepEqual(tower.sun, [{ late: 0, early: 0 }]);
});
