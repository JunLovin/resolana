import type {
  DataDrivenPropertyValueSpecification,
  ExpressionSpecification,
  RasterDEMSourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';

export const NIGHT = '#0c1330';
export const SUNLIGHT = ['#3b2516', '#7a3a14', '#c45f1b', '#ee9a2e', '#ffd257'];
export const SCALE_PERCENTILES = [1, 5, 25, 50, 99];
export const ROOFS = { source: 'roofs', sourceLayer: 'roofs' };
const SELECTED = '#ffffff';

const ROAD = '#1f2a5c';
const LABEL = '#a9b1d6';
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:es'], ['get', 'name']];
const FONT = ['Noto Sans Regular'];

const TERRAIN: RasterDEMSourceSpecification = {
  type: 'raster-dem',
  tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  tileSize: 512,
  maxzoom: 12,
  encoding: 'terrarium',
  attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>',
};

const width = (stops: [number, number][]): DataDrivenPropertyValueSpecification<number> => [
  'interpolate',
  ['exponential', 1.6],
  ['zoom'],
  ...stops.flat(),
];

const classIn = (classes: string[]): ExpressionSpecification => [
  'in',
  ['get', 'class'],
  ['literal', classes],
];

export function basemap(roofs: string, yieldPercentiles: number[]): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      streets: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      terrain: TERRAIN,
      relief: TERRAIN,
      roofs: { type: 'vector', url: roofs },
    },
    terrain: { source: 'terrain', exaggeration: 1 },
    sky: {
      'sky-color': '#060b20',
      'horizon-color': '#27325f',
      'fog-color': NIGHT,
      'sky-horizon-blend': 0.7,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.7,
    },
    light: { anchor: 'map', position: [1.5, 240, 40], intensity: 0.35 },
    layers: [
      { id: 'night', type: 'background', paint: { 'background-color': NIGHT } },
      {
        id: 'relief',
        type: 'hillshade',
        source: 'relief',
        paint: {
          'hillshade-exaggeration': 0.45,
          'hillshade-shadow-color': '#03071a',
          'hillshade-highlight-color': '#2e3d7d',
          'hillshade-accent-color': NIGHT,
        },
      },
      {
        id: 'parks',
        type: 'fill',
        source: 'streets',
        'source-layer': 'landuse',
        filter: classIn(['park']),
        paint: { 'fill-color': '#132c4f' },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'streets',
        'source-layer': 'water',
        paint: { 'fill-color': '#081a45' },
      },
      {
        id: 'minor-roads',
        type: 'line',
        source: 'streets',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: classIn(['minor', 'service', 'track']),
        paint: {
          'line-color': ROAD,
          'line-width': width([
            [13, 0.4],
            [18, 6],
          ]),
        },
      },
      {
        id: 'roads',
        type: 'line',
        source: 'streets',
        'source-layer': 'transportation',
        filter: classIn(['primary', 'secondary', 'tertiary', 'trunk', 'motorway']),
        paint: {
          'line-color': '#2b3878',
          'line-width': width([
            [10, 0.6],
            [18, 14],
          ]),
        },
      },
      {
        id: 'roofs',
        type: 'fill-extrusion',
        source: 'roofs',
        'source-layer': 'roofs',
        paint: {
          'fill-extrusion-color': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            SELECTED,
            [
              'interpolate',
              ['linear'],
              ['get', 'specificYield'],
              ...SCALE_PERCENTILES.flatMap((percent, index) => [
                yieldPercentiles[percent],
                SUNLIGHT[index],
              ]),
            ],
          ],
          'fill-extrusion-height': ['get', 'height'],
        },
      },
      {
        id: 'street-names',
        type: 'symbol',
        source: 'streets',
        'source-layer': 'transportation_name',
        minzoom: 16,
        layout: {
          'symbol-placement': 'line',
          'text-field': NAME,
          'text-font': FONT,
          'text-size': 11,
        },
        paint: { 'text-color': LABEL, 'text-halo-color': NIGHT, 'text-halo-width': 1.5 },
      },
      {
        id: 'places',
        type: 'symbol',
        source: 'streets',
        'source-layer': 'place',
        filter: classIn(['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood']),
        layout: {
          'text-field': NAME,
          'text-font': FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 15],
          'text-max-width': 8,
        },
        paint: { 'text-color': '#dfe3f5', 'text-halo-color': NIGHT, 'text-halo-width': 1.5 },
      },
    ],
  };
}
