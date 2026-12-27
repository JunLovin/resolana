# Resolana

[![CI](https://github.com/JunLovin/resolana/actions/workflows/ci.yml/badge.svg)](https://github.com/JunLovin/resolana/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

How much solar energy can a roof in Quito produce, and how long would it keep the lights on in a blackout? Resolana answers from open data: the terrain around the roof, the buildings next to it, the sun's path over it and a typical year of weather. One command does the same for any other city.

In Quito, _resolana_ is the sun that burns through the clouds.

**[Open the map](https://resolana.pages.dev)**, or [eastern Santiago de Chile](https://resolana.pages.dev/?ciudad=santiago).

![A day of sun over Quito's 781,393 roofs on 21 December, from dawn to dusk, with Pichincha's shadow crossing the city in the afternoon](docs/day.gif)

## The map

Tap a roof and Resolana tells you:

- how many 400 W panels fit on it and what they would make in a year;
- how many of them would cover your home, from the monthly kWh on your electricity bill;
- how many hours a day you would still have power in a long blackout, with no battery, 5 kWh or 10 kWh.

Roofs are coloured by what a panel on them would make in a year. The scale follows the city's own percentiles, because eight roofs in ten fall within 6% of each other: a linear scale would paint them all alike and hide the shade.

![Quito's roofs lit by the sun each one gets in a year, with Pichincha behind them](docs/map.jpg)

Press _Ver un día de sol_ and the sun crosses the city from dawn to dusk on one of four days: the two solstices, which bound its path, and the two equinoxes between them. A roof goes dark while a neighbour or a mountain hides the sun from it, the ground darkens under the mountains' shadows, and a roof you tap tells you when the sun reaches it that day.

Pichincha decides how Quito's afternoons end. On 20 March the median roof sees the sun 16 minutes after sunrise and loses it 33 minutes before sunset: about 50 minutes at the foot of the volcano, under 20 on the eastern edge of the city.

Mornings in Quito are sunnier than afternoons. In a typical year the hour around 11:00 brings 14.7% of the day's light and the hour around 15:00 only 6.8%, so the blackout model spreads the day's energy with that profile, taken from the same PVGIS years as the roofs, rather than with a symmetric sun.

## Every roof in a city

```
$ pnpm city Quito --bbox=-78.60,-0.40,-78.38,-0.05 --zone=America/Guayaquil --view=13.3/-0.193/-78.483/-72/66

781,393 buildings from Overture 2026-12-16.0 · roofs assessed in 51 s · 78 s in all

Heights      4,555 measured · 45,479 from floors · 731,359 assumed at 2 floors
Yield        median 1,268 kWh per kWp a year · middle 80% 1,218 to 1,285
Shade        median 0.6% · 22,927 roofs lose more than 10%
Sun          on 20 March the median roof sees the sun 16 min after sunrise and loses it 33 min before sunset
Potential    10,443 MWp on 60% of the roof area · 13,149 GWh a year
Tiles        data/quito.pmtiles · 79 MB
```

OpenStreetMap alone has 193,341 of those buildings, a quarter of them. The rest come from Google's and Microsoft's footprints, merged by [Overture Maps](https://overturemaps.org), so most people in Quito can find their own roof.

The output is static files, with no tile server:

- a [PMTiles](https://docs.protomaps.com/pmtiles/) file, with every footprint and its height, roof area, yield in kWh per kWp and the share of light its surroundings take;
- a small JSON summary: the yield percentiles behind the map's colours, how a typical day's light spreads over the hours, and the grid and days of the sun table;
- the sun table, gzip-compressed: for each roof, each point of a ground grid and each of the four days, how many minutes after sunrise the sun reaches it and how many before sunset it leaves;
- `cities.json`, the index of every city mapped so far, which the map's city picker reads.

## Your city

Resolana runs wherever Overture, Copernicus and PVGIS reach, which is almost everywhere people live:

```
$ pnpm city Santiago --bbox=-70.64,-33.48,-70.50,-33.38 --zone=America/Santiago

200,523 buildings from Overture 2026-12-16.0 · roofs assessed in 15 s · 309 s in all

Heights      196 measured · 13,180 from floors · 187,147 assumed at 2 floors
Yield        median 1,629 kWh per kWp a year · middle 80% 1,589 to 1,637
Shade        median 1.3% · 7,041 roofs lose more than 10%
Sun          on 20 March the median roof sees the sun 42 min after sunrise and loses it 5 min before sunset
Potential    3,705 MWp on 60% of the roof area · 5,970 GWh a year
Tiles        data/santiago.pmtiles · 22.8 MB

$ pnpm dev    # then pick Santiago beside the title, or open /?ciudad=santiago
```

- `--bbox` is the box to map, west, south, east and north, as [bboxfinder](http://bboxfinder.com) copies it, up to one square degree.
- `--zone` is the city's time zone, so the day of sun runs on its clocks, summer time included.
- `--view` frames the map when it opens: frame the city as you like and copy the end of the address, after the `#`. Without it, the map fits the whole box.

The first run downloads the city's buildings, elevation and climate, most of the five minutes Santiago took; later runs read them from `.cache/`.

![Eastern Santiago at 7:20 on 21 December: the Andes still shade La Reina and Peñalolén while the sun has reached Providencia](docs/santiago.jpg)

Santiago's mornings belong to the Andes: on 20 March its median roof waits 42 minutes after sunrise for the sun, where Quito's waits 16.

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
5. **Sun windows.** For each of the four days, the sun is placed in the sky minute by minute, and each roof keeps the first and the last minute the sun clears its horizon. A grid of the ground every 0.002°, about 220 m, reaching 5 km past the city, gets the same from the terrain alone. The sun reaches a roof once and leaves it once: in a sample of 78,000 roofs, at most one in a thousand loses it and gets it back on the same day, because on the equator the sun climbs almost straight up. Two numbers per roof and day are enough.
6. **Tiles.** The roofs stream out as GeoJSON lines into [tippecanoe](https://github.com/felt/tippecanoe), which writes the PMTiles. Every building stays at every zoom, so the whole valley lights up when you zoom out: that takes tiles of up to 2.2 MB at zoom 12, against tippecanoe's default ceiling of 500 kB, which would drop nine buildings in ten.

The 781,393 roofs take about 50 seconds on one thread of a laptop.

### The map

1. **Static.** Vite builds a static site. [MapLibre GL](https://maplibre.org) reads the roofs straight from the PMTiles file with HTTP range requests.
2. **Terrain and streets.** The relief comes from [Mapterhorn](https://mapterhorn.com), which uses the engine's own Copernicus GLO-30 wherever no finer model is open, as in Ecuador, and the streets from [OpenFreeMap](https://openfreemap.org). Neither needs a key.
3. **Your home.** A year of your use, divided by what one panel makes on that roof, gives the panels you need, up to the ones that fit.
4. **A blackout.** Hour by hour, the sun covers the home first, what it spares charges the battery, and the battery covers what the sun cannot. The model starts with a full battery, runs 30 days without the grid and shows the last one, once the battery has settled into its daily cycle.
5. **A day of sun.** The sun table loads only when a day is played, and with it a second copy of the roofs that starts dark. The roofs are listed by the minute the sun reaches them and the minute it leaves, so each frame changes MapLibre's feature state only for the roofs whose window has just opened or closed. MapLibre keeps a feature's state for as long as its source lives and applies it again to every tile that loads, so the day's copy is dropped when the day ends and the map moves as lightly as before. The ground's shadows are painted on a canvas draped over the terrain, interpolated between the grid's points once per day, and the sky, the relief and the light on the walls follow the sun's position from the same formulas the engine uses.
6. **The globe.** Zoomed out, the map draws the Earth as a globe, with its countries and continents, and turns flat by zoom 12, before any roof appears.
7. **Picking.** MapLibre's hit test for 3D buildings leaves out the terrain's height, 2,800 m in Quito, so a tap on a tower could miss it or select the house behind. Resolana casts the camera's ray itself and takes the first building it meets, reading only the buildings near the ray from the tiles already drawn there, which the browser has cached, rather than every building on screen.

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
pnpm city Quito --bbox=-78.60,-0.40,-78.38,-0.05 --zone=America/Guayaquil --view=13.3/-0.193/-78.483/-72/66
pnpm dev        # the map, served with the files in data/
pnpm record --browser="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
```

`pnpm record` films a day of sun over a city, a frame a minute, into `data/quito.mp4`. It needs ffmpeg and any Chromium browser, and takes `--city`, `--day` (0 to 3, from March to December), `--size`, `--step`, `--fps` and `--out`. The GIF at the top of this page is that video with the panel cropped out and one frame in ten:

```sh
ffmpeg -i data/quito.mp4 -r 8 -vf "select=not(mod(n\,10)),setpts=N/8/TB,crop=1536:1080:384:0,scale=600:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" docs/day.gif
```

Elevation tiles, PVGIS answers and buildings are cached in `.cache/`, and a download that fails is tried again up to four times.

## Deploy

The map is a static site and each city's data are three files. The tiles weigh more than the 25 MiB a file that Cloudflare Pages accepts, so they go to R2, which charges nothing for egress:

1. Upload `cities.json` and each city's `.pmtiles`, `.json` and `.sun.bin` from `data/` to a public R2 bucket, with a CORS rule that allows `GET` and `HEAD` from the site, accepts the `range` and `if-match` headers and exposes `etag`. The sun table is already gzip-compressed and the browser inflates it itself, so it must not be served with `Content-Encoding: gzip`.
2. Build with the bucket's address and publish `dist/` on Pages:

```sh
VITE_DATA_URL=https://data.example.com/ pnpm build
npx wrangler pages deploy dist --project-name resolana --branch main
```

The site opens Quito, and lists every city in `cities.json` beside its title; `?ciudad=santiago` opens one directly.

## Limitations

- Each roof is judged from its centre. A large roof that is partly in shade gets the light of its centre.
- 94% of the heights are assumed. Most towers in the north of Quito carry their floors in OpenStreetMap, most houses do not, so shade between houses is only as good as that guess.
- Ground levels come from a 30 m surface model, whose noise can make one house look a few metres higher than the next.
- Footprints drawn by machine learning can include structures that are not buildings.
- A typical year is not a forecast: a given year can be a few percent brighter or darker.
- The sky is treated as isotropic, and light reflected by the terrain is ignored.
- On the map, buildings darken the roofs they shade but cast no shadow on the street: the ground only takes the shadows of the terrain, on a grid of about 220 m.
- Panels lie flat everywhere. On the equator that costs almost nothing, but at Santiago's latitude a tilted panel would catch more of the year's light.
- The share of light the system keeps, 78%, is the one PVGIS gives in Quito. Hotter places lose more to heat, colder ones less.
- The day of sun gives each roof one stretch of sun. That holds for all but one roof in a thousand in Quito, but at 33° south, in Santiago, 3% to 7% of roofs lose the sun for a few minutes around midday, which the map shows as sun.
- A blackout is modelled with an average day. A run of cloudy days drains a battery faster, and evenings draw more power than the average hour.

## Data

- Buildings: Overture Maps Foundation, from OpenStreetMap contributors, Microsoft and Google, under the [ODbL](https://opendatacommons.org/licenses/odbl/). The tiles Resolana writes are derived from them and fall under the ODbL too.
- Copernicus DEM GLO-30: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.
- PVGIS: © European Union.
- On the map, terrain from [Mapterhorn](https://mapterhorn.com/attribution) and streets from [OpenFreeMap](https://openfreemap.org), with the OpenMapTiles schema and data © OpenStreetMap contributors.

## How it was built

I built Resolana with [Claude Code](https://claude.com/claude-code). The comparison with PVGIS in [Validation](#validation) is how I check its numbers.

## License

The code is [MIT](LICENSE).
