import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localFrame, snap } from './geo.ts';

test('snaps to the nearest step without floating-point dust', () => {
  assert.equal(snap(-0.2201, 0.05), -0.2);
  assert.equal(snap(-78.5121, 0.05), -78.5);
  assert.equal(snap(-0.35, 0.05), -0.35);
  assert.equal(snap(-0.22049, 0.001), -0.22);
});

test('measures a local frame in metres and finds its way back', () => {
  const frame = localFrame(-0.2, -78.5);
  const [x, y] = frame.toMeters(-78.499, -0.199);
  assert.ok(Math.abs(x - 111.19) < 0.01 && Math.abs(y - 111.19) < 0.01, `${x}, ${y}`);
  const back = frame.toDegrees(x, y);
  assert.ok(Math.abs(back.lat + 0.199) < 1e-12 && Math.abs(back.lon + 78.499) < 1e-12);
});
