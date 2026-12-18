export const whole = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 });
export const tenths = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });

const dates = (month: 'short' | 'long') =>
  new Intl.DateTimeFormat('es-EC', { day: 'numeric', month, timeZone: 'UTC' });
export const shortDate = dates('short');
export const longDate = dates('long');

export const clockTime = (minute: number) =>
  `${Math.floor(minute / 60)}:${String(Math.floor(minute % 60)).padStart(2, '0')}`;

export const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
