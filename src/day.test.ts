import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clockOffset,
  daySun,
  KEY_DAYS,
  packWindows,
  sunWindow,
  windowsOn,
  windowTurns,
} from './day.ts';
import { AZIMUTH_BINS, BIN_WIDTH } from './horizon.ts';

const LAT = -0.22;
const LON = -78.51;
const ZONE = 'America/Guayaquil';
const [EQUINOX, JUNE] = KEY_DAYS;
const equinox = daySun(EQUINOX, LAT, LON, ZONE);

const horizon = (angleAt: (azimuth: number) => number) =>
  Float64Array.from({ length: AZIMUTH_BINS }, (_, bin) => angleAt(bin * BIN_WIDTH));
const uniform = (angle: number) => horizon(() => angle);

test('follows the sun from sunrise to sunset, minute by minute, in local time', () => {
  assert.ok(equinox.sunrise > 6 * 60 && equinox.sunrise < 6 * 60 + 30, `${equinox.sunrise}`);
  assert.ok(Math.abs(equinox.altitudes.length - 12 * 60) < 10, `${equinox.altitudes.length}`);
  assert.equal(equinox.bins[0], 90 / BIN_WIDTH);
  assert.equal(equinox.bins.at(-1), 270 / BIN_WIDTH);
  assert.ok(Math.max(...equinox.altitudes) > 85);
});

test('rises north of east in June', () => {
  const { bins } = daySun(JUNE, LAT, LON, ZONE);
  assert.ok(bins[0] < 70 / BIN_WIDTH, `${bins[0] * BIN_WIDTH}°`);
});

test("reads a city's clock, summer time and half hours included", () => {
  const santiago = clockOffset('America/Santiago');
  assert.equal(santiago(Date.UTC(2026, 11, 21)), -180);
  assert.equal(santiago(Date.UTC(2026, 5, 21)), -240);
  assert.equal(clockOffset('Asia/Kathmandu')(Date.UTC(2026, 0, 1)), 345);
  assert.equal(clockOffset('UTC')(Date.UTC(2026, 0, 1)), 0);
});

test('places sunrise on the local clock', () => {
  const { sunrise } = daySun(JUNE, 40.42, -3.7, 'Europe/Madrid');
  assert.ok(sunrise > 6 * 60 + 40 && sunrise < 6 * 60 + 55, `${sunrise}`);
});

test('an open horizon sees the whole day', () => {
  assert.deepEqual(sunWindow(equinox, uniform(0)), { late: 0, early: 0 });
});

test('a horizon of 10° takes about 40 minutes from each end of the day', () => {
  const { late, early } = sunWindow(equinox, uniform(10));
  assert.ok(Math.abs(late - 40) <= 2, `${late}`);
  assert.ok(Math.abs(early - 40) <= 2, `${early}`);
});

test('a mountain to the west only shortens the afternoon', () => {
  const mountainToTheWest = horizon((azimuth) => (azimuth > 180 ? 30 : 0));
  const { late, early } = sunWindow(equinox, mountainToTheWest);
  assert.equal(late, 0);
  assert.ok(Math.abs(early - 120) <= 3, `${early}`);
});

test('a roof the sun never clears loses the whole day', () => {
  const never = { late: equinox.altitudes.length, early: 0 };
  assert.deepEqual(sunWindow(equinox, uniform(90)), never);
});

test('packs each day of windows together, place by place', () => {
  const table = packWindows([
    [
      { late: 1, early: 2 },
      { late: 3, early: 4 },
    ],
    [
      { late: 5, early: 6 },
      { late: 7, early: 8 },
    ],
  ]);
  assert.deepEqual([...windowsOn(table, 2, 0)], [1, 2, 5, 6]);
  assert.deepEqual([...windowsOn(table, 2, 1)], [3, 4, 7, 8]);
});

test('finds the places whose sun comes or goes between two minutes', () => {
  const windows = Uint16Array.from([2, 3, 0, 0, 10, 0]);
  const turning = windowTurns(windows, 3, 10);
  assert.deepEqual([...turning(0, 0)], [1]);
  assert.deepEqual([...turning(1, 6)], [0]);
  assert.deepEqual([...turning(3, 7)], [0]);
  assert.deepEqual([...turning(-40, 50)], [1, 0, 0, 1, 2, 2]);
  assert.deepEqual([...turning(11, 50)], []);
});
