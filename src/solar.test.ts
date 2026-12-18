import assert from 'node:assert/strict';
import { test } from 'node:test';
import { syntheticYear } from './fixtures/synthetic-year.ts';
import { AZIMUTH_BINS } from './horizon.ts';
import { daylight, irradiation, panelsOn, sunPath } from './solar.ts';
import { sunPosition } from './sun.ts';

const LAT = -0.22;
const LON = -78.51;
const ZONE = 'America/Guayaquil';

const year = syntheticYear(LAT, LON);
const path = sunPath(year, LAT, LON);
const totalBeam = year.reduce((sum, hour) => sum + (hour.global - hour.diffuse) / 1000, 0);
const totalDiffuse = year.reduce((sum, hour) => sum + hour.diffuse / 1000, 0);

const uniform = (angle: number) => new Float64Array(AZIMUTH_BINS).fill(angle);

function bruteForceBeam(horizon: Float64Array) {
  let beam = 0;
  for (const hour of year) {
    const { azimuth, altitude } = sunPosition(hour.time, LAT, LON);
    const bin = Math.round(azimuth / (360 / AZIMUTH_BINS)) % AZIMUTH_BINS;
    if (altitude > horizon[bin]) beam += (hour.global - hour.diffuse) / 1000;
  }
  return beam;
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

test('an open horizon keeps all the light', () => {
  const result = irradiation(path, uniform(0));
  assert.ok(Math.abs(result.beam - totalBeam) < 1e-9);
  assert.ok(Math.abs(result.diffuse - totalDiffuse) < 1e-9);
});

test('a closed horizon keeps none of it', () => {
  const result = irradiation(path, uniform(90));
  assert.equal(result.beam, 0);
  assert.ok(result.diffuse < 1e-9);
});

test('a uniform 30° horizon keeps three quarters of the diffuse light', () => {
  assert.ok(Math.abs(irradiation(path, uniform(30)).diffuse - 0.75 * totalDiffuse) < 1e-9);
});

test('agrees with a brute-force sum over every hour of the year', () => {
  const next = random(42);
  for (let trial = 0; trial < 25; trial++) {
    const horizon = Float64Array.from({ length: AZIMUTH_BINS }, () => next() * 60);
    const expected = bruteForceBeam(horizon);
    assert.ok(Math.abs(irradiation(path, horizon).beam - expected) < 1e-9, `trial ${trial}`);
  }
});

test('spreads a day of light over the local hours, brightest around noon', () => {
  const shares = daylight(year, ZONE);
  assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) < 1e-12);
  assert.equal(shares.indexOf(Math.max(...shares)), 12);
  assert.equal(shares[0], 0);
});

test('counts the whole panels that fit on a roof', () => {
  assert.equal(panelsOn(30), 9);
  assert.equal(panelsOn(3), 0);
});
