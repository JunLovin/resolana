import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import {
  addProtocol,
  GeolocateControl,
  Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles, Protocol } from 'pmtiles';
import type { CitySummary } from '../src/city.ts';
import { basemap, ROOFS } from './basemap.ts';
import { cityPicker } from './cities.ts';
import { clock } from './clock.ts';
import { panel } from './panel.ts';
import { type Roof, roofAt } from './pick.ts';
import { loadWindows, sunlight } from './sun.ts';

const CITY =
  new URLSearchParams(location.search).get('ciudad')?.replace(/[^a-z0-9-]/g, '') || 'quito';
const FIT_PITCH = 60;
const data = new URL(import.meta.env.VITE_DATA_URL ?? '/', location.href);

setWorkerUrl(workerUrl);
const protocol = new Protocol({ metadata: true });
addProtocol('pmtiles', protocol.tile);

const response = await fetch(new URL(`${CITY}.json`, data)).catch(() => undefined);
if (!response?.ok) {
  document.getElementById('error')?.removeAttribute('hidden');
  throw new Error(`Could not load ${CITY}.json from ${data}`);
}
const summary: CitySummary = await response.json();
const { name, bounds, view } = summary;
document.title = `Resolana: el sol en cada techo de ${name}`;
for (const place of document.querySelectorAll('[data-city]')) place.textContent = name;
cityPicker(data, CITY);
const show = panel(summary);
const tiles = new URL(`${CITY}.pmtiles`, data).href;
const archive = new PMTiles(tiles);
protocol.add(archive);

const map = new MapLibre({
  container: 'map',
  style: basemap(`pmtiles://${tiles}`, summary.yieldPercentiles),
  ...(view ?? {
    bounds: [bounds.west, bounds.south, bounds.east, bounds.north],
    fitBoundsOptions: { pitch: FIT_PITCH },
  }),
  maxPitch: 80,
  hash: true,
  attributionControl: { compact: true },
});
map.addControl(new NavigationControl({ visualizePitch: true }));
map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true } }));
const loaded = new Promise((resolve) => map.once('load', resolve));

let selected: Roof | undefined;
let clicks = 0;

const sunOn = clock(
  summary,
  async () => {
    const [windows] = await Promise.all([loadWindows(new URL(`${CITY}.sun.bin`, data)), loaded]);
    return sunlight(map, summary, windows);
  },
  render,
);

function render() {
  show(selected?.properties, selected && sunOn(selected.id));
}

function select(roof?: Roof) {
  if (selected) map.setFeatureState({ ...ROOFS, id: selected.id }, { selected: false });
  selected = roof;
  if (roof) map.setFeatureState({ ...ROOFS, id: roof.id }, { selected: true });
  render();
}

map.on('click', async ({ point }) => {
  const click = ++clicks;
  const roof = await roofAt(map, archive, point);
  if (click === clicks) select(roof);
});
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
