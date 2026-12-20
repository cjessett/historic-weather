import { gunzipSync } from "fflate";
import { decompress } from "fzstd";
import { directory, span, decode } from "./blosc.ts";

export const HOUR = 3600000,
  STEP = 6 * HOUR,
  START = Date.UTC(2016, 0, 1),
  DEMO = Date.UTC(2023, 0, 9, 18);
const EPOCH = Date.UTC(1900, 0, 1);
const era = "gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3/";
const wb =
  "weatherbench2/datasets/era5-hourly-climatology/1990-2019_6h_1440x721.zarr/";
export type Layer =
  "height" | "wind" | "rain6" | "rain24" | "pardig" | "hrrr" | "mix" | "ridge";
export type Grid = {
  planes?: number;
  a: Float32Array;
  b?: Float32Array;
  w: number;
  h: number;
  west: number;
  north: number;
  step: number;
};
export const domain = { w: 481, h: 241, west: -180, north: 75, step: 0.25 };
export function gcs(key: string) {
  const i = key.indexOf("/");
  return (
    "https://storage.googleapis.com/storage/v1/b/" +
    key.slice(0, i) +
    "/o/" +
    encodeURIComponent(key.slice(i + 1)) +
    "?alt=media"
  );
}
export async function latest() {
  const res = await fetch(gcs(era + ".zmetadata"), {
    signal: AbortSignal.timeout(12000),
  });
  const attrs = (await res.json()).metadata[".zattrs"];
  const value = Date.parse(
    attrs.valid_time_stop_era5t || attrs.valid_time_stop,
  );
  if (!Number.isFinite(value) || value < DEMO || value > Date.now())
    throw Error("Missing archive metadata");
  return {
    last: value + 18 * HOUR,
    final: Date.parse(attrs.valid_time_stop) + 18 * HOUR,
  };
}
export function indices(time: number) {
  const date = new Date(time);
  return {
    hour: (time - EPOCH) / HOUR,
    day: Math.floor(
      (time - Date.UTC(date.getUTCFullYear(), 0, 1)) / (24 * HOUR),
    ),
    slot: date.getUTCHours() / 6,
  };
}
export function bundled(layer: Layer, t: number) {
  return layer === "height"
    ? t >= DEMO - 18 * HOUR && t <= DEMO + 24 * HOUR
    : t === DEMO && ["rain6", "rain24", "wind"].includes(layer);
}
export function unpack(data: Uint8Array, layer: Layer): Grid {
  const bytes = gunzipSync(data),
    values = new Int16Array(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength / 2,
    );
  const n = domain.w * domain.h,
    scale = layer === "height" ? 1 : layer === "wind" ? 10 : 100;
  if (values.length !== (layer.startsWith("rain") ? n : 2 * n))
    throw Error("Invalid packaged grid");
  const array = new Float32Array(values.length);
  let last = 0;
  for (let i = 0; i < values.length; i++) {
    last = (i % domain.w ? last : 0) + values[i];
    array[i] = last / scale;
  }
  return {
    ...domain,
    a: array.subarray(0, n),
    b: array.length > n ? array.subarray(n) : undefined,
  };
}
async function bytes(
  url: string,
  signal: AbortSignal,
  range?: [number, number],
) {
  const res = await fetch(url, {
    headers: range ? { Range: "bytes=" + range[0] + "-" + (range[1] - 1) } : {},
    signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]),
  });
  if (!res.ok) throw Error("Archive returned " + res.status);
  if (range && res.status !== 206) {
    await res.body?.cancel();
    throw Error("Byte ranges unavailable");
  }
  const data = new Uint8Array(await res.arrayBuffer());
  if (range && data.length !== range[1] - range[0])
    throw Error("Incomplete archive response");
  return data;
}
const cache = new Map<string, Float32Array>();
async function region(key: string, plane: number, signal: AbortSignal) {
  const id = key + "#" + plane;
  if (cache.has(id)) return cache.get(id)!;
  // Byte windows only span 75°N to 15°N of one plane. Split on Blosc blocks.
  const url = gcs(key),
    dir = directory(await bytes(url, signal, [0, 2048]));
  const from = (plane * 721 + 60) * 1440 * 4,
    to = from + 241 * 1440 * 4;
  const { start, end } = span(dir, from, to);
  const rows = new Float32Array(
    decode(await bytes(url, signal, [start, end]), dir, from, to, start).buffer,
  );
  const data = new Float32Array(481 * 241);
  for (let r = 0; r < 241; r++)
    data.set(rows.subarray(r * 1440 + 720, r * 1440 + 1201), r * 481);
  if (cache.size >= 44) cache.delete(cache.keys().next().value!);
  cache.set(id, data);
  return data;
}
async function parallel<T>(
  count: number,
  limit: number,
  task: (j: number) => Promise<T>,
) {
  const results: T[] = [];
  let i = 0;
  async function run() {
    while (i < count) {
      const j = i++;
      results[j] = await task(j);
    }
  }
  await Promise.all(Array.from({ length: Math.min(count, limit) }, run));
  return results;
}
export function accumulate(hours: Float32Array[]) {
  const out = new Float32Array(hours[0].length);
  for (const field of hours)
    for (let j = 0; j < field.length; j++)
      out[j] += Math.max(0, field[j]) * 1000;
  return out;
}
export function pardigKey(t: number) {
  if (t < Date.UTC(2016, 0, 1, 7, 45))
    throw Error("PARDIG begins January 1, 2016 at 07:45 UTC");
  if (t < Date.UTC(2026, 0, 1)) {
    const k = (t - Date.UTC(2016, 0, 1, 7, 45)) / (HOUR / 4);
    return {
      path:
        "2016_to_2025/predictions.zarr/precipitation/c/" +
        Math.floor(k / 4) +
        "/0/0",
      plane: k % 4,
    };
  }
  const stamp = new Date(t).toISOString().slice(0, 19).replace(/[-:]/g, "");
  return {
    path: "2026_to_present/" + stamp + "/predictions.zarr/precipitation/c/0/0",
    plane: 0,
  };
}
async function pardig(t: number, signal: AbortSignal) {
  const { path, plane } = pardigKey(t);
  const raw = decompress(await bytes(gcs("pardig_1/NRT/zarr/" + path), signal));
  const data = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  if (data.length !== (t < Date.UTC(2026, 0, 1) ? 4 : 1) * 1801 * 3600)
    throw Error("PARDIG grid changed");
  const w = 1201,
    h = 601,
    a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const pos = (plane * 1801 + 1650 - y) * 3600 + 1800;
    for (let x = 0; x < w; x++) a[y * w + x] = data[pos + x] * 1000;
  }
  return { w, h, a, north: 75, west: -180, step: 0.1 };
}
const radians = Math.PI / 180,
  phi = 38.5 * radians,
  n = Math.sin(phi),
  rho0 = 6371229 / Math.tan(phi);
