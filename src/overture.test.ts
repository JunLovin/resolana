import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toBuilding } from './overture.ts';

const square = '[[[-78.5,-0.2],[-78.4999,-0.2],[-78.4999,-0.1999],[-78.5,-0.2]]]';
const polygon = `{"type":"Polygon","coordinates":${square}}`;

test('takes a measured height first, then floors, then assumes two floors', () => {
  const measured = toBuilding({ height: 41.5, num_floors: 12, geometry: polygon });
  const floors = toBuilding({ height: null, num_floors: 12, geometry: polygon });
  const assumed = toBuilding({ height: null, num_floors: null, geometry: polygon });
  assert.deepEqual(
    [measured, floors, assumed].map(({ height, source }) => ({ height, source })),
    [
      { height: 41.5, source: 'height' },
      { height: 36, source: 'floors' },
      { height: 6, source: 'assumed' },
    ],
  );
});

test('does not trust a height or a floor count of zero', () => {
  assert.equal(toBuilding({ height: 0, num_floors: 0, geometry: polygon }).source, 'assumed');
});

test('keeps the outer ring of every polygon, as flat coordinates', () => {
  const withCourtyard = `{"type":"MultiPolygon","coordinates":[${square},[[[0,0],[1,0],[1,1],[0,0]],[[0.2,0.2],[0.4,0.2],[0.4,0.4],[0.2,0.2]]]]}`;
  const { rings, geometry } = toBuilding({
    height: null,
    num_floors: null,
    geometry: withCourtyard,
  });
  assert.deepEqual(
    rings.map((ring) => [...ring]),
    [
      [-78.5, -0.2, -78.4999, -0.2, -78.4999, -0.1999, -78.5, -0.2],
      [0, 0, 1, 0, 1, 1, 0, 0],
    ],
  );
  assert.equal(geometry, withCourtyard);
});
