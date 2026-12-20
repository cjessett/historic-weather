import { cadence, regional, type Layer } from "./archive.ts";
export type Mode = "active" | "all" | "low";
export type Target = { layer: Layer; t: number; key: string };
export function targets(
  layer: Layer,
  t: number,
  min: number,
  max: number,
  direction: number,
  mode: Mode,
  next?: number,
) {
  const STEP = cadence(layer);
  const list = new Map<string, Target>();
  function add(l: Layer, time: number) {
    if (time < min || time > max) return;
    const key = l + time;
    list.set(key, { layer: l, t: time, key });
  }
  add(layer, t);
  if (next !== undefined) add(layer, next);
  if (mode !== "low") {
    const layers: Layer[] = [layer];
    if (mode === "all" && layer !== "pardig" && !regional(layer))
      for (const other of ["height", "wind", "rain6", "rain24"] as const)
        if (other !== layer) layers.push(other);
    // Make one step in either direction fast before filling the other layers.
    add(layer, t + direction * STEP);
    add(layer, t - direction * STEP);
    for (const l of layers) add(l, t);
    for (let i = 1; i <= 8; i++) {
      for (const l of layers) {
        add(l, t + direction * i * STEP);
        add(l, t - direction * i * STEP);
      }
    }
  }
  return Array.from(list.values());
}