export function lambert(lon: number, lat: number) {
  const theta = n * (lon + 97.5) * radians;
  const rho =
    rho0 *
    (Math.tan(Math.PI / 4 + phi / 2) /
      Math.tan(Math.PI / 4 + (lat * radians) / 2)) **
      n;
  return {
    x: Math.round((rho * Math.sin(theta) + 2697520.14252) / 3000),
    y: Math.round((rho0 - rho * Math.cos(theta) + 1587306.15256) / 3000),
    theta,
  };
}
function half(h: number) {
  const exp = (h >> 10) & 31,
    frac = h & 1023;
  return (
    (h & 32768 ? -1 : 1) *
    (exp === 31
      ? NaN
      : exp === 0
        ? frac * 2 ** -24
        : (1 + frac / 1024) * 2 ** (exp - 15))
  );
}
export const altitudes = [3000, 4000, 5000, 6500, 8000, 10000];
export const regional = (l: Layer) =>
  l === "hrrr" || l === "ridge" || l === "mix";
export const cadence = (l: Layer) => (regional(l) ? HOUR : STEP);
const pressures = [950, 925, 900, 875, 850, 825, 800, 775, 750, 725, 700, 675];
export function sliceWind(g: Grid, feet: number) {
  const plane = altitudes.indexOf(feet),
    n = g.w * g.h;
  if (plane < 0 || g.planes !== altitudes.length || !g.b)
    throw Error("Invalid altitude");
  return {
    ...g,
    planes: 1,
    a: g.a.subarray(plane * n, (plane + 1) * n),
    b: g.b.subarray(plane * n, (plane + 1) * n),
  };
}
export function mixingTop(ground: number, depth: number) {
  return ground >= -500 && ground < 6000 && depth >= 0 && depth < 15000
    ? ground + depth
    : NaN;
}
type Sample = { z: number; u: number; v: number };
export function interpolateWind(
  target: number,
  ground: number,
  profile: Sample[],
  theta: number,
) {
  if (!(ground >= -500 && target >= ground + 10)) return [NaN, NaN];
  let lower: Sample | undefined;
  for (const p of profile) {
    if (!(p.z >= ground + 10 && p.z < 6000)) continue;
    if (p.z < target) {
      lower = p;
      continue;
    }
    const lo = p.z === target ? p : lower;
    if (!lo || ![lo.u, lo.v, p.u, p.v].every((x) => Math.abs(x) < 200)) break;
    const fraction = lo === p ? 0 : (target - lo.z) / (p.z - lo.z);
    const u = lo.u + (p.u - lo.u) * fraction,
      v = lo.v + (p.v - lo.v) * fraction;
    return [
      u * Math.cos(theta) + v * Math.sin(theta),
      v * Math.cos(theta) - u * Math.sin(theta),
    ];
  }
  return [NaN, NaN];
}
async function hrrr(
  layer: Layer,
  t: number,
  signal: AbortSignal,
): Promise<Grid> {
  if (t < Date.UTC(2016, 7, 24))
    throw Error("HRRR begins in late August 2016.");
  const iso = new Date(t).toISOString(),
    d = iso.slice(0, 10).replaceAll("-", "");
  const run = d + "/" + d + "_" + iso.slice(11, 13) + "z_anl.zarr/";
  // Use two native chunks for the southern California transect. The original
  // 10 m layer retains statewide coverage.
  const { w, h, west, north } =
    layer === "hrrr"
      ? { w: 441, h: 481, west: -126, north: 43 }
      : { w: 149, h: 113, west: -121.45, north: 35.8 };
  const step = 0.025,
    n = w * h;
  const points = Array.from({ length: n }, (_, i) => {
    const { x, y, theta } = lambert(
      west + (i % w) * step,
      north - Math.floor(i / w) * step,
    );
    return {
      id: Math.floor(y / 150) + "." + Math.floor(x / 150),
      idx: (y % 150) * 150 + (x % 150),
      theta,
    };
  });
  const tiles = new Map<string, Float32Array>();
  const wind = ["10m_above_ground/UGRD", "10m_above_ground/VGRD"];
  const vars =
    layer === "mix"
      ? ["surface/HGT", "surface/HPBL"]
      : layer === "hrrr"
        ? wind
        : [
            "surface/HGT",
            ...wind,
            ...pressures.flatMap((p) =>
              ["HGT", "UGRD", "VGRD"].map((v) => p + "mb/" + v),
            ),
          ];
  const jobs = Array.from(new Set(points.map((p) => p.id))).flatMap((id) =>
    vars.map((path) => ({ id, path })),
  );
  await parallel(jobs.length, 8, async (i) => {
    const { id, path } = jobs[i],
      prs = path.includes("mb/");
    const url =
      "https://hrrrzarr.s3.amazonaws.com/" +
      (prs ? "prs/" : "sfc/") +
      run +
      path +
      "/" +
      path +
      "/" +
      id;
    let raw: Uint8Array;
    try {
      raw = await bytes(url, signal);
    } catch (e) {
      if (
        prs &&
        !signal.aborted &&
        e instanceof Error &&
        /403|404/.test(e.message)
      )
        throw Error(
          "Pressure profile unavailable for this hour. Try another hour or the 10 m layer.",
        );
      throw e;
    }
    const data = decode(raw);
    if (![45000, 90000].includes(data.length))
      throw Error("Unexpected HRRR tile");
    tiles.set(
      path + id,
      data.length === 90000
        ? new Float32Array(data.buffer)
        : Float32Array.from(new Uint16Array(data.buffer), half),
    );
  });
  const planes = layer === "ridge" ? altitudes.length : 1;
  const a = new Float32Array(n * planes),
    b = layer === "mix" ? undefined : new Float32Array(a.length);
  for (let i = 0; i < n; i++) {
    const { id, idx, theta } = points[i];
    const get = (path: string) => tiles.get(path + id)![idx];
    if (!b) {
      a[i] = mixingTop(get("surface/HGT"), get("surface/HPBL"));
      continue;
    }
    const ground = layer === "ridge" ? get("surface/HGT") : 0;
    const profile = [{ z: ground + 10, u: get(wind[0]), v: get(wind[1]) }];
    if (layer === "ridge")
      for (const p of pressures)
        profile.push({
          z: get(p + "mb/HGT"),
          u: get(p + "mb/UGRD"),
          v: get(p + "mb/VGRD"),
        });
    for (let j = 0; j < planes; j++) {
      const k = j * n + i;
      [a[k], b[k]] = interpolateWind(
        layer === "ridge" ? altitudes[j] * 0.3048 : 10,
        ground,
        profile,
        theta,
      );
    }
  }
  return { w, h, west, north, step, a, b, planes };
}
export async function load(
  layer: Layer,
  t: number,
  signal: AbortSignal,
  base: string,
  remote = false,
): Promise<Grid> {
  const { hour, day, slot } = indices(t);
  if (!remote && bundled(layer, t))
    return unpack(
      await bytes(base + "storm/" + layer + "-" + hour + ".bin", signal),
      layer,
    );
  if (layer === "pardig") return pardig(t, signal);
  if (regional(layer)) return hrrr(layer, t, signal);
  if (layer === "height") {
    const [z, normal] = await Promise.all([
      region(era + "geopotential/" + hour + ".0.0.0", 21, signal),
      region(
        wb +
          "geopotential/" +
          Math.floor(slot / 3) +
          "." +
          Math.floor(day / 3) +
          ".7.0.0",
        (slot % 3) * 3 + (day % 3),
        signal,
      ),
    ]);
    return {
      ...domain,
      a: z.map((v) => v / 9.80665),
      b: normal.map((v) => v / 9.80665),
    };
  }
  if (layer === "wind") {
    const [a, b] = await Promise.all(
      ["u", "v"].map((v) =>
        region(
          era + "10m_" + v + "_component_of_wind/" + hour + ".0.0",
          0,
          signal,
        ),
      ),
    );
    return { ...domain, a, b };
  }
  // Rolling totals share three six-hour blocks with the adjacent timestamp.
  const rain = await parallel(layer === "rain6" ? 1 : 4, 1, async (i) => {
    const end = hour - i * 6;
    if (!rainBlocks.has(end)) {
      const hours = await parallel(6, 4, (j) =>
        region(era + "total_precipitation/" + (end - j) + ".0.0", 0, signal),
      );
      if (rainBlocks.size >= 28)
        rainBlocks.delete(rainBlocks.keys().next().value!);
      rainBlocks.set(end, accumulate(hours));
    }
    return rainBlocks.get(end)!;
  });
  if (rain.length === 1) return { ...domain, a: rain[0] };
  return {
    ...domain,
    a: rain[0].map((value, i) => value + rain[1][i] + rain[2][i] + rain[3][i]),
  };
}
const rainBlocks = new Map<number, Float32Array>();
