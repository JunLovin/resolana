import { parseArgs } from 'node:util';
import { type City, mapCity, percentiles, type View } from './city.ts';
import { clockOffset, KEY_DAYS } from './day.ts';
import { loadElevation } from './dem.ts';
import { grow } from './geo.ts';
import { AZIMUTH_BINS, HORIZON_REACH, terrainHorizon } from './horizon.ts';
import { ASSUMED_FLOORS } from './overture.ts';
import { typicalYear } from './pvgis.ts';
import { capacity, irradiation, PERFORMANCE_RATIO, sunPath, USABLE_ROOF_SHARE } from './solar.ts';

const USAGE = `Usage:
  resolana point --lat=<degrees> --lon=<degrees>
  resolana city <name> --bbox=<west,south,east,north> --zone=<time zone> [--view=<zoom/lat/lon/bearing/pitch>]

A city's files go to data/, named after it. The time zone is an IANA name such as America/Guayaquil,
and the view is the end of the map's address once you have framed the city, as in #13.3/-0.193/-78.483/-72/66.`;
const BLOCKS = '▁▂▃▄▅▆▇█';
const SPARKLINE_CEILING = 45;
const LARGEST_CITY = 1;
const EQUINOX = new Date(KEY_DAYS[0]).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    lat: { type: 'string' },
    lon: { type: 'string' },
    bbox: { type: 'string' },
    zone: { type: 'string' },
    view: { type: 'string' },
  },
});

const number = (value: number, digits = 0) =>
  value.toLocaleString('en-US', { maximumFractionDigits: digits });

if (positionals[0] === 'point') await point(Number(values.lat), Number(values.lon));
else if (positionals[0] === 'city' && positionals[1]) await city(parseCity(positionals[1]));
else usage();

function usage(): never {
  console.error(USAGE);
  process.exit(1);
}

function parseCity(name: string): City {
  const zone = values.zone ?? '';
  try {
    clockOffset(zone);
  } catch {
    usage();
  }
  const city: City = { name, bounds: parseBounds(values.bbox), zone };
  if (values.view) city.view = parseView(values.view);
  return city;
}

function parseView(view: string): View {
  const numbers = view.replace(/^#/, '').split('/').map(Number);
  if (numbers.length !== 5 || !numbers.every(Number.isFinite)) usage();
  const [zoom, lat, lon, bearing, pitch] = numbers;
  return { center: [lon, lat], zoom, bearing, pitch };
}

function parseBounds(bbox = '') {
  const [west, south, east, north] = bbox.split(',').map(Number);
  const valid =
    -180 <= west && west < east && east <= 180 && -90 <= south && south < north && north <= 90;
  if (!valid) usage();
  if ((east - west) * (north - south) > LARGEST_CITY) {
    console.error(`That box covers more than ${LARGEST_CITY} square degree: pick one city.`);
    process.exit(1);
  }
  return { south, west, north, east };
}

async function point(lat: number, lon: number) {
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) usage();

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
  const sparkline = Array.from({ length: AZIMUTH_BINS / 2 }, (_, index) => {
    const angle = Math.max(horizon[2 * index], horizon[2 * index + 1]);
    const level = Math.floor((angle / SPARKLINE_CEILING) * BLOCKS.length);
    return BLOCKS[Math.min(BLOCKS.length - 1, level)];
  }).join('');

  console.log(`
${lat}, ${lon} · ${number(elevationAt(lat, lon))} m

Horizon      ${sparkline}  highest ${number(horizon[highest], 1)}° at ${(highest * 360) / AZIMUTH_BINS}°
             N        E        S        W
Irradiation  ${number(total)} kWh/m² a year (beam ${number(shaded.beam)}, diffuse ${number(shaded.diffuse)})
Shading      ${number((1 - total / (open.beam + open.diffuse)) * 100, 1)}% lost to the terrain
Yield        ${number(total * PERFORMANCE_RATIO)} kWh per kWp a year
`);
}

async function city(place: City) {
  const output = `data/${slugOf(place.name)}`;
  const { summary, buildings, roofs, tiles, seconds, bytes } = await mapCity(place, output);
  const { release, yieldPercentiles: yields } = summary;
  const sources = Object.groupBy(buildings, (building) => building.source);
  const shades = percentiles(roofs.map((roof) => roof.shade));
  const [lateness, earliness] = (['late', 'early'] as const).map((end) =>
    percentiles(roofs.map((roof) => roof.sun[0][end])),
  );
  const peakPower = roofs.reduce((sum, roof) => sum + capacity(roof.area), 0);
  const energy = roofs.reduce((sum, roof) => sum + capacity(roof.area) * roof.specificYield, 0);

  console.log(`
${number(buildings.length)} buildings from Overture ${release} · roofs assessed in ${number(seconds.roofs)} s · ${number(seconds.total)} s in all

Heights      ${number(sources.height?.length ?? 0)} measured · ${number(sources.floors?.length ?? 0)} from floors · ${number(sources.assumed?.length ?? 0)} assumed at ${ASSUMED_FLOORS} floors
Yield        median ${number(yields[50])} kWh per kWp a year · middle 80% ${number(yields[10])} to ${number(yields[90])}
Shade        median ${number(shades[50] * 100, 1)}% · ${number(roofs.filter((roof) => roof.shade > 0.1).length)} roofs lose more than 10%
Sun          on ${EQUINOX} the median roof sees the sun ${lateness[50]} min after sunrise and loses it ${earliness[50]} min before sunset
Potential    ${number(peakPower / 1000)} MWp on ${USABLE_ROOF_SHARE * 100}% of the roof area · ${number(energy / 1e6)} GWh a year
Tiles        ${tiles} · ${number(bytes / 1e6, 1)} MB
`);
}

function slugOf(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
