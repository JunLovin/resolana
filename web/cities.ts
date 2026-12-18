import { element } from './ui.ts';

export async function cityPicker(data: URL, current: string) {
  const response = await fetch(new URL('cities.json', data)).catch(() => undefined);
  if (!response?.ok) return;
  const cities: Record<string, string> = await response.json();
  const select = element<HTMLSelectElement>('city');
  select.append(
    ...Object.entries(cities).map(([id, name]) => new Option(name, id, false, id === current)),
  );
  select.addEventListener('change', () => location.assign(`?ciudad=${select.value}`));
  element('city-picker').hidden = select.options.length < 2;
}
