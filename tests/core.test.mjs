import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  indices,
  DEMO,
  STEP,
  unpack,
  accumulate,
  lambert,
  pardigKey,
  bundled,
} from "../src/archive.ts";
import { span, directory, decode } from "../src/blosc.ts";
import { detail, value } from "../src/map.ts";
const sample = (layer, t = 1078410) =>
  unpack(readFileSync("public/storm/" + layer + "-" + t + ".bin"), layer);
const i = 162 * 481 + 241;
test("WeatherBench ordinal day and UTC slots match ERA5 hours", () => {
  assert.deepEqual(indices(DEMO), { day: 8, slot: 3, hour: 1078410 });
  assert.equal(indices(Date.UTC(2020, 2, 1)).day, 60);
  assert.equal(indices(Date.UTC(2019, 2, 1)).day, 59);
  assert.equal(indices(Date.UTC(2020, 11, 31, 18)).day, 365);
  assert.equal(indices(DEMO + STEP).slot, 0);
});
test("two days of real grids, checked against independent Python reference", () => {
  for (let t = -3; t <= 4; t++) {
    assert.ok(bundled("height", DEMO + t * STEP));
    const g = sample("height", 1078410 + t * 6);
    assert.equal(g.a.length, 481 * 241);
    assert.ok(g.a.every((v) => v > 4000 && v < 6400));
  }
  assert.equal(bundled("height", DEMO + 5 * STEP), false);
  const g = sample("height");
  assert.equal(g.a[i], 5699);
  assert.equal(g.b[i], 5710);
  assert.equal(value(g, "height", i), -11);
  assert.ok(Math.abs(sample("rain6").a[i] - 14.58064) < 0.005);
  assert.ok(Math.abs(sample("rain24").a[i] - 26.60945) < 0.005);
  assert.match(
    detail(sample("wind"), "wind", -119.75, 34.5, true),
    /mph.*151°/,
  );
});
test("water equivalents in meters become mm, NaN remains missing", () => {
  const a = accumulate([
    new Float32Array([0.003, -1e-9, NaN]),
    new Float32Array([0.002, 0.001, 0]),
  ]);
  assert.equal(a[0], 5);
  assert.equal(a[1], 1);
  assert.ok(Number.isNaN(a[2]));
});
test("PARDIG archive switches layout in 2026 and HRRR grid matches California", () => {
  assert.deepEqual(pardigKey(DEMO), {
    path: "2016_to_2025/predictions.zarr/precipitation/c/61570/0/0",
    plane: 1,
  });
  assert.match(pardigKey(Date.UTC(2026, 0, 1)).path, /20260101T000000/);
  assert.throws(() => pardigKey(Date.UTC(2016, 0, 1)));
  const { x, y } = lambert(-119.75, 34.5);
  assert.deepEqual([x, y], [224, 463]);
});
test("Blosc byte window and shuffled split streams decode just the requested bytes", () => {
  const b = new Uint8Array([
    2, 1, 33, 2, 8, 0, 0, 0, 8, 0, 0, 0, 36, 0, 0, 0, 20, 0, 0, 0, 4, 0, 0, 0,
    1, 3, 5, 7, 4, 0, 0, 0, 2, 4, 6, 8,
  ]);
  const d = directory(b);
  assert.equal(span(d, 1, 4).start, 20);
  assert.deepEqual([...decode(b, d, 1, 4)], [2, 3, 4]);
  assert.throws(() => decode(b.slice(0, 30)));
  assert.throws(() => span(d, -1, 4));
});

import { targets } from "../src/window.ts";
test("buffer tracks direction, both two-day edges, and exact playback priority", () => {
  for (const layer of ["wind", "rain6", "rain24", "height", "pardig", "hrrr"]) {
    const plan = targets(layer, DEMO, 0, DEMO + 20 * STEP, -1, "active");
    assert.equal(plan.length, 17);
    assert.deepEqual(
      plan.slice(0, 3).map((v) => v.t),
      [DEMO, DEMO - STEP, DEMO + STEP],
    );
    assert.equal(Math.max(...plan.map((x) => x.t)), DEMO + 8 * STEP);
    assert.equal(Math.min(...plan.map((x) => x.t)), DEMO - 8 * STEP);
    assert.equal(targets(layer, DEMO, 0, DEMO, 1, "active").length, 9);
    assert.equal(
      targets(layer, DEMO, DEMO, DEMO + STEP, 1, "active").length,
      2,
    );
  }
  const all = targets("rain24", DEMO, 0, Infinity, -1, "all", DEMO + STEP);
  assert.equal(all.length, 68);
  assert.equal(new Set(all.map((v) => v.key)).size, 68);
  assert.equal(all[1].t, DEMO + STEP);
  assert.equal(targets("wind", DEMO, 0, Infinity, 1, "low").length, 1);
  assert.equal(
    targets("wind", DEMO, 0, Infinity, 1, "low", DEMO + STEP).length,
    2,
  );
});
