// Real downloads, deliberately opt-in. Node 24+ runs the TypeScript reader directly.
import assert from "node:assert/strict";
import { load, latest, DEMO, START } from "../src/archive.ts";
const { last } = await latest();
console.log("Latest ERA5 slot", new Date(last).toISOString());
const checks = [
  ["height", START, 5658.48, 5697.32],
  ["height", DEMO, 5698.5, 5710.18],
  ["wind", DEMO, -2.581, 4.732],
  ["rain6", DEMO, 14.581],
  ["rain24", DEMO, 26.609],
  ["pardig", DEMO, 3.752],
  ["hrrr", DEMO, -4.45, 8.38],
  ["pardig", Date.UTC(2026, 0, 1, 18)],
  ["height", last],
];
for (const [layer, time, a, b] of checks) {
  const g = await load(layer, time, AbortSignal.timeout(180000), "", true);
  const i =
    Math.round((g.north - 34.5) / g.step) * g.w +
    Math.round((-119.75 - g.west) / g.step);
  const values = [g.a[i], g.b?.[i]];
  console.log(layer, new Date(time).toISOString(), values);
  assert.ok(Number.isFinite(values[0]));
  for (const [index, expected] of [a, b].entries()) {
    if (expected !== undefined)
      assert.ok(
        Math.abs(values[index] - expected) < 0.03,
        "Check source version and units",
      );
  }
}
