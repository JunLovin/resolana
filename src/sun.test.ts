import assert from 'node:assert/strict';
import { test } from 'node:test';
import reference from './fixtures/sun-positions.json' with { type: 'json' };
import { RAD } from './geo.ts';
import { type SunPosition, sunPosition } from './sun.ts';

function separation(a: SunPosition, b: SunPosition) {
  const cosine =
    Math.sin(a.altitude * RAD) * Math.sin(b.altitude * RAD) +
    Math.cos(a.altitude * RAD) *
      Math.cos(b.altitude * RAD) *
      Math.cos((a.azimuth - b.azimuth) * RAD);
  return Math.acos(Math.min(1, cosine)) / RAD;
}

test('stays within 0.02° of NREL SPA across six cities and three decades', () => {
  for (const expected of reference.positions) {
    const actual = sunPosition(Date.parse(expected.time), expected.lat, expected.lon);
    const error = separation(actual, expected);
    assert.ok(error < 0.02, `${expected.place} ${expected.time}: ${error.toFixed(4)}°`);
  }
});

test('measures azimuth clockwise from north', () => {
  const morning = sunPosition(Date.parse('2024-03-20T12:00:00Z'), -0.22, -78.51);
  const afternoon = sunPosition(Date.parse('2024-03-20T22:00:00Z'), -0.22, -78.51);
  assert.ok(Math.abs(morning.azimuth - 90) < 5, `morning ${morning.azimuth}`);
  assert.ok(Math.abs(afternoon.azimuth - 270) < 5, `afternoon ${afternoon.azimuth}`);
});
