import { RAD } from './geo.ts';

const DAY_MS = 86_400_000;
const UNIX_EPOCH_JULIAN_DAY = 2_440_587.5;
const J2000_JULIAN_DAY = 2_451_545;

export type SunPosition = { azimuth: number; altitude: number };

export function sunPosition(time: number, lat: number, lon: number): SunPosition {
  const t = (time / DAY_MS + UNIX_EPOCH_JULIAN_DAY - J2000_JULIAN_DAY) / 36_525;
  const meanLongitude = (280.46646 + t * (36_000.76983 + t * 0.0003032)) * RAD;
  const meanAnomaly = (357.52911 + t * (35_999.05029 - t * 0.0001537)) * RAD;
  const eccentricity = 0.016708634 - t * (0.000042037 + t * 0.0000001267);
  const equationOfCenter =
    Math.sin(meanAnomaly) * (1.914602 - t * (0.004817 + t * 0.000014)) +
    Math.sin(2 * meanAnomaly) * (0.019993 - t * 0.000101) +
    Math.sin(3 * meanAnomaly) * 0.000289;
  const ascendingNode = (125.04 - 1934.136 * t) * RAD;
  const apparentLongitude =
    meanLongitude + (equationOfCenter - 0.00569 - 0.00478 * Math.sin(ascendingNode)) * RAD;
  const meanObliquity =
    23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquity = (meanObliquity + 0.00256 * Math.cos(ascendingNode)) * RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(apparentLongitude));

  const y = Math.tan(obliquity / 2) ** 2;
  const equationOfTime =
    (4 / RAD) *
    (y * Math.sin(2 * meanLongitude) -
      2 * eccentricity * Math.sin(meanAnomaly) +
      4 * eccentricity * y * Math.sin(meanAnomaly) * Math.cos(2 * meanLongitude) -
      0.5 * y * y * Math.sin(4 * meanLongitude) -
      1.25 * eccentricity * eccentricity * Math.sin(2 * meanAnomaly));

  const minutesOfDay = (((time % DAY_MS) + DAY_MS) % DAY_MS) / 60_000;
  const hourAngle = ((minutesOfDay + equationOfTime + 4 * lon) / 4 - 180) * RAD;
  const latitude = lat * RAD;

  const altitude = Math.asin(
    Math.sin(latitude) * Math.sin(declination) +
      Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle),
  );
  const azimuthFromSouth = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(latitude) - Math.tan(declination) * Math.cos(latitude),
  );

  return { azimuth: (azimuthFromSouth / RAD + 540) % 360, altitude: altitude / RAD };
}
