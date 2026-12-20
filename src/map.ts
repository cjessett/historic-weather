import { contours } from "d3-contour";
import { gunzipSync } from "fflate";
import type { Grid, Layer } from "./archive.ts";
export type View = { lon: number; lat: number; k: number };
export const defaults = { lon: -127, lat: 44, k: 1 };
export const west = { lon: -120.5, lat: 37, k: 1 };
export const localView = { lon: -119.55, lat: 34.45, k: 1.35 };
export const localLayer = (l?: Layer) => l === "ridge" || l === "mix";
export const layers = {
  height: ["500 mb height anomaly", "ERA5 • 0.25°", "m"],
  rain6: ["6-hour precipitation", "ERA5 • 0.25°", "mm"],
  rain24: ["24-hour precipitation", "ERA5 • 0.25°", "mm"],
  pardig: ["Precipitation rate", "PARDIG • 0.1°", "mm/h"],
  wind: ["10 m wind", "ERA5 • 0.25°", "m/s"],
  ridge: ["Ridge winds", "SoCal · HRRR • 3 km", "m/s"],
  mix: ["Boundary layer top", "SoCal · HRRR • 3 km", "m"],
  hrrr: ["California wind · 10 m", "HRRR • 3 km", "m/s"],
} as const;
export const windLayer = (layer: Layer) =>
  layer === "wind" || layer === "hrrr" || layer === "ridge";
export const units = (layer: Layer, us: boolean) =>
  us
    ? layer === "mix"
      ? "ft"
      : windLayer(layer)
        ? "mph"
        : layer === "height"
          ? "m"
          : layer === "pardig"
            ? "in/h"
            : "in"
    : layers[layer][2];
export const format = (x: number, layer: Layer, us: boolean) =>
  layer === "mix"
    ? Math.round(x * (us ? 1 / 0.3048 : 1)).toString()
    : layer === "height"
      ? Math.round(x).toString()
      : windLayer(layer)
        ? (x * (us ? 2.236936 : 1)).toFixed(1)
        : (x / (us ? 25.4 : 1)).toFixed(us ? 2 : 1);
