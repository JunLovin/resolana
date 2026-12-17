# Resolana

[![CI](https://github.com/JunLovin/resolana/actions/workflows/ci.yml/badge.svg)](https://github.com/JunLovin/resolana/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

How much solar energy can a roof in Quito produce, and how long would it keep the lights on in a blackout? Resolana answers from open data: the terrain around the roof, the buildings next to it, the sun's path over it and a typical year of weather.

In Quito, _resolana_ is the sun that burns through the clouds.

![Quito's roofs lit by the sun each one gets in a year, with Pichincha behind them](docs/map.jpg)

> **Status:** a 3D map of Quito's 781,393 roofs, each with the panels it fits, the energy they would make and the hours of a blackout they would cover. The live sun and its shadows come next.

## The map

Tap a roof and Resolana tells you:

- how many 400 W panels fit on it and what they would make in a year;
- how many of them would cover your home, from the monthly kWh on your electricity bill;
- how many hours a day you would still have power in a long blackout, with no battery, 5 kWh or 10 kWh.

Roofs are coloured by what a panel on them would make in a year. The scale follows the city's own percentiles, because eight roofs in ten fall within 6% of each other: a linear scale would paint them all alike and hide the shade.

Mornings in Quito are sunnier than afternoons. In a typical year the hour around 11:00 brings 14.7% of the day's light and the hour around 15:00 only 6.8%, so the blackout model spreads the day's energy with that profile, taken from the same PVGIS years as the roofs, rather than with a symmetric sun.

## Every roof in a city

```
$ pnpm city --bbox=-78.60,-0.40,-78.38,-0.05 --out=data/quito

781,393 buildings from Overture 2026-12-16.0 · roofs assessed in 48 s · 66 s in all

Heights      4,555 measured · 45,479 from floors · 731,359 assumed at 2 floors
Yield        median 1,268 kWh per kWp a year · middle 80% 1,218 to 1,285
Shade        median 0.6% · 22,927 roofs lose more than 10%
Potential    10,443 MWp on 60% of the roof area · 13,149 GWh a year
Tiles        data/quito.pmtiles · 79 MB
```

OpenStreetMap alone has 193,341 of those buildings, a quarter of them. The rest come from Google's and Microsoft's footprints, merged by [Overture Maps](https://overturemaps.org), so most people in Quito can find their own roof.

The output is a [PMTiles](https://docs.protomaps.com/pmtiles/) file, with every footprint and its height, roof area, yield in kWh per kWp and the share of light its surroundings take, and a small JSON summary: the yield percentiles behind the map's colours and how a typical day's light spreads over the hours. Both are static files, with no tile server.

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
5. **Tiles.** The roofs stream out as GeoJSON lines into [tippecanoe](https://github.com/felt/tippecanoe), which writes the PMTiles. Every building stays at every zoom, so the whole valley lights up when you zoom out: that takes tiles of up to 2.2 MB at zoom 12, against tippecanoe's default ceiling of 500 kB, which would drop nine buildings in ten.

The 781,393 roofs take 48 seconds on one thread of a laptop.

### The map

1. **Static.** Vite builds a static site. [MapLibre GL](https://maplibre.org) reads the roofs straight from the PMTiles file with HTTP range requests.
2. **Terrain and streets.** The relief comes from [Mapterhorn](https://mapterhorn.com), which uses the engine's own Copernicus GLO-30 wherever no finer model is open, as in Ecuador, and the streets from [OpenFreeMap](https://openfreemap.org). Neither needs a key.
3. **Your home.** A year of your use, divided by what one panel makes on that roof, gives the panels you need, up to the ones that fit.
4. **A blackout.** Hour by hour, the sun covers the home first, what it spares charges the battery, and the battery covers what the sun cannot. The model starts with a full battery, runs 30 days without the grid and shows the last one, once the battery has settled into its daily cycle.

### Assumptions behind the potential

- Panels cover 60% of a flat roof. Water tanks, stairwells, edges and the gaps between rows take the rest.
- A panel gives 0.2 kWp per square metre: a 400 W panel measures about 2 m².
- In a blackout, the home has a hybrid inverter, which keeps working without the grid: a plain grid-tied inverter shuts down with it. The whole capacity of the battery is usable, and the home draws the same power at every hour.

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
pnpm city --bbox=-78.60,-0.40,-78.38,-0.05 --out=data/quito
pnpm dev        # the map, served with the files in data/
```

Elevation tiles, PVGIS answers and buildings are cached in `.cache/`.

## Deploy

The map is a static site and its data are two files. The tiles weigh more than the 25 MiB a file that Cloudflare Pages accepts, so they go to R2, which charges nothing for egress:

1. Upload `data/quito.pmtiles` and `data/quito.json` to a public R2 bucket, with a CORS rule that allows `GET` and `HEAD` from the site, accepts the `range` and `if-match` headers and exposes `etag`.
2. Build with the bucket's address and publish `dist/` on Pages:

```sh
VITE_DATA_URL=https://data.example.com/ pnpm build
```

## Limitations

- Each roof is judged from its centre. A large roof that is partly in shade gets the light of its centre.
- 94% of the heights are assumed. Most towers in the north of Quito carry their floors in OpenStreetMap, most houses do not, so shade between houses is only as good as that guess.
- Ground levels come from a 30 m surface model, whose noise can make one house look a few metres higher than the next.
- Footprints drawn by machine learning can include structures that are not buildings.
- A typical year is not a forecast: a given year can be a few percent brighter or darker.
- The sky is treated as isotropic, and light reflected by the terrain is ignored.
- A blackout is modelled with an average day. A run of cloudy days drains a battery faster, and evenings draw more power than the average hour.

## Data

- Buildings: Overture Maps Foundation, from OpenStreetMap contributors, Microsoft and Google, under the [ODbL](https://opendatacommons.org/licenses/odbl/). The tiles Resolana writes are derived from them and fall under the ODbL too.
- Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.
- PVGIS: © European Union.
- On the map, terrain from [Mapterhorn](https://mapterhorn.com/attribution) and streets from [OpenFreeMap](https://openfreemap.org), with the OpenMapTiles schema and data © OpenStreetMap contributors.

## License

The code is [MIT](LICENSE).
