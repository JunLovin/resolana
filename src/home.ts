import { PANEL_PEAK_POWER, panelsOn } from './solar.ts';

const MONTHS = 12;
const DAYS = 365;
const HOURS_PER_MONTH = (DAYS * 24) / MONTHS;
const BLACKOUT_DAYS = 30;

export type PoweredHour = { sun: number; battery: number };

export function sizeSystem(roofArea: number, specificYield: number, monthlyUse: number) {
  const yearlyUse = monthlyUse * MONTHS;
  const needed = Math.ceil(yearlyUse / (PANEL_PEAK_POWER * specificYield));
  const panels = Math.min(needed, panelsOn(roofArea));
  const yearly = panels * PANEL_PEAK_POWER * specificYield;
  return { needed, panels, yearly, coverage: Math.min(1, yearly / yearlyUse) };
}

export function blackoutDay(
  yearly: number,
  daylight: readonly number[],
  monthlyUse: number,
  battery: number,
): PoweredHour[] {
  const load = monthlyUse / HOURS_PER_MONTH;
  const daily = yearly / DAYS;
  let stored = battery;
  let day: PoweredHour[] = [];
  for (let n = 0; n < BLACKOUT_DAYS; n++) {
    day = daylight.map((share) => {
      const made = share * daily;
      const sun = Math.min(made, load);
      const drawn = Math.min(stored, load - sun);
      stored = Math.min(battery, stored - drawn + made - sun);
      return { sun: sun / load, battery: drawn / load };
    });
  }
  return day;
}
