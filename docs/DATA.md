# Architecture and data contract

The viewer is a static Vite build. The browser fetches public data directly, using the provider as the historical archive. The browser stores the preload preference and compressed weather grids by layer and UTC timestamp. It does not save map coordinates to that cache. Share links contain viewport coordinates, so treat them as public. Opening a link makes requests to GitHub Pages and the upstream services. Normal provider logging may apply.

## Execution path

1. **src/main.tsx** parses the URL, rounds down to the layer cadence in UTC (hourly HRRR, six hours otherwise), checks the source range and debounces navigation. An undated visit waits for the same archive limit used by Latest. A valid timestamp opens immediately while the limit loads in parallel. The viewer compares the current share URL with its initial value and updates browser history only after the view changes. Share always copies a dated link, including on first load. Local labels use America/Los_Angeles.
2. **src/window.ts** selects up to eight layer steps on each side of the requested date. Playback gives the next time priority, including loop wrap. Low data requests only the current frame and the next playback step. All ERA5 alternates across the four ERA5 fields by distance. HRRR and PARDIG use a single-layer window. **src/buffer.ts** prioritizes the selected frame, cancels stale jobs and prevents duplicate requests by layer and UTC timestamp. One worker handles up to three frame loads. Only one rainfall job runs at a time. High-resolution views use one slot. The viewer holds up to 64 decimal MB of completed grids, protects the current window, and reuses five prepared maps. Teal marks report in-memory frames for the displayed layer.
3. **src/reader.ts** checks **src/storage.ts** before network access. IndexedDB holds up to 100 decimal MB of gzip-compressed Float32 data plus metadata, evicting least recently used frames. Final timestamps expire after 30 days, other frames after 24 hours. A link opened before metadata arrives uses the shorter lifetime. Bundled frames bypass this cache. Missing APIs, corrupt data and quota limits fall back to normal downloads. Change the database name for incompatible schema changes. **src/archive.ts** retains 44 regional planes and 28 six-hour rainfall totals. Rolling precipitation sums four six-hour totals in mm, which can change the final Float32 rounding slightly.
4. **src/map.ts** colors regular lon/lat grids on Canvas 2D, draws D3 contours from physical heights and adds outlines, arrows and labels. Latitude increases upward. This is a cylindrical display with fixed latitude scaling, unsuitable for distance or bearing measurements. A map tap samples the nearest grid point, even if the raster is visually smoothed.
5. **src/style.css** positions the touch controls, map and playback bar. The production entry point and all assets use relative paths to support the GitHub project subdirectory.

The date bounds use the ERA5 archive's valid_time_stop_era5t for the most recent date and valid_time_stop for final data. A failed metadata request uses an estimated six-day delay. The grid itself must still load. HRRR allows through 23Z on that same final available UTC date. Other layers end at 18Z. An upstream gap pauses playback. Retry the same time or change dates.

## Source contracts

The common domain is 180°W through 60°W and 75°N through 15°N, both endpoints included. Archived longitudes are converted from 0–360° east to signed degrees. Time in URL parameters is ISO UTC. Arrays have row-major order from northwest to southeast. Unknown values should propagate as NaN.

### ERA5 and WeatherBench 2

