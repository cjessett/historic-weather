import { regional, type Grid, bundled } from "./archive.ts";
import { type Target } from "./window.ts";

const reader = new Worker(new URL("./reader.ts", import.meta.url), {
  type: "module",
});
const running = new Map<string, number>();
const failed = new Set<string>();
export const fields = new Map<string, Grid>();
let serial = 0,
  used = 0;
const size = (g: Grid) => g.a.byteLength + (g.b?.byteLength ?? 0);
let queue: Target[] = [];
let limit = 1,
  final = 0,
  urgent = 1;
let update: () => void;
let failure: (key: string, reason: string) => void;
let timer: number;
function cancel(key: string) {
  reader.postMessage({ cancel: true, id: running.get(key) });
  running.delete(key);
}
function pump() {
  for (const { key, layer, t } of queue) {
    if (running.size >= limit) return;
    if (fields.has(key) || running.has(key) || failed.has(key)) continue;
    // Precipitation already fetches up to four hours concurrently. Serializing
    // those frames also allows the next rolling total to reuse hourly grids.
    if (
      layer.startsWith("rain") &&
      Array.from(running.keys()).some((k) => k.startsWith("rain"))
    )
      continue;
    if ((layer === "pardig" || regional(layer)) && running.size) continue;
    const id = ++serial;
    running.set(key, id);
    reader.postMessage({
      id,
      layer,
      t,
      final,
      base: new URL("./", location.href).href,
    });
    if (layer === "pardig" || regional(layer)) return;
  }
}
reader.onmessage = ({ data }) => {
  const key = Array.from(running).find(([, id]) => id === data.id)?.[0];
  if (!key) return;
  running.delete(key);
  if (data.error) {
    failed.add(key);
    if (queue.slice(0, urgent).some((v) => v.key === key))
      failure(key, data.error);
  } else {
    fields.set(key, data.grid);
    used += size(data.grid);
    const keep = new Set(queue.map((v) => v.key));
    for (const [k, g] of fields) {
      if (used <= 64_000_000) break;
      if (!keep.has(k)) {
        fields.delete(k);
        used -= size(g);
      }
    }
    update();
  }
  pump();
};
reader.onerror = () => {
  for (const key of running.keys()) cancel(key);
  if (queue.length)
    failure(queue[0].key, "Could not read frames. Try reloading.");
};

export function schedule(
  plan: Target[],
  priority: number,
  end: number,
  notify: () => void,
  onError: typeof failure,
) {
  clearTimeout(timer);
  queue = plan;
  urgent = priority;
  final = end;
  update = notify;
  failure = onError;
  const active = plan[0];
  const wanted = new Set(plan.map((v) => v.key));
  for (const k of failed) if (!wanted.has(k)) failed.delete(k);
  for (const v of plan.slice(0, priority)) failed.delete(v.key);
  const missing = !fields.has(active.key);
  for (const k of running.keys()) {
    if (!wanted.has(k) || (missing && k !== active.key)) cancel(k);
  }
  // Never compete with a new foreground load. Let brief scrubs settle first.
  if (missing) {
    queue = [active];
    limit = 1;
    if (bundled(active.layer, active.t)) pump();
    else timer = window.setTimeout(pump, 65);
  } else {
    limit = active.layer === "pardig" || regional(active.layer) ? 1 : 3;
    if (priority > 1 && !fields.has(plan[1].key) && !running.has(plan[1].key)) {
      for (const k of running.keys()) cancel(k);
      pump();
    } else timer = window.setTimeout(pump, 160);
  }
}
