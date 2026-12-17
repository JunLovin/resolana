import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import {
  addProtocol,
  GeolocateControl,
  type MapGeoJSONFeature,
  Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import type { CitySummary } from '../src/city.ts';
import { basemap } from './basemap.ts';
import { panel, type RoofProperties } from './panel.ts';

const CITY = 'quito';
const VIEW = {
  center: [-78.483, -0.193] as [number, number],
  zoom: 13.3,
  pitch: 66,
  bearing: -72,
};
const data = new URL(import.meta.env.VITE_DATA_URL ?? '/', location.href);

setWorkerUrl(workerUrl);
addProtocol('pmtiles', new Protocol({ metadata: true }).tile);

const response = await fetch(new URL(`${CITY}.json`, data)).catch(() => undefined);
if (!response?.ok) {
  document.getElementById('error')?.removeAttribute('hidden');
  throw new Error(`Could not load ${CITY}.json from ${data}`);
}
const summary: CitySummary = await response.json();
const show = panel(summary);

const map = new MapLibre({
  container: 'map',
  style: basemap(`pmtiles://${new URL(`${CITY}.pmtiles`, data)}`, summary.yieldPercentiles),
  ...VIEW,
  maxPitch: 80,
  hash: true,
  attributionControl: { compact: true },
});
map.addControl(new NavigationControl({ visualizePitch: true }));
map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true } }));

let selected: MapGeoJSONFeature | undefined;

function select(roof?: MapGeoJSONFeature) {
  if (selected) map.setFeatureState(selected, { selected: false });
  selected = roof;
  if (roof) map.setFeatureState(roof, { selected: true });
  show(roof?.properties as RoofProperties | undefined);
}

map.on('click', (event) =>
  select(map.queryRenderedFeatures(event.point, { layers: ['roofs'] })[0]),
);
map.on('mouseenter', 'roofs', () => {
  map.getCanvas().style.cursor = 'pointer';
});
map.on('mouseleave', 'roofs', () => {
  map.getCanvas().style.cursor = '';
});
document.getElementById('close')?.addEventListener('click', () => select());
addEventListener('keydown', (event) => {
  if (event.key === 'Escape') select();
});
