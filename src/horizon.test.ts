import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EARTH_RADIUS, METERS_PER_DEGREE, RAD } from './geo.ts';
import { AZIMUTH_BINS, buildingHorizon, HORIZON_REACH, terrainHorizon } from './horizon.ts';

const LAT = -0.22;
const LON = -78.51;

const azimuthOf = (bin: number) => (bin * 360) / AZIMUTH_BINS;

function wallToTheEast(distance: number, height: number) {
  const wallLon = LON + distance / (METERS_PER_DEGREE * Math.cos(LAT * RAD));
  return (_lat: number, lon: number) => (lon > wallLon ? height : 0);
}

function expectedWallAngle(azimuth: number, distance: number, height: number) {
  const sine = Math.sin(azimuth * RAD);
  if (sine <= 0 || distance / sine > HORIZON_REACH) return 0;
  const along = distance / sine;
  const rise = height - (along * along) / (2 * EARTH_RADIUS);
  return Math.max(0, Math.atan(rise / along) / RAD);
}

test('flat ground leaves the whole horizon open', () => {
  assert.deepEqual([...terrainHorizon(() => 2800, LAT, LON)], new Array(AZIMUTH_BINS).fill(0));
});

test('a wall to the east matches its analytic profile, earth curvature included', () => {
  const profile = terrainHorizon(wallToTheEast(1000, 100), LAT, LON);
  profile.forEach((angle, bin) => {
    const expected = expectedWallAngle(azimuthOf(bin), 1000, 100);
    assert.ok(Math.abs(angle - expected) < 0.2, `${azimuthOf(bin)}°: ${angle} vs ${expected}`);
  });
  assert.ok(Math.abs(profile[18] - 5.71) < 0.2, `east: ${profile[18]}`);
});

test('ignores terrain beyond its reach', () => {
  const profile = terrainHorizon(wallToTheEast(HORIZON_REACH + 1000, 5000), LAT, LON);
  assert.equal(Math.max(...profile), 0);
});

test('looks down from a summit without casting a horizon', () => {
  const peak = (lat: number, lon: number) =>
    4000 - Math.hypot(lat - LAT, lon - LON) * METERS_PER_DEGREE * 0.3;
  assert.equal(Math.max(...terrainHorizon(peak, LAT, LON)), 0);
});

const square = (x: number, y: number, side: number, top: number) => ({
  top,
  ring: Float64Array.from(
    [
      [x - side / 2, y - side / 2],
      [x + side / 2, y - side / 2],
      [x + side / 2, y + side / 2],
      [x - side / 2, y + side / 2],
      [x - side / 2, y - side / 2],
    ].flat(),
  ),
});

test('a taller block to the north rises to the angle of its nearest wall', () => {
  const profile = buildingHorizon(0, 0, 10, [square(0, 50, 20, 40)]);
  profile.forEach((angle, bin) => {
    const azimuth = ((azimuthOf(bin) + 180) % 360) - 180;
    const expected =
      Math.abs(azimuth) <= Math.atan(10 / 40) / RAD
        ? Math.atan((30 * Math.cos(azimuth * RAD)) / 40) / RAD
        : 0;
    assert.ok(Math.abs(angle - expected) < 1e-9, `${azimuthOf(bin)}°: ${angle} vs ${expected}`);
  });
  assert.ok(Math.abs(profile[0] - 36.87) < 0.01);
});

test('a neighbour no taller than the roof casts nothing', () => {
  assert.equal(Math.max(...buildingHorizon(0, 0, 40, [square(0, 50, 20, 40)])), 0);
});

test('ignores a neighbour that overlaps the roof', () => {
  assert.equal(Math.max(...buildingHorizon(0, 0, 10, [square(3, 0, 20, 40)])), 0);
});

test('keeps the steepest of several neighbours in each direction', () => {
  const near = square(0, 30, 10, 20);
  const far = square(0, 100, 10, 200);
  const profile = buildingHorizon(0, 0, 10, [near, far]);
  assert.ok(Math.abs(profile[0] - Math.atan(190 / 95) / RAD) < 1e-9);
});