export function palette(layer: Layer) {
  if (layer === "mix")
    return {
      stops: [
        0, 300, 600, 900, 1200, 1500, 1800, 2100, 2400, 2700, 3000, 3300, 3600,
      ],
      colors: [
        "dce8f4",
        "b9d8fa",
        "83c8f4",
        "51b9db",
        "37babe",
        "49c8a1",
        "a4d889",
        "e4e887",
        "ffdc72",
        "ffb954",
        "f88647",
        "da5551",
        "a8416a",
        "753977",
      ],
      labels: [0, 900, 1800, 2700, 3600],
    };
  if (layer === "height")
    return {
      stops: [
        -360, -300, -240, -210, -180, -150, -120, -90, -60, -30, -15, 15, 30,
        60, 90, 120, 150, 180, 210, 240, 300, 360,
      ],
      colors: [
        "43306c",
        "654096",
        "8763b1",
        "887ad0",
        "6c87d6",
        "468fcd",
        "56a8db",
        "80c6e6",
        "aadbed",
        "cdeaf2",
        "e6f3f7",
        "fffef5",
        "fff4c3",
        "ffe193",
        "ffca68",
        "ffae55",
        "f98b45",
        "f7673e",
        "e44631",
        "c72a39",
        "a82247",
        "891649",
        "601337",
      ],
      labels: [-360, -180, 0, 180, 360],
    };
  if (windLayer(layer))
    return {
      stops: [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20, 24, 28],
      colors: [
        "eff3f6",
        "deecf7",
        "c7e4f8",
        "a5d5f5",
        "81c8ed",
        "64c4d9",
        "50c1bd",
        "6dcb9d",
        "a6d584",
        "e8e582",
        "f9cd6b",
        "f9a557",
        "fb7353",
        "eb5160",
        "ce4888",
        "a04ca5",
        "783693",
      ],
      labels: [0, 4, 8, 16, 28],
    };
  const factor = layer === "pardig" ? 0.25 : layer === "rain24" ? 2 : 1;
  return {
    stops: [0.1, 0.25, 0.5, 1, 2, 3, 5, 7, 10, 15, 20, 30, 40, 50, 75, 100].map(
      (x) => x * factor,
    ),
    colors: [
      "f1f5f8",
      "d5e7fa",
      "b6dbfa",
      "86c6fc",
      "63acfb",
      "3997e6",
      "1f83c5",
      "40bdab",
      "63cc8c",
      "a3d667",
      "efdf5b",
      "faba41",
      "ff8b44",
      "ed5552",
      "c33971",
      "844ebe",
      "4b298e",
    ],
    labels: [0, 1, 5, 20, 100].map((x) => x * factor),
  };
}
export function value(g: Grid, layer: Layer, i: number) {
  const a = g.a[i],
    b = g.b?.[i] ?? 0;
  return layer === "height" ? a - b : windLayer(layer) ? Math.hypot(a, b) : a;
}
export function detail(g: Grid, l: Layer, x: number, y: number, us: boolean) {
  const ix = Math.round((x - g.west) / g.step),
    iy = Math.round((g.north - y) / g.step);
  if (ix < 0 || iy < 0 || ix >= g.w || iy >= g.h) return "";
  const i = iy * g.w + ix,
    v = value(g, l, i);
  if (!Number.isFinite(v))
    return l === "ridge" ? "Terrain / unavailable" : "Missing";
  const suffix =
    l === "height"
      ? "  /  " + Math.round(g.a[i]) + " m height"
      : windLayer(l) && v > 0.1
        ? "  from " +
          (Math.round((Math.atan2(-g.a[i], -g.b![i]) * 180) / Math.PI + 360) %
            360) +
          "°"
        : "";
  return (
    (v > 0 && l === "height" ? "+" : "") +
    format(v, l, us) +
    " " +
    units(l, us) +
    suffix
  );
}
export async function coast() {
  const r = await fetch("./coast.bin");
  return JSON.parse(
    new TextDecoder().decode(gunzipSync(new Uint8Array(await r.arrayBuffer()))),
  ) as number[][][];
}
export function frame(g: Grid, l: Layer) {
  const { w, h } = g,
    { stops, colors } = palette(l);
  const rgb = colors.map((c) => parseInt(c, 16)),
    surface = document.createElement("canvas");
  surface.width = w;
  surface.height = h;
  const ctx = surface.getContext("2d")!,
    im = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = value(g, l, i);
    if (!Number.isFinite(v)) continue;
    let j = 0;
    while (j < stops.length && v >= stops[j]) j++;
    const c = rgb[j];
    im.data[4 * i] = c >> 16;
    im.data[4 * i + 1] = (c >> 8) & 255;
    im.data[4 * i + 2] = c & 255;
    im.data[4 * i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  const lines =
    l === "height"
      ? contours()
          .size([w, h])
          .thresholds(Array.from({ length: 60 }, (_, j) => 4350 + j * 30))(
          g.a as unknown as number[],
        )
      : [];
  return { g, l, surface, lines };
}
export function camera(
  w: number,
  h: number,
  v: View,
  ca: boolean,
  local = false,
) {
  const aspect = local ? 1.21 : ca ? 1.26 : 1.36;
  const sx =
      Math.max(
        w / (local ? 3.7 : ca ? 11 : 120),
        h / (local ? 2.8 : ca ? 12 : 60) / aspect,
      ) * v.k,
    sy = sx * aspect;
  const dx = w / (2 * sx),
    dy = h / (2 * sy);
  const lon = Math.max(
    (local ? -121.45 : ca ? -126 : -180) + dx,
    Math.min((local ? -117.75 : ca ? -115 : -60) - dx, v.lon),
  );
  const lat = Math.max(
    (local ? 33 : ca ? 31 : 15) + dy,
    Math.min((local ? 35.8 : ca ? 43 : 75) - dy, v.lat),
  );
  return {
    sx,
    sy,
    lon,
    lat,
    X: (x: number) => w / 2 + (x - lon) * sx,
    Y: (y: number) => h / 2 + (lat - y) * sy,
  };
}
const names: [number, number, string][] = [
  [-147, 63, "ALASKA"],
  [-110, 56, "C A N A D A"],
  [-102, 38.8, "UNITED STATES"],
  [-104, 25, "MEXICO"],
  [-149, 34, "NORTH PACIFIC"],
  [-145, 56, "Gulf of Alaska"],
  [-121, 51, "B.C."],
  [-116, 44, "ID"],
  [-119, 39.3, "NV"],
  [-120, 44, "OR"],
  [-120, 47.4, "WA"],
  [-111, 34, "AZ"],
  [-111, 39, "UT"],
  [-121.9, 37.2, "CA"],
];
const cities: [number, number, string][] = [
  [-122.33, 47.6, "Seattle"],
  [-122.42, 37.77, "San Francisco"],
  [-119.7, 34.42, "Santa Barbara"],
  [-118.24, 34.05, "Los Angeles"],
  [-117.16, 32.72, "San Diego"],
  [-121.49, 38.58, "Sacramento"],
  [-122.68, 45.51, "Portland"],
  [-119.78, 36.73, "Fresno"],
  [-119.81, 39.53, "Reno"],
  [-123.1, 49.28, "Vancouver"],
  [-116.98, 32.5, "Tijuana"],
  [-119.3, 34.28, "Ventura"],
  [-119.24, 34.45, "Ojai"],
  [-120.66, 35.28, "San Luis Obispo"],
];
export function draw(
  canvas: HTMLCanvasElement,
  f: ReturnType<typeof frame> | null,
  borders: number[][][],
  view: View,
) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = Math.min(devicePixelRatio, 2);
  if (!w || !h) return;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const c = canvas.getContext("2d")!;
  c.scale(dpr, dpr);
  c.lineJoin = "round";
  c.lineCap = "round";
  const { X, Y, sx, sy } = camera(
    w,
    h,
    view,
    f?.l === "hrrr",
    localLayer(f?.l),
  );
  const occupied: number[][] = [];
  function tag(
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    bold = 600,
  ) {
    if (y < 10 || y > h - 10 || x < 10 || x > w - 10) return false;
    c.font = bold + " " + size + "px system-ui";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const r = c.measureText(text).width / 2 + 6;
    if (
      x < r ||
      x > w - r ||
      occupied.some(
        ([a, b, t]) => Math.abs(y - b) < 19 && Math.abs(x - a) < r + t,
      )
    )
      return false;
    occupied.push([x, y, r]);
    c.strokeStyle = "rgba(255,255,255,.94)";
    c.lineWidth = 3.5;
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
    return true;
  }
  if (f) {
    const { g, surface, l } = f;
    c.drawImage(
      surface,
      X(g.west - g.step / 2),
      Y(g.north + g.step / 2),
      sx * g.step * g.w,
      sy * g.step * g.h,
    );
    if (windLayer(l)) {
      c.beginPath();
      for (let x = 16; x < w; x += 32)
        for (let y = 16; y < h; y += 32) {
          const col = Math.round((x - X(g.west)) / (sx * g.step)),
            row = Math.round((y - Y(g.north)) / (sy * g.step));
          const i = row * g.w + col,
            u = g.a[i],
            v = g.b![i],
            m = Math.hypot(u, v);
          if (!(m > 0.35)) continue;
          const a = u / m,
            b = -v / m,
            len = Math.min(11, 5 + m / 2),
            tx = x + a * len,
            ty = y + b * len;
          c.moveTo(x - a * len, y - b * len);
          c.lineTo(tx, ty);
          c.lineTo(tx - a * 5 - b * 3, ty - b * 5 + a * 3);
          c.moveTo(tx, ty);
          c.lineTo(tx - a * 5 + b * 3, ty - b * 5 - a * 3);
        }
      c.strokeStyle = "#11324cbb";
      c.lineWidth = 1.3;
      c.stroke();
    }
  }
  borders.forEach((paths, i) => {
    c.beginPath();
    for (const points of paths) {
      c.moveTo(X(points[0]), Y(points[1]));
      for (let j = 2; j < points.length; j += 2)
        c.lineTo(X(points[j]), Y(points[j + 1]));
    }
    c.strokeStyle = "#ffffffcd";
    c.lineWidth = i ? 3.2 : 1.75;
    c.stroke();
    c.strokeStyle = i ? "#1e384d" : "#445c76a9";
    c.lineWidth = i ? 1.55 : 0.82;
    c.stroke();
  });
  const labels: [string, number, number][] = [];
  if (f) {
    const { g } = f;
    for (const contour of f.lines) {
      if (sx < 9 && contour.value % 60) continue;
      c.beginPath();
      for (const poly of contour.coordinates)
        for (const ring of poly) {
          let pen = false,
            prevX = 0,
            prevY = 0,
            dist = contour.value % 197;
          for (const [i, j] of ring) {
            if (i <= 0 || i >= g.w || j <= 0 || j >= g.h) {
              pen = false;
              continue;
            }
            const x = X(g.west + (i - 0.5) * g.step),
              y = Y(g.north - (j - 0.5) * g.step);
            if (pen) {
              c.lineTo(x, y);
              dist += Math.hypot(x - prevX, y - prevY);
            } else c.moveTo(x, y);
            if (dist > 240 && x > 18 && x < w - 18 && y > 25 && y < h - 28) {
              labels.push([String(contour.value / 10), x, y]);
              dist = 0;
            }
            prevX = x;
            prevY = y;
            pen = true;
          }
        }
      c.strokeStyle = "#12273ceb";
      c.lineWidth = contour.value % 60 ? 1 : 1.35;
      c.stroke();
    }
  }
  for (const [x, y, s] of names)
    if (s.length > 4 || sx >= 16)
      tag(s, X(x), Y(y), s.length > 4 ? 12 : 11, "#334b60", 750);
  const towns: [number, number, string][] = localLayer(f?.l)
    ? [
        [-120.46, 34.95, "Santa Maria"],
        [-119.52, 34.4, "Carpinteria"],
        [-118.91, 34.4, "Fillmore"],
        [-119.39, 34.65, "Pine Mtn"],
        [-120.14, 34.6, "Santa Ynez"],
        [-119.06, 34.35, "Santa Paula"],
      ]
    : [];
  for (const [x, y, s] of [...cities, ...towns])
    if (sx >= 24 && tag(s, X(x), Y(y) - 10, 11, "#163951")) {
      c.beginPath();
      c.arc(X(x), Y(y), 2.4, 0, Math.PI * 2);
      c.fill();
    }
  for (const [s, x, y] of labels) tag(s, x, y, 11.5, "#132b42");
}
