import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EARTH_RADIUS, METERS_PER_DEGREE, RAD } from './geo.ts';
import { AZIMUTH_BINS, HORIZON_REACH, horizonProfile } from './horizon.ts';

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
  assert.deepEqual([...horizonProfile(() => 2800, LAT, LON)], new Array(AZIMUTH_BINS).fill(0));
});

test('a wall to the east matches its analytic profile, earth curvature included', () => {
  const profile = horizonProfile(wallToTheEast(1000, 100), LAT, LON);
  profile.forEach((angle, bin) => {
    const expected = expectedWallAngle(azimuthOf(bin), 1000, 100);
    assert.ok(Math.abs(angle - expected) < 0.2, `${azimuthOf(bin)}°: ${angle} vs ${expected}`);
  });
  assert.ok(Math.abs(profile[18] - 5.71) < 0.2, `east: ${profile[18]}`);
});

test('ignores terrain beyond its reach', () => {
  const profile = horizonProfile(wallToTheEast(HORIZON_REACH + 1000, 5000), LAT, LON);
  assert.equal(Math.max(...profile), 0);
});

test('looks down from a summit without casting a horizon', () => {
  const peak = (lat: number, lon: number) =>
    4000 - Math.hypot(lat - LAT, lon - LON) * METERS_PER_DEGREE * 0.3;
  assert.equal(Math.max(...horizonProfile(peak, LAT, LON)), 0);
});
