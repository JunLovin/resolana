import { contains } from './horizon.ts';

export type Point3 = { x: number; y: number; z: number };

export type Prism = { ring: ArrayLike<number>; base: number; top: number };

export function firstHit(from: Point3, to: Point3, prisms: Prism[]) {
  const along = (z: number) => Math.max(0, (from.z - z) / (from.z - to.z));
  let nearest = Number.POSITIVE_INFINITY;
  let hit = -1;
  prisms.forEach(({ ring, base, top }, index) => {
    const enter = along(top);
    const leave = along(base);
    const ax = from.x + enter * (to.x - from.x);
    const ay = from.y + enter * (to.y - from.y);
    const bx = from.x + leave * (to.x - from.x);
    const by = from.y + leave * (to.y - from.y);
    const share = contains(ring, ax, ay) ? 0 : firstCrossing(ring, ax, ay, bx, by);
    const distance = enter + share * (leave - enter);
    if (distance < nearest) {
      nearest = distance;
      hit = index;
    }
  });
  return hit;
}

function firstCrossing(ring: ArrayLike<number>, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  let first = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 3 < ring.length; i += 2) {
    const ex = ring[i + 2] - ring[i];
    const ey = ring[i + 3] - ring[i + 1];
    const across = dx * ey - dy * ex;
    if (across === 0) continue;
    const share = ((ring[i] - ax) * ey - (ring[i + 1] - ay) * ex) / across;
    const edge = ((ring[i] - ax) * dy - (ring[i + 1] - ay) * dx) / across;
    if (share >= 0 && share <= 1 && edge >= 0 && edge <= 1) first = Math.min(first, share);
  }
  return first;
}
