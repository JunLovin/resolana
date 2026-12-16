import { download } from './cache.ts';
import { AZIMUTH_BINS } from './horizon.ts';
import type { HourlyIrradiance } from './solar.ts';

const API = 'https://re.jrc.ec.europa.eu/api/v5_3';
const HOUR_MS = 3_600_000;
const CENTRED_ON_THE_HOUR = 'PVGIS-ERA5';

export type TypicalYearResponse = {
  inputs: {
    location: { elevation: number; irradiance_time_offset: number };
    meteo_data: { radiation_db: string };
  };
  outputs: { tmy_hourly: { 'time(UTC)': string; 'G(h)': number; 'Gd(h)': number }[] };
};

export type HorizonResponse = {
  outputs: { horizon_profile: { A: number; H_hor: number }[] };
};

export async function typicalYear(lat: number, lon: number, shaded = false) {
  return parseTypicalYear(await get(`tmy?lat=${lat}&lon=${lon}&usehorizon=${Number(shaded)}`));
}

export async function horizon(lat: number, lon: number) {
  return parseHorizon(await get(`printhorizon?lat=${lat}&lon=${lon}`));
}

async function get(query: string) {
  const bytes = await download(`${API}/${query}&outputformat=json`);
  if (!bytes) throw new Error(`PVGIS has nothing for ${query}`);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function parseTypicalYear({ inputs, outputs }: TypicalYearResponse) {
  const offset =
    inputs.meteo_data.radiation_db === CENTRED_ON_THE_HOUR
      ? 0
      : inputs.location.irradiance_time_offset;
  if (!Number.isFinite(offset)) throw new Error('PVGIS did not say when its hours were measured');
  const hours: HourlyIrradiance[] = outputs.tmy_hourly.map((row) => ({
    time: parseTime(row['time(UTC)']) + offset * HOUR_MS,
    global: row['G(h)'],
    diffuse: row['Gd(h)'],
  }));
  return { elevation: inputs.location.elevation, hours };
}

export function parseHorizon(response: HorizonResponse): Float64Array {
  const points = response.outputs.horizon_profile
    .map(({ A, H_hor }) => ({ azimuth: A + 180, angle: H_hor }))
    .sort((a, b) => a.azimuth - b.azimuth);

  return Float64Array.from({ length: AZIMUTH_BINS }, (_, bin) => {
    const azimuth = (bin * 360) / AZIMUTH_BINS;
    const after = points.findIndex((point) => point.azimuth >= azimuth);
    const next = points[after];
    const previous = points[after - 1];
    if (!next) throw new Error(`PVGIS horizon stops before ${azimuth}°`);
    if (!previous || next.azimuth === azimuth) return next.angle;
    const share = (azimuth - previous.azimuth) / (next.azimuth - previous.azimuth);
    return previous.angle + (next.angle - previous.angle) * share;
  });
}

function parseTime(stamp: string) {
  const match = /^(\d{4})(\d{2})(\d{2}):(\d{2})(\d{2})$/.exec(stamp);
  if (!match) throw new Error(`Unexpected PVGIS time ${stamp}`);
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  return Date.UTC(year, month - 1, day, hour, minute);
}
