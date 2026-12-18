import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHorizon, parseTypicalYear } from './pvgis.ts';

const typicalYear = (radiation_db: string, irradiance_time_offset: number) => ({
  inputs: { location: { elevation: 2778, irradiance_time_offset }, meteo_data: { radiation_db } },
  outputs: {
    tmy_hourly: [
      { 'time(UTC)': '20170101:1000', 'G(h)': 0, 'Gd(h)': 0 },
      { 'time(UTC)': '20131231:1700', 'G(h)': 812.4, 'Gd(h)': 201.5 },
    ],
  },
});

test('places satellite hours at the moment the satellite saw them', () => {
  const { elevation, hours } = parseTypicalYear(typicalYear('PVGIS-SARAH3', 0.1705));
  assert.equal(elevation, 2778);
  assert.deepEqual(hours, [
    { time: Date.parse('2017-01-01T10:10:13.800Z'), global: 0, diffuse: 0 },
    { time: Date.parse('2013-12-31T17:10:13.800Z'), global: 812.4, diffuse: 201.5 },
  ]);
});

test('keeps ERA5 hours on their timestamp, whatever offset PVGIS reports', () => {
  const { hours } = parseTypicalYear(typicalYear('PVGIS-ERA5', 0.5));
  assert.deepEqual(
    hours.map((hour) => hour.time),
    [Date.parse('2017-01-01T10:00:00Z'), Date.parse('2013-12-31T17:00:00Z')],
  );
});

test('turns south-based PVGIS azimuths into north-based bins, interpolating between them', () => {
  const steps = Array.from({ length: 49 }, (_, index) => -180 + index * 7.5);
  const horizon = parseHorizon({
    outputs: { horizon_profile: steps.map((A) => ({ A, H_hor: A === 90 ? 30 : 0 })) },
  });
  const rounded = (bins: number[]) => bins.map((bin) => Number(horizon[bin]?.toFixed(9)));
  assert.deepEqual(rounded([52, 53, 54, 55, 56]), [0, 10, 30, 10, 0]);
  assert.deepEqual(rounded([0, 18, 36]), [0, 0, 0]);
});
