import type { CitySummary } from '../src/city.ts';
import { blackoutDay, sizeSystem } from '../src/home.ts';
import type { Building } from '../src/overture.ts';
import { PANEL_PEAK_POWER, panelsOn } from '../src/solar.ts';
import { SCALE_PERCENTILES, SUNLIGHT } from './basemap.ts';
import { clockTime, element, longDate, tenths, whole } from './ui.ts';

export type RoofProperties = {
  area: number;
  height: number;
  source: Building['source'];
  specificYield: number;
  shade: number;
};

export type RoofSun = { day: number; from: number; to: number };

const SOURCES: Record<Building['source'], string> = {
  height: 'altura medida',
  floors: 'altura según sus pisos',
  assumed: 'altura supuesta',
};

const MEGAWATT_HOURS_FROM = 10_000;

export function panel({ roofs, yieldPercentiles, daylight }: CitySummary) {
  const intro = element('intro');
  const sheet = element('roof');
  const home = element<HTMLFormElement>('home');
  const day = element('day');
  const hours = daylight.map(() => day.appendChild(document.createElement('i')));
  let roof: RoofProperties | undefined;
  let sun: RoofSun | undefined;

  element('roof-count').textContent = whole.format(roofs);
  element('scale').style.setProperty(
    '--sunlight',
    `linear-gradient(to right, ${SUNLIGHT.join(', ')})`,
  );
  element('scale-values').replaceChildren(
    ...SCALE_PERCENTILES.map((percent) =>
      Object.assign(document.createElement('span'), {
        textContent: whole.format(yieldPercentiles[percent] * PANEL_PEAK_POWER),
      }),
    ),
  );

  home.addEventListener('submit', (event) => event.preventDefault());
  home.addEventListener('input', render);

  function render() {
    intro.hidden = Boolean(roof);
    sheet.hidden = !roof;
    if (!roof) return;

    const fits = panelsOn(roof.area);
    element('facts').textContent =
      `${whole.format(roof.area)} m² de techo, a ${whole.format(roof.height)} m del suelo (${SOURCES[roof.source]}).`;
    element('fits').textContent = whole.format(fits);
    const energy = fits * PANEL_PEAK_POWER * roof.specificYield;
    const inMegawattHours = energy >= MEGAWATT_HOURS_FROM;
    element('energy').textContent = whole.format(inMegawattHours ? energy / 1000 : energy);
    element('energy-unit').textContent = inMegawattHours ? 'MWh al año' : 'kWh al año';
    element('per-panel').textContent =
      `Aquí cada panel de 400 W daría ${whole.format(roof.specificYield * PANEL_PEAK_POWER)} kWh al año.`;
    element('shade').textContent =
      roof.shade < 1
        ? 'Casi nada le hace sombra, ni los vecinos ni las montañas.'
        : `Los vecinos y las montañas le quitan el ${tenths.format(roof.shade)} % del sol del año.`;
    const sunlit = element('sunlit');
    sunlit.hidden = !sun;
    if (sun)
      sunlit.textContent =
        sun.from < sun.to
          ? `El ${longDate.format(sun.day)} le da el sol de ${clockTime(sun.from)} a ${clockTime(sun.to)}.`
          : `El ${longDate.format(sun.day)} no le da el sol directo.`;

    home.hidden = fits === 0;
    if (fits === 0) return;

    const form = new FormData(home);
    const use = Number(form.get('use'));
    if (!(use > 0)) return;
    const system = sizeSystem(roof.area, roof.specificYield, use);
    element('coverage').textContent =
      system.coverage === 1
        ? `Con ${whole.format(system.panels)} de esos paneles cubres todo tu consumo.`
        : `Los ${whole.format(system.panels)} paneles que caben cubren el ${whole.format(system.coverage * 100)} % de tu consumo.`;

    const powered = blackoutDay(system.yearly, daylight, use, Number(form.get('battery')));
    powered.forEach(({ sun, battery }, hour) => {
      hours[hour].style.setProperty('--sun', `${sun * 100}%`);
      hours[hour].style.setProperty('--battery', `${(sun + battery) * 100}%`);
    });
    const total = powered.reduce((sum, hour) => sum + hour.sun + hour.battery, 0);
    const sentence =
      total > powered.length - 0.01
        ? 'Tendrías luz las 24 horas.'
        : `Tendrías luz ${Math.min(23, Math.round(total))} de las 24 horas.`;
    element('blackout').textContent = sentence;
    day.setAttribute('aria-label', sentence);
  }

  return (nextRoof?: RoofProperties, nextSun?: RoofSun) => {
    roof = nextRoof;
    sun = nextSun;
    render();
  };
}
