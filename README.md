# Resolana

[![CI](https://github.com/JunLovin/resolana/actions/workflows/ci.yml/badge.svg)](https://github.com/JunLovin/resolana/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

How much solar energy can a roof in Quito produce? Resolana answers from open data: the terrain around it, the buildings next to it, the sun's path over it and a typical year of weather.

In Quito, _resolana_ is the sun that burns through the clouds.

> **Status:** every one of Quito's 781,393 buildings has its own estimate, checked against PVGIS. The map comes next.

## Every roof in a city

```
$ pnpm city --bbox=-78.60,-0.40,-78.38,-0.05 --out=quito.pmtiles

781,393 buildings from Overture 2026-12-16.0 · roofs assessed in 48 s · 67 s in all

Heights      4,555 measured · 45,479 from floors · 731,359 assumed at 2 floors
Yield        median 1,268 kWh per kWp a year · middle 80% 1,218 to 1,285
Shade        median 0.6% · 22,927 roofs lose more than 10%
Potential    10,443 MWp on 60% of the roof area · 13,149 GWh a year
Tiles        quito.pmtiles · 52.1 MB
```

OpenStreetMap alone has 193,341 of those buildings, a quarter of them. The rest come from Google's and Microsoft's footprints, merged by [Overture Maps](https://overturemaps.org), so most people in Quito can find their own roof.

The output is a single [PMTiles](https://docs.protomaps.com/pmtiles/) file: every footprint with its height, roof area, yield in kWh per kWp and the share of light its surroundings take. It is served as a static file, with no tile server.

## One point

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

### The solar engine

1. **Horizon.** From the point, Resolana walks outwards in 72 directions over the [Copernicus GLO-30](https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model) elevation model, up to 40 km, and keeps the steepest angle it sees in each direction. Steps grow with distance, and the curvature of the earth lowers what is far away.
2. **Sun path.** It takes a typical meteorological year from [PVGIS](https://re.jrc.ec.europa.eu/pvg_tools/en/), 8,760 hours of direct and diffuse light, and places the sun in the sky for each hour.
3. **One table per climate, one lookup per roof.** The sunlit hours are sorted by altitude inside each of the 72 directions, with a running total of their direct light. The light a place receives is then one binary search per direction, `O(72 · log n)` instead of a pass over the 8,760 hours.
4. **Diffuse light.** The sky hidden behind the horizon sends no diffuse light. For an isotropic sky, each direction keeps `cos²` of its horizon angle.
5. **Yield.** Panels lie flat, which costs almost nothing on the equator, and the system keeps 78% of the light that reaches them, the share PVGIS gives a flat panel in Quito with its default losses.

### A whole city

1. **Buildings.** DuckDB reads Overture's GeoParquet on S3 and keeps only the footprints inside the box, about four minutes the first time and then a local Parquet file. A building's height is its measured height, or 3 m per floor, or two floors when neither is known.
2. **Climate.** PVGIS's typical years change across Quito, from 1,563 to 1,678 kWh/m² of global light a year, cloudier towards Pichincha. Resolana samples them every 0.05°, about 5.5 km, and each roof takes the nearest sample.
3. **Terrain.** Horizons are traced on a 0.001° grid, about 110 m, and shared by the roofs in each cell: the terrain does not change faster than that in a 30 m elevation model.
4. **Neighbours.** Buildings go into a grid of 200 m cells. For each roof, every taller building within 200 m has its walls intersected with the 72 directions, and the steepest angle in each direction wins. A neighbour that could not rise above the lowest point of the terrain horizon is skipped, which saves time without changing any result.
5. **Tiles.** The roofs stream out as GeoJSON lines into [tippecanoe](https://github.com/felt/tippecanoe), which writes the PMTiles.

The 781,393 roofs take 48 seconds on one thread of a laptop.

### Assumptions behind the potential

- Panels cover 60% of a flat roof. Water tanks, stairwells, edges and the gaps between rows take the rest.
- A panel gives 0.2 kWp per square metre: a 400 W panel measures about 2 m².

## Validation

[docs/validation.md](docs/validation.md) compares Resolana with PVGIS at 11 places across Quito, from Pomasqui to Quitumbe. Given the same horizon, both block the same direct light within 0.03%. The horizons themselves differ by 2.0° on average, mostly where a coarse elevation model puts a place on a steep slope tens of metres too low.

Building that check found a quirk worth knowing: PVGIS reports an `irradiance_time_offset` of 0.5 hours for its ERA5 data, the default in South America, yet those hours only agree with the sun at the timestamp itself. Hours from its SARAH3 satellite data do follow their offset.

## Develop

Node 24, pnpm and, to write tiles, [tippecanoe](https://github.com/felt/tippecanoe) (`brew install tippecanoe`).

```sh
pnpm install
pnpm test       # unit tests
pnpm check      # Biome and the TypeScript compiler
pnpm validate   # compares with PVGIS and rewrites docs/validation.md
pnpm city --bbox=-78.60,-0.40,-78.38,-0.05 --out=quito.pmtiles
```

Elevation tiles, PVGIS answers and buildings are cached in `.cache/`.

## Limitations

- Each roof is judged from its centre. A large roof that is partly in shade gets the light of its centre.
- 94% of the heights are assumed. Most towers in the north of Quito carry their floors in OpenStreetMap, most houses do not, so shade between houses is only as good as that guess.
- Ground levels come from a 30 m surface model, whose noise can make one house look a few metres higher than the next.
- Footprints drawn by machine learning can include structures that are not buildings.
- A typical year is not a forecast: a given year can be a few percent brighter or darker.
- The sky is treated as isotropic, and light reflected by the terrain is ignored.

## Data

- Buildings: Overture Maps Foundation, from OpenStreetMap contributors, Microsoft and Google, under the [ODbL](https://opendatacommons.org/licenses/odbl/). The tiles Resolana writes are derived from them and fall under the ODbL too.
- Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.
- PVGIS: © European Union.

## License

The code is [MIT](LICENSE).
