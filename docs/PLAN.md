# Historic Weather

Explore the Northeast Pacific and North America from January 2016 onward. A static GitHub Pages client reads public scientific archives directly. The goal is to replay analyzed weather, not to stitch together old forecasts.

## Delivery plan

1. Connect ERA5 heights and winds to the WeatherBench 2 normal, then verify byte-range retrieval and physical units against independent decodes.
2. Add ERA5 six-hour and rolling day precipitation, Google PARDIG instantaneous rate, and HRRR regional wind. Keep each dataset's temporal coverage visible.
3. Build a full-screen, touch-friendly viewer with labeled contours, date selection, playback, units, point readings and shareable views.
4. Test archive math, browser rendering, error handling and deployment under a GitHub Pages subpath. Publish the tested build from main.
5. Document reproducible operations, archive assumptions, limitations and follow-up work in the repository.

No paid services, server credentials, or archive copies are required for the initial deployment.

## Shipped scope and tradeoffs

The five steps above shipped in the first release. The [implementation notes](DATA.md) describe the live archive readers. Source changes, test results and the handoff process are in [AGENTS.md](../AGENTS.md).

| Decision | Reason | Revisit when |
| --- | --- | --- |
| Static Pages site and direct archive reads | Avoids a separate server, object store, API key and scheduled jobs | Browser CORS, field latency, mobile bandwidth or archive limits become a problem |
| 0.25° ERA5 over the Northeast Pacific and North America | One consistent source for large-scale patterns since 2016 | A larger domain is needed |
| WeatherBench 2 normal from 1990–2019 | Public six-hour climatology matched to ERA5 | A different baseline is required and can be verified |
| HRRR for California and PARDIG for precipitation rates | Adds local wind structure and finer ocean precipitation detail | A regional model or rate product is retired |
| Canvas and D3 contours | Works with local boundaries and a small static build | Globe, multiple projections or tiled pan/zoom become priorities |
| Sliding ±8-frame window and 100 MB IndexedDB cache | Fast stepping around a selected event with optional multi-layer preload | Mobile transfer and memory profiles justify a different limit |

The public archive is queried on demand. The app does not mirror the entire 2016–present period. An optional mirror of four 16-bit 0.25° ERA5 fields for all 16,072 six-hour slots in 2016–2026 plus 1,464 normal fields would take about 15.24 decimal GB before compression. That scenario excludes PARDIG and regional HRRR. No such infrastructure is provisioned. For now, traffic, memory and upstream access are the main constraints.

## Next work in priority order

These are proposals. No billing or external service setup is implied.

1. **Playback profiling.** Measure first draw, transfer per cold frame, memory and repeat-loop timing on an actual iPhone over Wi-Fi and cellular. Test a full week of each layer. Start with PARDIG before 2026 and rolling 24-hour precipitation. Check for browser termination, failed requests and mismatched timestamps. Compare active, all ERA5 and low-data modes on the same dates.
2. **Source checks.** Add a small live integration job with a manual trigger if monitoring is needed. Compare provider metadata and a few fixed samples with scripts/verify-live.mjs. Keep transient provider outages separate from deployment checks.
3. **Event navigation.** Add saved time windows and adjustable loop endpoints. Encode them in share links. Preserve old links and test UTC boundaries, DST, leap days and unavailable frames.
4. **Regional performance.** Hourly winds on six MSL levels and a mixing-top estimate shipped for the Santa Barbara corridor. Measure cold requests on a phone before expanding the two-tile footprint. For historical forecast comparisons, keep forecast initialization, lead time and valid time distinct. Never silently substitute forecast data for the analysis.

## Release checklist

- The site builds without a token and works under the repository subpath.
- The base URL opens the newest published frame with a clean address. A dated link survives reload. If the provider is offline, the error panel offers the packaged January replay.
- The live network path works for an early archive date, for the latest available ERA5 date and on both sides of the PARDIG layout change.
- The map labels precipitation rates and accumulations separately. Wind direction conventions and the anomaly baseline remain visible.
- The workflow runs for application changes on main, checks PRs without deploying, and leaves production intact on failure.
- Read the runbook, check the Actions result and exercise the public URL after each application release.
