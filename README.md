# Isobar · Historic Weather

[Open the map](https://cjessett.github.io/historic-weather/) · [Delivery plan](docs/PLAN.md) · [Data and architecture](docs/DATA.md) · [Agent handoff](AGENTS.md) · [Builds](https://github.com/cjessett/historic-weather/actions/workflows/pages.yml)

Explore the weather over the Northeast Pacific and North America from January 2016. The map opens at the latest available ERA5 time. The address stays clean until you change the time, layer, position, zoom or units. Share always copies a link to the exact view. The examples below replay the California storm on January 9, 2023. Times in the picker and URL are UTC. Pacific time appears just below, including the correct daylight saving offset.

- [500 mb anomaly](https://cjessett.github.io/historic-weather/?layer=height&t=2023-01-09T18:00Z) shows departures in meters from the 1990–2019 normal, with actual geopotential height labeled in decameters.
- [6-hour precipitation](https://cjessett.github.io/historic-weather/?layer=rain6&t=2023-01-09T18:00Z) and [24-hour precipitation](https://cjessett.github.io/historic-weather/?layer=rain24&t=2023-01-09T18:00Z) are rolling ERA5 totals, including the water equivalent of snow. [PARDIG](https://cjessett.github.io/historic-weather/?layer=pardig&t=2023-01-09T18:00Z) gives a separate instantaneous precipitation estimate.
- [10 m wind](https://cjessett.github.io/historic-weather/?layer=wind&t=2023-01-09T18:00Z) uses ERA5 across the full region. [California wind](https://cjessett.github.io/historic-weather/?layer=hrrr&t=2023-01-09T18:00Z) uses 3 km HRRR analyses from late August 2016. Arrows point downwind. The point inspector reports where wind comes from.

## Santa Barbara and Ojai

- [Ridge winds at 4,000 ft](https://cjessett.github.io/historic-weather/?layer=ridge&alt=4000&t=2026-12-06T19:00Z) opens December 6 at 11 AM Pacific. Select 3,000, 4,000, 5,000, 6,500, 8,000 or 10,000 ft above sea level. Tap for all six levels. Gray cells have no usable above-terrain estimate.
- [Boundary layer top](https://cjessett.github.io/historic-weather/?layer=mix&t=2026-12-06T19:00Z) shows model terrain plus boundary layer depth above sea level. Use this as a mixing estimate when comparing flights. It does not predict the altitude a paraglider will reach.
- HRRR uses hourly UTC slots. Choose a day and scrub its 24 hours. The same seven date buttons span the playback loop. Switching to ERA5 or PARDIG rounds down to the preceding six-hour slot. HRRR pressure profiles have archive gaps. An initial wind profile uses 78 small tile requests. Changing altitude reuses the same frame.

Tap a location for a reading. Drag or pinch the map. Use the date picker, week controls, timeline, arrow keys and space bar. Playback advances in hourly HRRR or six-hour global steps and loops over the seven-day window. Speed controls dwell time after each frame loads. The Share button copies the date, source, center, zoom and units.

## Faster playback

Open the info button to change **Preload nearby frames**. The default buffers eight time steps before and after the selection on the current layer. Teal marks beneath the slider show which frames are ready. Near archive boundaries the window is shorter.

Choose **All ERA5** to warm height, 10 m wind and both precipitation totals together. This can transfer hundreds of MB. HRRR and PARDIG preload separately when selected. **Low data** disables background neighbors and keeps the next playback frame. It is the initial setting when the browser reports data saver. Your choice stays on this browser. Up to 100 MB of compressed grid data is kept locally when browser storage is available. Clearing site data removes it.

## What it costs

The public project runs on GitHub Pages with standard GitHub Actions runners. The current design needs no paid backend, map account, bucket, API keys or periodic backfill. Expected hosting cost is $0 at personal usage within service limits. Browsers request weather fields directly from Google Cloud and AWS. That can cost mobile data and takes longer on a cold cache. The storm pack is under 1 MB and ships with the site.

ERA5 typically trails by several days. Latest follows the public ERA5 archive even for higher-frequency products. The dates on the controls cover the published range. Individual source gaps are possible. The app pauses on failed requests and offers a retry. The historical fields are estimates. Do not use this site for flight safety or live warnings.

## Development

Use Node 24 and npm. No environment file is necessary.

```sh
npm ci
npm run dev
```

Before merging changes run the following from the repository root.

```sh
npm test
npm run build
npx playwright install --with-deps chromium
npm run smoke
```

The build checks TypeScript and emits a static site with relative asset paths. Browser tests serve that output under the real Pages prefix. See [AGENTS.md](AGENTS.md) for release checks and recovery. See [DATA.md](docs/DATA.md) for attribution, byte layouts and reference values.
