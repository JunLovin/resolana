import { clockOffset, MINUTE } from './day.ts';
import { RAD } from './geo.ts';
import { AZIMUTH_BINS, BIN_WIDTH } from './horizon.ts';
import { sunPosition } from './sun.ts';

export const PERFORMANCE_RATIO = 0.78;
export const USABLE_ROOF_SHARE = 0.6;
export const PEAK_POWER_PER_PANEL_M2 = 0.2;
export const PANEL_PEAK_POWER = 0.4;
const PANEL_AREA = PANEL_PEAK_POWER / PEAK_POWER_PER_PANEL_M2;

export type HourlyIrradiance = { time: number; global: number; diffuse: number };

export type SunPath = {
  diffuse: number;
  bins: { altitudes: Float64Array; beamAbove: Float64Array }[];
};

export type Irradiation = { beam: number; diffuse: number };

export function sunPath(hours: HourlyIrradiance[], lat: number, lon: number): SunPath {
  const sunlit: { altitude: number; beam: number }[][] = Array.from(
    { length: AZIMUTH_BINS },
    () => [],
  );
  let diffuse = 0;

  for (const hour of hours) {
    diffuse += hour.diffuse / 1000;
    const beam = (hour.global - hour.diffuse) / 1000;
    if (beam <= 0) continue;
    const { azimuth, altitude } = sunPosition(hour.time, lat, lon);
    sunlit[Math.round(azimuth / BIN_WIDTH) % AZIMUTH_BINS].push({ altitude, beam });
  }

  return {
    diffuse,
    bins: sunlit.map((hoursInBin) => {
      hoursInBin.sort((a, b) => a.altitude - b.altitude);
      const altitudes = Float64Array.from(hoursInBin, (hour) => hour.altitude);
      const beamAbove = new Float64Array(hoursInBin.length + 1);
      for (let i = hoursInBin.length - 1; i >= 0; i--) {
        beamAbove[i] = beamAbove[i + 1] + hoursInBin[i].beam;
      }
      return { altitudes, beamAbove };
    }),
  };
}

export function irradiation(path: SunPath, horizon: ArrayLike<number>): Irradiation {
  let beam = 0;
  let openSky = 0;
  path.bins.forEach(({ altitudes, beamAbove }, bin) => {
    const angle = horizon[bin];
    beam += beamAbove[firstAbove(altitudes, angle)];
    openSky += Math.cos(angle * RAD) ** 2;
  });
  return { beam, diffuse: (path.diffuse * openSky) / AZIMUTH_BINS };
}

function firstAbove(sorted: Float64Array, value: number) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sorted[middle] > value) high = middle;
    else low = middle + 1;
  }
  return low;
}

export function capacity(roofArea: number) {
  return roofArea * USABLE_ROOF_SHARE * PEAK_POWER_PER_PANEL_M2;
}

export function panelsOn(roofArea: number) {
  return Math.floor((roofArea * USABLE_ROOF_SHARE) / PANEL_AREA);
}

export function daylight(hours: HourlyIrradiance[], zone: string) {
  const offset = clockOffset(zone);
  const shares = new Array<number>(24).fill(0);
  for (const { time, global } of hours) {
    shares[new Date(time + offset(time) * MINUTE).getUTCHours()] += global;
  }
  const total = shares.reduce((sum, share) => sum + share, 0);
  return shares.map((share) => share / total);
}
