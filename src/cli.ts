import { parseArgs } from 'node:util';
import { loadElevation } from './dem.ts';
import { grow } from './geo.ts';
import { AZIMUTH_BINS, HORIZON_REACH, terrainHorizon } from './horizon.ts';
import { typicalYear } from './pvgis.ts';
import { irradiation, PERFORMANCE_RATIO, sunPath } from './solar.ts';

const USAGE = 'Usage: resolana point --lat=<degrees> --lon=<degrees>';
const BLOCKS = '▁▂▃▄▅▆▇█';
const SPARKLINE_CEILING = 45;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { lat: { type: 'string' }, lon: { type: 'string' } },
});
const lat = Number(values.lat);
const lon = Number(values.lon);

if (positionals[0] !== 'point' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) {
  console.error(USAGE);
  process.exit(1);
}

const [elevationAt, { hours }] = await Promise.all([
  loadElevation(grow({ south: lat, west: lon, north: lat, east: lon }, HORIZON_REACH)),
  typicalYear(lat, lon),
]);
const horizon = terrainHorizon(elevationAt, lat, lon);
const path = sunPath(hours, lat, lon);
const open = irradiation(path, new Float64Array(AZIMUTH_BINS));
const shaded = irradiation(path, horizon);
const total = shaded.beam + shaded.diffuse;
const highest = horizon.indexOf(Math.max(...horizon));

const number = (value: number, digits = 0) =>
  value.toLocaleString('en-US', { maximumFractionDigits: digits });
const sparkline = Array.from({ length: AZIMUTH_BINS / 2 }, (_, index) => {
  const angle = Math.max(horizon[2 * index], horizon[2 * index + 1]);
  return BLOCKS[
    Math.min(BLOCKS.length - 1, Math.floor((angle / SPARKLINE_CEILING) * BLOCKS.length))
  ];
}).join('');

console.log(`
${lat}, ${lon} · ${number(elevationAt(lat, lon))} m

Horizon      ${sparkline}  highest ${number(horizon[highest], 1)}° at ${(highest * 360) / AZIMUTH_BINS}°
             N        E        S        W
Irradiation  ${number(total)} kWh/m² a year (beam ${number(shaded.beam)}, diffuse ${number(shaded.diffuse)})
Shading      ${number((1 - total / (open.beam + open.diffuse)) * 100, 1)}% lost to the terrain
Yield        ${number(total * PERFORMANCE_RATIO)} kWh per kWp a year
`);
