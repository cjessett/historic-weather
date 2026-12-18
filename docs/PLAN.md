# Historic Weather

Explore the Northeast Pacific and North America from January 2016 onward. A static GitHub Pages client reads public scientific archives directly. The goal is to replay analyzed weather, not to stitch together old forecasts.

## Delivery plan

1. Connect ERA5 heights and winds to the WeatherBench 2 normal, then verify byte-range retrieval and physical units against independent decodes.
2. Add ERA5 six-hour and rolling day precipitation, Google PARDIG instantaneous rate, and HRRR regional wind. Keep each dataset's temporal coverage visible.
3. Build a full-screen, touch-friendly viewer with labeled contours, date selection, playback, units, point readings and shareable views.
4. Test archive math, browser rendering, error handling and deployment under a GitHub Pages subpath. Publish the tested build from main.
5. Document reproducible operations, archive assumptions, limitations and follow-up work in the repository.

No paid services, server credentials, or archive copies are required for the initial deployment.
