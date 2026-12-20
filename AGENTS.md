# Start here

The canonical project is [cjessett/historic-weather](https://github.com/cjessett/historic-weather). Production is [GitHub Pages](https://cjessett.github.io/historic-weather/). Everything needed for routine changes lives in this repository. Start from the current remote main and check pending changes before editing. No other repositories or conversation history are needed.

## Read according to your task

| Work | Start here | Checks |
| --- | --- | --- |
| Controls, date and share state | src/main.tsx, src/style.css | Phone, desktop, UTC midnight and Pacific date |
| Colors, contours, vector arrows, projections | src/map.ts | Legend thresholds, coordinate inversion and map edges |
| Public archive access | src/archive.ts, src/blosc.ts, src/reader.ts, docs/DATA.md | Run the independent values and a cold network check |
| Frame preloading and storage | src/window.ts, src/buffer.ts, src/storage.ts, src/reader.ts | Check sliding boundaries, delayed navigation, low data, repeat visits and quota fallback |
| Packaging reference data | scripts/fixtures.py and scripts/map.py | Check field order and regenerate with the specified environment |
| Deployment | .github/workflows/pages.yml and playwright.config.ts | Check both test and pages jobs plus the live URL |
| Outstanding work | docs/PLAN.md | Pick one scoped item and update the plan after validation |

## Work loop

1. Run `git status --short --branch`, `git log -5 --oneline` and `npm ci`. Use Node 24. Preserve unrelated changes.
2. Reproduce with a share URL. The base URL opens the latest ERA5 frame and stays clean until the view changes. Verify a copied link before and after changing the view. The [January storm](https://cjessett.github.io/historic-weather/?t=2023-01-09T18:00Z) uses local fixtures. Test another time to exercise the network, for example [Jan 1, 2016](https://cjessett.github.io/historic-weather/?layer=height&t=2016-01-01T00:00Z).
3. Keep units in SI until presentation. Preserve UTC identifiers and the distinction between rates, totals, absolute values and anomalies. Missing values must stay missing. Never silently change models to fill a gap.
4. Run `npm test`, `npm run build`, then `npm run smoke`. Install Chromium once as described in README. Set CHROME_PATH to an installed browser executable if needed. Use `npm run format` on edited frontend/test files and inspect the diff. Call out external network checks separately from fixture tests.
5. Commit by concern. Include the reason, touched data contracts, test evidence and any remaining limits. Update docs for changes to source coverage, storage, cost or the release path. Keep dist, raw downloads and tokens out of Git.

## Regional checks

Open the two December 6 links in README. Check the UTC hour, local time, terrain mask, profile and mixing height. Change altitude and verify that the map stays put, the copied URL includes alt, and switching altitude needs no fresh grid requests. Check the 23Z to 00Z transition and switch back to ERA5. The fixed numerical references are in docs/DATA.md.

## Release and recovery

- Pull requests run checks. Main pushes that change application files run the same checks, upload the tested dist directory and deploy it to github-pages with OIDC. A push limited to docs, root Markdown or the workflow file is excluded. Use [Run workflow](https://github.com/cjessett/historic-weather/actions/workflows/pages.yml) on main for a manual release.
- Pages must use **GitHub Actions** as its publishing source. Do not change the account homepage or add a CNAME. No workflow writes to main. Source freshness is independent of CI.
- Verify both job conclusions and open the site on a narrow screen. Test a remote date, change layers, copy the URL and reload. A successful build alone is insufficient. Compare the JavaScript filename in the deployed HTML with the local build if a cached site looks old.
- A failed test leaves the last deployment intact. For a bad deployment, revert the offending application commit on a branch, run checks and merge. If a change spans several commits, revert in reverse order. Never force-push to recover Pages. A previous good deployment can also be rerun while the fix is prepared.
- If only remote dates fail, inspect the response code, CORS and Range support before changing the renderer. Direct Google media reads use the JSON API URL. A generic bucket file URL can lack browser CORS. Inspect upstream metadata before changing offsets. Do not fill missing fields with zeros.

## First release evidence

The first published application was tested at commit a3d13e8 in [run 50418056269](https://github.com/cjessett/historic-weather/actions/runs/50418056269). That commit and its parent chain include the complete app, the independent fixture builder, the architecture plan and the release workflow. Check newer commits for subsequent changes.
