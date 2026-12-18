import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstHit, type Prism } from './ray.ts';

const box = (west: number, east: number, height: number): Prism => ({
  ring: [west, -5, east, -5, east, 5, west, 5, west, -5],
  base: 0,
  top: height,
});

const camera = { x: 0, y: 0, z: 100 };
const ground = { x: 100, y: 0, z: 0 };

test('hits the roof the ray comes down on', () => {
  assert.equal(firstHit(camera, ground, [box(85, 95, 10)]), 0);
});

test('a tower in front hides the house behind it', () => {
  assert.equal(firstHit(camera, ground, [box(85, 95, 10), box(40, 50, 80)]), 1);
});

test('the ray can pass over a low roof to the one behind', () => {
  assert.equal(firstHit(camera, ground, [box(40, 50, 20), box(85, 95, 10)]), 1);
});

test('misses buildings beside the ray', () => {
  assert.equal(firstHit(camera, { x: 100, y: 50, z: 0 }, [box(85, 95, 10)]), -1);
});
