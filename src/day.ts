import { AZIMUTH_BINS, BIN_WIDTH } from './horizon.ts';
import { sunPosition } from './sun.ts';

export const MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;

export const KEY_DAYS = [
  Date.UTC(2026, 2, 20),
  Date.UTC(2026, 5, 21),
  Date.UTC(2026, 8, 22),
  Date.UTC(2026, 11, 21),
];

export type Day = { midnight: number; sunrise: number; altitudes: number[]; bins: number[] };

export type SunWindow = { late: number; early: number };

export function clockOffset(zone: string) {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
  return (time: number) => {
    const name = format.formatToParts(time).find((part) => part.type === 'timeZoneName')?.value;
    const [, sign, hours, minutes] = name?.match(/([+-])(\d+):(\d+)/) ?? ['', '+', '0', '0'];
    return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
  };
}

export function daySun(day: number, lat: number, lon: number, zone: string): Day {
  const midnight = day - clockOffset(zone)(day) * MINUTE;
  const altitudes: number[] = [];
  const bins: number[] = [];
  let sunrise = -1;
  for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
    const { azimuth, altitude } = sunPosition(midnight + minute * MINUTE, lat, lon);
    if (altitude <= 0) {
      if (sunrise >= 0) break;
      continue;
    }
    if (sunrise < 0) sunrise = minute;
    altitudes.push(altitude);
    bins.push(Math.round(azimuth / BIN_WIDTH) % AZIMUTH_BINS);
  }
  return { midnight, sunrise, altitudes, bins };
}

export function sunWindow({ altitudes, bins }: Day, horizon: ArrayLike<number>): SunWindow {
  const lit = (minute: number) => altitudes[minute] > horizon[bins[minute]];
  let first = 0;
  while (first < altitudes.length && !lit(first)) first++;
  if (first === altitudes.length) return { late: first, early: 0 };
  let last = altitudes.length - 1;
  while (!lit(last)) last--;
  return { late: first, early: altitudes.length - 1 - last };
}

export function packWindows(places: SunWindow[][]) {
  const table = new Uint16Array(places.length * (places[0]?.length ?? 0) * 2);
  places.forEach((windows, place) => {
    windows.forEach(({ late, early }, day) => {
      const at = (day * places.length + place) * 2;
      table[at] = late;
      table[at + 1] = early;
    });
  });
  return table;
}

export const windowsOn = (table: Uint16Array, places: number, day: number) =>
  table.subarray(day * places * 2, (day + 1) * places * 2);

export function windowTurns(windows: Uint16Array, places: number, length: number) {
  const starts = new Uint32Array(length + 2);
  const turns = (place: number) => [windows[2 * place], length - windows[2 * place + 1]];
  for (let place = 0; place < places; place++) {
    for (const minute of turns(place)) starts[minute + 1]++;
  }
  for (let minute = 1; minute < starts.length; minute++) starts[minute] += starts[minute - 1];
  const ordered = new Uint32Array(2 * places);
  const next = starts.slice();
  for (let place = 0; place < places; place++) {
    for (const minute of turns(place)) ordered[next[minute]++] = place;
  }
  return (from: number, to: number) => {
    const at = (minute: number) => starts[Math.min(length + 1, Math.max(0, minute))];
    return ordered.subarray(at(from), at(to + 1));
  };
}
