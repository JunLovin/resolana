# Resolana

[![CI](https://github.com/JunLovin/resolana/actions/workflows/ci.yml/badge.svg)](https://github.com/JunLovin/resolana/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

How much solar energy can a roof in Quito produce? Resolana answers from open data: the terrain around it, the sun's path over it and a typical year of weather.

In Quito, _resolana_ is the sun that burns through the clouds.

> **Status:** the solar engine works for any point and is checked against PVGIS. The city-wide pipeline, one estimate per roof, and the map come next.

```
$ pnpm point --lat=-0.1895 --lon=-78.5283

-0.1895, -78.5283 · 3,536 m

Horizon      ▃▃▂▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▂▂▃▄▅▅▅▆▆▅▄▄▄▅▄▄  highest 29.3° at 280°
             N        E        S        W
Irradiation  1,511 kWh/m² a year (beam 831, diffuse 680)
Shading      3.3% lost to the terrain
Yield        1,179 kWh per kWp a year
```

That point is on the slopes of Pichincha, below the TelefériQo. The volcano rises to the west and takes 3.3% of the year's light.

## How it works

1. **Horizon.** From the point, Resolana walks outwards in 72 directions over the [Copernicus GLO-30](https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model) elevation model, up to 40 km, and keeps the steepest angle it sees in each direction. Steps grow with distance, and the curvature of the earth lowers what is far away.
2. **Sun path.** It takes a typical meteorological year from [PVGIS](https://re.jrc.ec.europa.eu/pvg_tools/en/), 8,760 hours of direct and diffuse light, and places the sun in the sky for each hour.
3. **One table per climate, one lookup per place.** The sunlit hours are sorted by altitude inside each of the 72 directions, with a running total of their direct light. The light a place receives is then one binary search per direction, `O(72 · log n)` instead of a pass over the 8,760 hours. That is what will let the pipeline give each of Quito's roughly 190,000 buildings its own horizon.
4. **Diffuse light.** The sky hidden behind the horizon sends no diffuse light. For an isotropic sky, each direction keeps `cos²` of its horizon angle.
5. **Yield.** Panels lie flat, which costs almost nothing on the equator, and the system keeps 78% of the light that reaches them, the share PVGIS gives a flat panel in Quito with its default losses.

## Validation

[docs/validation.md](docs/validation.md) compares Resolana with PVGIS at 11 places across Quito, from Pomasqui to Quitumbe. Given the same horizon, both block the same direct light within 0.03%. The horizons themselves differ by 2.0° on average, mostly where a coarse elevation model puts a place on a steep slope tens of metres too low.

Building that check found a quirk worth knowing: PVGIS reports an `irradiance_time_offset` of 0.5 hours for its ERA5 data, the default in South America, yet those hours only agree with the sun at the timestamp itself. Hours from its SARAH3 satellite data do follow their offset.

## Develop

Node 24 and pnpm.

```sh
pnpm install
pnpm test       # unit tests
pnpm check      # Biome and the TypeScript compiler
pnpm validate   # compares with PVGIS and rewrites docs/validation.md
```

The first run downloads two elevation tiles of about 40 MB each and caches them, with the PVGIS answers, in `.cache/`.

## Limitations

- A typical year is not a forecast: a given year can be a few percent brighter or darker.
- Copernicus GLO-30 is a surface model, so trees and large buildings shape the horizon at a 30 m scale. Individual neighbours are the job of the building pipeline.
- The sky is treated as isotropic, and light reflected by the terrain is ignored.

## Data

- Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.
- PVGIS: © European Union.

## License

[MIT](LICENSE)
