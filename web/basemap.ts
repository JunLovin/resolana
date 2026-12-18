import type {
  DataDrivenPropertyValueSpecification,
  ExpressionSpecification,
  FillExtrusionLayerSpecification,
  LightSpecification,
  RasterDEMSourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';

export const NIGHT = '#0c1330';
export const NIGHT_RGB = [7, 11, 31];
export const UNLIT = '#1f2a5a';
export const DUSK = 10;
export const YEAR_SUN = { altitude: 45, azimuth: 315 };
export const YEAR_LIGHT: LightSpecification = {
  anchor: 'map',
  position: [1.5, 240, 40],
  intensity: 0.35,
};
export const SUNLIGHT = ['#3b2516', '#7a3a14', '#c45f1b', '#ee9a2e', '#ffd257'];
export const SCALE_PERCENTILES = [1, 5, 25, 50, 99];
export const ROOFS = { source: 'roofs', sourceLayer: 'roofs' };
export const DAY_ROOFS = { ...ROOFS, source: 'day-roofs' };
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

const bySun = (stops: [number, string][]): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['global-state', 'altitude'],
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
    state: {
      altitude: { default: YEAR_SUN.altitude },
      azimuth: { default: YEAR_SUN.azimuth },
    },
    transition: { duration: 0, delay: 0 },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      streets: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      terrain: TERRAIN,
      relief: TERRAIN,
      roofs: { type: 'vector', url: roofs },
    },
    projection: { type: 'globe' },
    terrain: { source: 'terrain', exaggeration: 1 },
    sky: {
      'sky-color': bySun([
        [-6, '#02040f'],
        [DUSK, '#060b20'],
      ]),
      'horizon-color': bySun([
        [-8, '#10163a'],
        [-1, '#5a3550'],
        [2, '#e2793f'],
        [DUSK, '#6a4a5e'],
        [25, '#27325f'],
      ]),
      'fog-color': bySun([
        [-6, '#05091c'],
        [DUSK, NIGHT],
      ]),
      'sky-horizon-blend': 0.7,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.7,
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.35, 4, 0.2, 7, 0],
    },
    light: YEAR_LIGHT,
    layers: [
      {
        id: 'night',
        type: 'background',
        paint: {
          'background-color': bySun([
            [-6, '#05091c'],
            [DUSK, NIGHT],
          ]),
        },
      },
      {
        id: 'relief',
        type: 'hillshade',
        source: 'relief',
        paint: {
          'hillshade-method': 'basic',
          'hillshade-illumination-anchor': 'map',
          'hillshade-illumination-direction': ['global-state', 'azimuth'],
          'hillshade-illumination-altitude': ['max', 0, ['global-state', 'altitude']],
          'hillshade-exaggeration': 0.45,
          'hillshade-shadow-color': '#03071a',
          'hillshade-highlight-color': '#2e3d7d',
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
        paint: { 'fill-color': '#0b2156' },
      },
      {
        id: 'states',
        type: 'line',
        source: 'streets',
        'source-layer': 'boundary',
        minzoom: 4,
        filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
        paint: {
          'line-color': '#2b3878',
          'line-width': width([
            [4, 0.5],
            [10, 1.2],
          ]),
          'line-dasharray': [3, 2],
        },
      },
      {
        id: 'countries',
        type: 'line',
        source: 'streets',
        'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        paint: {
          'line-color': '#5a6ab4',
          'line-width': width([
            [0, 0.8],
            [8, 1.8],
          ]),
        },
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
      roofLayer(ROOFS.source, yieldPercentiles),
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
        minzoom: 5,
        filter: classIn(['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood']),
        layout: {
          'text-field': NAME,
          'text-font': FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 15],
          'text-max-width': 8,
        },
        paint: { 'text-color': '#dfe3f5', 'text-halo-color': NIGHT, 'text-halo-width': 1.5 },
      },
      {
        id: 'nations',
        type: 'symbol',
        source: 'streets',
        'source-layer': 'place',
        maxzoom: 8,
        filter: classIn(['continent', 'country']),
        layout: {
          'text-field': NAME,
          'text-font': FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 1, 11, 6, 15],
          'text-max-width': 7,
        },
        paint: { 'text-color': LABEL, 'text-halo-color': NIGHT, 'text-halo-width': 1.5 },
      },
    ],
  };
}

export function roofLayer(
  source: string,
  yieldPercentiles: number[],
  byDay = false,
): FillExtrusionLayerSpecification {
  const byYield: ExpressionSpecification = [
    'interpolate',
    ['linear'],
    ['get', 'specificYield'],
    ...SCALE_PERCENTILES.flatMap((percent, index) => [yieldPercentiles[percent], SUNLIGHT[index]]),
  ];
  return {
    id: source,
    type: 'fill-extrusion',
    source,
    'source-layer': ROOFS.sourceLayer,
    paint: {
      'fill-extrusion-color': [
        'case',
        ['boolean', ['feature-state', 'selected'], false],
        SELECTED,
        byDay ? ['case', ['boolean', ['feature-state', 'sunlit'], false], byYield, UNLIT] : byYield,
      ],
      'fill-extrusion-height': ['get', 'height'],
    },
  };
}
