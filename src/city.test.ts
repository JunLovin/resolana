import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentiles } from './city.ts';

test('reads every percentile from the sorted values', () => {
  const values = Array.from({ length: 1001 }, (_, index) => 1000 - index);
  const result = percentiles(values);
  assert.equal(result.length, 101);
  assert.deepEqual([result[0], result[10], result[50], result[100]], [0, 100, 500, 1000]);
});
