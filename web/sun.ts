import type { CanvasSource, Map as MapLibre } from 'maplibre-gl';
import type { CitySummary } from '../src/city.ts';
import { type Day, daySun, windowsOn, windowTurns } from '../src/day.ts';
import { sunPosition } from '../src/sun.ts';
import { DAY_ROOFS, DUSK, NIGHT_RGB, ROOFS, roofLayer, YEAR_LIGHT, YEAR_SUN } from './basemap.ts';

const MINUTE = 60_000;
const UPSCALE = 4;
const SOFT_EDGE = 3;
const DARKEST_SHADOW = 0.75;

export type Sunlight = Awaited<ReturnType<typeof sunlight>>;

export async function loadWindows(url: URL) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not load ${url}`);
  const inflated = response.body.pipeThrough(new DecompressionStream('gzip'));
  return new Uint16Array(await new Response(inflated).arrayBuffer());
}

export async function sunlight(map: MapLibre, summary: CitySummary, table: Uint16Array) {
  const { roofs, sun, zone, yieldPercentiles } = summary;
  const { columns, rows, west, north, step } = sun.ground;
  const places = roofs + columns * rows;
  const days = new Map<number, Day>();
  const sunlit = new Uint8Array(roofs);
  let lighting:
    | { day: number; minute: number; turning: ReturnType<typeof windowTurns> }
    | undefined;
  let depthDrawn = 0;

  const canvas = Object.assign(document.createElement('canvas'), {
    width: columns * UPSCALE,
    height: rows * UPSCALE,
  });
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const image = context.createImageData(canvas.width, canvas.height);
  for (let pixel = 0; pixel < image.data.length; pixel += 4) image.data.set(NIGHT_RGB, pixel);
  const nodes = (pixels: number, count: number) =>
    Array.from({ length: pixels }, (_, pixel) => {
      const at = Math.min(count - 1, Math.max(0, (pixel + 0.5) / UPSCALE - 0.5));
      const near = Math.floor(at);
      return { near, far: Math.min(count - 1, near + 1), weight: at - near };
    });
  const across = nodes(canvas.width, columns);
  const down = nodes(canvas.height, rows);
  const sunUp = new Float32Array(canvas.width * canvas.height);
  const sunDown = new Float32Array(sunUp.length);
  let groundDay = -1;

  const [left, top] = [west - step / 2, north + step / 2];
  const [right, bottom] = [left + columns * step, top - rows * step];
  map.addSource('shadows', {
    type: 'canvas',
    canvas,
    animate: false,
    coordinates: [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ],
  });
  map.addLayer(
    { id: 'shadows', type: 'raster', source: 'shadows', paint: { 'raster-fade-duration': 0 } },
    ROOFS.source,
  );
  const source = map.getSource('shadows') as CanvasSource;
  map.addSource(DAY_ROOFS.source, map.getStyle().sources[ROOFS.source]);
  map.addLayer(roofLayer(DAY_ROOFS.source, yieldPercentiles, true), ROOFS.source);
  await loaded(map, DAY_ROOFS.source);
  map.setPaintProperty(ROOFS.source, 'fill-extrusion-opacity', 0);

  function dayOf(index: number) {
    let day = days.get(index);
    if (!day) {
      day = daySun(sun.days[index], sun.lat, sun.lon, zone);
      days.set(index, day);
    }
    return day;
  }

  function lightRoofs(index: number, minute: number) {
    const { sunrise, altitudes } = dayOf(index);
    const windows = windowsOn(table, places, index);
    const now = Math.floor(minute) - sunrise;
    const light = (id: number) => {
      const lit = now >= windows[2 * id] && now < altitudes.length - windows[2 * id + 1] ? 1 : 0;
      if (lit === sunlit[id]) return;
      sunlit[id] = lit;
      map.setFeatureState({ ...DAY_ROOFS, id }, { sunlit: lit === 1 });
    };
    if (lighting?.day === index) {
      const { minute: before, turning } = lighting;
      for (const id of turning(Math.min(before, now) + 1, Math.max(before, now))) light(id);
    } else {
      lighting = {
        day: index,
        minute: now,
        turning: windowTurns(windows, roofs, altitudes.length),
      };
      for (let id = 0; id < roofs; id++) light(id);
    }
    lighting.minute = now;
  }

  function groundWindows(windows: Uint16Array, from: number, to: number) {
    const ground = 2 * roofs;
    let pixel = 0;
    for (const { near: r0, far: r1, weight: fy } of down) {
      for (const { near: c0, far: c1, weight: fx } of across) {
        const a = ground + 2 * (r0 * columns + c0);
        const b = ground + 2 * (r0 * columns + c1);
        const c = ground + 2 * (r1 * columns + c0);
        const d = ground + 2 * (r1 * columns + c1);
        const late =
          (windows[a] * (1 - fx) + windows[b] * fx) * (1 - fy) +
          (windows[c] * (1 - fx) + windows[d] * fx) * fy;
        const early =
          (windows[a + 1] * (1 - fx) + windows[b + 1] * fx) * (1 - fy) +
          (windows[c + 1] * (1 - fx) + windows[d + 1] * fx) * fy;
        sunUp[pixel] = from + late;
        sunDown[pixel] = to - early;
        pixel++;
      }
    }
  }

  function shadeGround(index: number, minute: number, depth: number) {
    if (depth === 0 && depthDrawn === 0) return;
    depthDrawn = depth;
    if (index !== groundDay) {
      const { sunrise, altitudes } = dayOf(index);
      groundWindows(windowsOn(table, places, index), sunrise, sunrise + altitudes.length);
      groundDay = index;
    }
    const pixels = image.data;
    for (let pixel = 0; pixel < sunUp.length; pixel++) {
      const margin = Math.min(minute - sunUp[pixel], sunDown[pixel] - minute);
      const light = Math.min(1, Math.max(0, margin / SOFT_EDGE + 0.5));
      pixels[4 * pixel + 3] = 255 * depth * (1 - light);
    }
    context.putImageData(image, 0, 0);
    source.play();
    source.pause();
  }

  return {
    day: dayOf,

    window(index: number, id: number) {
      const day = dayOf(index);
      const windows = windowsOn(table, places, index);
      return {
        from: day.sunrise + windows[2 * id],
        to: day.sunrise + day.altitudes.length - windows[2 * id + 1],
      };
    },

    show(index: number, minute: number) {
      const day = dayOf(index);
      const { altitude, azimuth } = sunPosition(day.midnight + minute * MINUTE, sun.lat, sun.lon);
      map.setGlobalStateProperty('altitude', altitude);
      map.setGlobalStateProperty('azimuth', azimuth);
      map.setLight({ ...YEAR_LIGHT, position: [1.5, azimuth, 90 - Math.max(0, altitude)] });

      lightRoofs(index, minute);
      const depth = DARKEST_SHADOW * Math.min(1, Math.max(0, altitude / DUSK));
      shadeGround(index, minute, depth);
    },

    hide() {
      map.setGlobalStateProperty('altitude', YEAR_SUN.altitude);
      map.setGlobalStateProperty('azimuth', YEAR_SUN.azimuth);
      map.setLight(YEAR_LIGHT);
      map.setPaintProperty(ROOFS.source, 'fill-extrusion-opacity', 1);
      for (const id of ['shadows', DAY_ROOFS.source]) {
        map.removeLayer(id);
        map.removeSource(id);
      }
    },
  };
}

function loaded(map: MapLibre, source: string) {
  return new Promise<void>((resolve) => {
    const check = () => {
      if (!map.isSourceLoaded(source)) return;
      map.off('sourcedata', check);
      resolve();
    };
    map.on('sourcedata', check);
  });
}
