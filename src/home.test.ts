import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blackoutDay, type PoweredHour, sizeSystem } from './home.ts';
import { PANEL_PEAK_POWER } from './solar.ts';

const YIELD = 1250;
const USE = 146;
const LOAD = USE / 730;
const HALF_DAY = Array.from({ length: 24 }, (_, hour) => (hour >= 6 && hour < 18 ? 1 / 12 : 0));
const ENOUGH = LOAD * 24 * 365;

const hours = (day: PoweredHour[]) => day.reduce((sum, hour) => sum + hour.sun + hour.battery, 0);

test('sizes a system to cover a year of use with the fewest panels', () => {
  const system = sizeSystem(500, YIELD, USE);
  assert.equal(system.coverage, 1);
  assert.ok(system.yearly >= USE * 12);
  assert.ok(system.yearly - PANEL_PEAK_POWER * YIELD < USE * 12);
});

test('stops at the panels a small roof fits', () => {
  const system = sizeSystem(10, YIELD, USE);
  assert.equal(system.panels, 3);
  assert.ok(system.needed > system.panels);
  assert.equal(system.coverage, (3 * PANEL_PEAK_POWER * YIELD) / (USE * 12));
});

test('panels without a battery keep the lights on while the sun is up', () => {
  const day = blackoutDay(ENOUGH, HALF_DAY, USE, 0);
  assert.equal(hours(day), 12);
  assert.ok(day.every((hour) => hour.battery === 0));
});

test('a battery carries the night with what the panels spare by day', () => {
  assert.ok(Math.abs(hours(blackoutDay(ENOUGH, HALF_DAY, USE, LOAD * 6)) - 18) < 1e-9);
  assert.ok(Math.abs(hours(blackoutDay(ENOUGH, HALF_DAY, USE, LOAD * 12)) - 24) < 1e-9);
});

test('a battery with nothing to refill it is empty once a long blackout settles in', () => {
  assert.equal(hours(blackoutDay(0, HALF_DAY, USE, LOAD * 12)), 0);
});

test('a battery only stores what the panels spare', () => {
  const day = blackoutDay(ENOUGH / 2, HALF_DAY, USE, LOAD * 24);
  assert.ok(Math.abs(hours(day) - 12) < 1e-9);
});