- [Google ARCO ERA5](https://github.com/google-research/arco-era5) provides hourly 0.25° data. Use the Google Cloud Storage JSON API media endpoint and URL-encode the entire object key. It supports browser CORS and byte ranges. The primary store is `gs://gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3/`. Despite the suffix, this layout uses .zmetadata and Blosc-compressed v2 chunk keys.
- Verify .zmetadata and the level coordinate before changing the reader. The hour offset starts at 1900-01-01 00 UTC. One 500 hPa plane is at zero-based index 21 among 37 levels. The longitude range is columns 720–1200 and latitude rows are 60–300 of a 721 by 1,440 grid.
- [WeatherBench 2 climatology](https://weatherbench2.readthedocs.io/en/latest/data-guide.html#era5-climatology) supplies the smoothed 1990–2019 reference from `gs://weatherbench2/datasets/era5-hourly-climatology/1990-2019_6h_1440x721.zarr/`. Its dimensions are UTC slot, ordinal day, level, latitude and longitude. Chunks group three slots and three days. Level index 7 is 500 hPa. Use the actual UTC ordinal day, including day 366 in leap years. This is the producer's day-of-year convention.
- Divide both geopotentials by 9.80665. Color the difference in meters. Generate labeled contours of the actual height in decameters, with 30 m spacing and reduced density at low zoom. This baseline is explicit and may differ from other map providers.
- For 10 m wind, u is eastward and v is northward. Magnitude uses the Euclidean norm. Direction is meteorological, measured clockwise from north toward the source of the wind. The arrows point in the direction of travel.
- For an n-hour precipitation total ending at t, sum hourly total_precipitation from t−n+1 through t inclusive, then convert meters to millimeters. Negative roundoff is clamped to zero. Missing fields are never treated as dry. A 00Z slot includes the preceding UTC day's last hour. The first frame may need inputs from December 2015.

**Range decoder.** src/blosc.ts parses only the Blosc encodings required here. Read the first 2,048 bytes, resolve the relevant block offsets and request the compressed span covering the selected latitude rows. Check for HTTP 206 and exact response length. Decode LZ4, reverse byte shuffling and crop in longitude. Test a known field after any format change. A response that ignores Range must fail instead of downloading an entire multilevel field. CORS, compression or layout changes can break access independently of Pages.

### PARDIG-NRT

[Google's PARDIG documentation](https://developers.google.com/weathernext/guides/pardig) describes satellite and ECMWF-derived instantaneous rate estimates. Data start 2016-01-01 07:45 UTC. The first six-hour viewer slot is 12Z. The pre-2026 store groups four 15-minute samples per chunk. Resolve time relative to 07:45, not midnight. From January 2026 onward use one timestamped store per sample. The archive stores latitude south to north. Reverse it and crop to 1,201 by 601. Decode Zstandard and convert m/h to mm/h. This layer samples the valid instant only. It must never be labeled as an accumulation. One old uncompressed chunk is about 104 MB, so memory pressure is a real mobile limitation.

### California HRRR

[MesoWest HRRR Zarr](https://mesowest.utah.edu/html/hrrr/zarr_documentation/) supplies NOAA 10 m UGRD and VGRD analyses on a 3 km Lambert conformal grid. The viewer conservatively starts on 2016-08-24. It shows a 126–115°W, 31–43°N window resampled by nearest neighbor every 0.025°. The resampling cannot add native detail. Lambert parameters are 38.5°N, 97.5°W, radius 6,371,229 m and grid origin (−2,697,520.14, −1,587,306.15) m. Retrieve just the intersecting 150 by 150 tiles, accounting for float16 and float32 data. Rotate grid-relative wind to true east/north before rendering. Mountain and canyon winds may be poorly resolved.

The ridge and mixing maps focus on 121.45–117.75°W and 33–35.8°N. The smaller window needs only chunks 2.1 and 3.1. The 10 m map keeps the broader California extent.

- `layer=ridge&alt=4000` selects feet MSL (fixed flight levels even in metric speed mode). Read the 10 m wind and terrain from sfc, and HGT/UGRD/VGRD at 950–675 mb every 25 mb from prs. Interpolate both grid-relative components linearly between bracketing heights, then rotate. Use model terrain plus 10 m as the lowest support point. Never extrapolate below it or beyond the profile. Geopotential meters approximate geometric meters here. Wind arrows show motion, profile degrees show origin. A missing pressure archive fails that frame explicitly. Some early dates and 2023-01-09 18Z lack these files.
- Both vector components contain six consecutive 149 × 113 planes in ascending altitude order. One memory and IndexedDB entry serves all six levels. The first load reads 78 tiles, eight at a time. Do not reorder planes without invalidating old cache entries.
- `layer=mix` adds sfc/surface/HGT to sfc/surface/HPBL in meters. Model terrain can differ from actual summit elevation. Mechanical and nocturnal mixing can also occur. This diagnostic is neither an observation of thermals nor a usable lift ceiling.
- Reference check at 34.50°N, 119.70°W on 2026-12-06 19Z, native x=226, y=462. Independent libblosc decoding gave terrain 953.08 m, depth 794.81 m, top 1747.88 m MSL, wind components −2.291/+1.782 m/s at 4,000 ft and −2.397/+2.278 m/s at 5,000 ft. The 3,000 ft cell is masked.


## Reproducible validation

Use Node 24. Run `node scripts/verify-live.mjs` separately when changing archive access. This uses real external data, bypasses packaged fields, consumes bandwidth and can fail independently of the app. On unreliable networks isolate the failing field before changing the expected values. The browser suite intentionally tests independent local fixtures and a failed request. Also open the deployed site at an uncached date to confirm CORS.

At 34.5°N, 119.75°W on January 9, 2023 at 18Z the independent source checks yielded these reference values.

| Field | Expected |
| --- | ---: |
| ERA5 height | 5,698.502 m |
| Reference height | 5,710.175 m |
| Departure from unrounded inputs | −11.673 m |
| Eastward / northward wind | −2.581 / +4.732 m/s |
| Trailing 6 / 24 hours | 14.581 / 26.609 mm |

Packaged heights and reference heights are separately rounded to meters, wind to 0.1 m/s and precipitation to 0.01 mm. A difference can therefore vary by up to 1 m from the full precision anomaly. At the reference point the packaged difference is −11 m. The pinned storm comprises eight height frames over Jan 9–10, with both precipitation totals and wind included at 18Z on Jan 9. The remaining times and layers use network reads.

To rebuild the storm files from scratch, use a clean Python 3.12 environment with numpy, requests and numcodecs. Run `python scripts/fixtures.py` from the root. Clear the ignored .cache directory or set STORM_CACHE to a fresh path when checking for upstream revisions. Each .bin contains gzip-compressed little-endian int16 row deltas. The Python builder uses numcodecs independently of the frontend decoder. Run `python scripts/map.py` only for map changes. It requires GDAL's ogr2ogr and QGIS world_map.gpkg. Override WORLD_MAP when installed elsewhere.

## Credits and reuse

- Contains modified Copernicus Climate Change Service information. [ERA5 pressure levels](https://doi.org/10.24381/cds.bd0915c6) and [ERA5 single levels](https://doi.org/10.24381/cds.adbb2d47) by Hersbach et al., distributed by ECMWF through the Climate Data Store, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cropped, converted, differenced and visualized here. Neither the European Commission nor ECMWF is responsible for the use of these data.
- Google Research ARCO ERA5 and Google DeepMind WeatherBench 2 ERA5 climatology. The climatology is used as the reference and is cropped and rounded in the example pack.
- Google DeepMind and Google Research PARDIG-NRT, [CC BY 4.0 and provider acknowledgments](https://developers.google.com/weathernext/guides/disclaimers). Displayed rates are cropped and converted to viewer units. The source incorporates ECMWF data and satellite observations.
- NOAA/NCEP HRRR, archived by the University of Utah MesoWest group on AWS. Reprojected, rotated and resampled here.
- Boundaries derived from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) through QGIS. Public domain. Icons by [Lucide](https://lucide.dev/license).
