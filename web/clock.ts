import type { CitySummary } from '../src/city.ts';
import type { RoofSun } from './panel.ts';
import type { Sunlight } from './sun.ts';
import { clockTime, element, shortDate } from './ui.ts';

const MINUTES_PER_SECOND = 40;
const TWILIGHT = 40;
const DAY = 86_400_000;
const YEAR_DAYS = 365.25;
const PLAY = 'M8 5v14l11-7z';
const PAUSE = 'M7 5h4v14H7zm6 0h4v14h-4z';

export function clock(summary: CitySummary, load: () => Promise<Sunlight>, changed: () => void) {
  const { days } = summary.sun;
  const start = element<HTMLButtonElement>('start-day');
  const status = element('sun-status');
  const controls = element('day-controls');
  const play = element<HTMLButtonElement>('play');
  const icon = play.querySelector('path') as SVGPathElement;
  const time = element<HTMLOutputElement>('time');
  const slider = element<HTMLInputElement>('minute');
  const dates = element<HTMLFieldSetElement>('dates');
  let sunlight: Sunlight | undefined;
  let day = nearestDay(days, Date.now());
  let minute = 0;
  let frame = 0;
  let last = 0;

  dates.insertAdjacentHTML(
    'beforeend',
    days
      .map(
        (date, index) =>
          `<label><input type="radio" name="date" value="${index}"${index === day ? ' checked' : ''} /><span class="option">${shortDate.format(date)}</span></label>`,
      )
      .join(''),
  );

  start.addEventListener('click', async () => {
    start.disabled = true;
    status.textContent = 'Cargando el sol de cada techo…';
    try {
      sunlight = await load();
    } catch {
      status.textContent = 'No se pudo cargar el sol. Revisa tu conexión e inténtalo otra vez.';
      return;
    } finally {
      start.disabled = false;
    }
    status.textContent = '';
    start.hidden = true;
    controls.hidden = false;
    pick(day);
    minute = Number(slider.min);
    resume();
    play.focus();
  });

  play.addEventListener('click', () => (frame ? pause() : resume()));

  slider.addEventListener('input', () => {
    pause();
    minute = Number(slider.value);
    draw();
  });

  dates.addEventListener('change', (event) => {
    pick(Number((event.target as HTMLInputElement).value));
    draw();
  });

  element('year').addEventListener('click', () => {
    pause();
    sunlight?.hide();
    sunlight = undefined;
    controls.hidden = true;
    start.hidden = false;
    changed();
    start.focus();
  });

  function pick(index: number) {
    if (!sunlight) return;
    day = index;
    const { sunrise, altitudes } = sunlight.day(index);
    slider.min = String(sunrise - TWILIGHT);
    slider.max = String(sunrise + altitudes.length + TWILIGHT);
    minute = Math.min(Number(slider.max), Math.max(Number(slider.min), minute));
    changed();
  }

  function draw() {
    slider.value = String(minute);
    time.value = clockTime(minute);
    slider.setAttribute('aria-valuetext', time.value);
    sunlight?.show(day, minute);
  }

  function tick(now: number) {
    minute = Math.min(Number(slider.max), minute + ((now - last) / 1000) * MINUTES_PER_SECOND);
    last = now;
    draw();
    if (minute < Number(slider.max)) frame = requestAnimationFrame(tick);
    else pause();
  }

  function resume() {
    if (minute >= Number(slider.max)) minute = Number(slider.min);
    last = performance.now();
    frame = requestAnimationFrame(tick);
    icon.setAttribute('d', PAUSE);
    play.setAttribute('aria-label', 'Pausar');
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
    icon.setAttribute('d', PLAY);
    play.setAttribute('aria-label', 'Reproducir');
  }

  return (id: number): RoofSun | undefined =>
    sunlight && !controls.hidden ? { day: days[day], ...sunlight.window(day, id) } : undefined;
}

function nearestDay(days: number[], now: number) {
  const dayOfYear = (time: number) =>
    (time - Date.UTC(new Date(time).getUTCFullYear(), 0, 1)) / DAY;
  const distance = (time: number) => {
    const apart = Math.abs(dayOfYear(time) - dayOfYear(now));
    return Math.min(apart, YEAR_DAYS - apart);
  };
  return days.reduce(
    (best, date, index) => (distance(date) < distance(days[best]) ? index : best),
    0,
  );
}
