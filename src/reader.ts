import { load, bundled } from "./archive.ts";
import { persist, restore } from "./storage.ts";

const jobs = new Map<number, AbortController>();
self.onmessage = async ({
  data: { id, layer, t, base, remote, cancel, final = 0 },
}) => {
  if (cancel) {
    jobs.get(id)?.abort();
    return;
  }
  const current = new AbortController();
  jobs.set(id, current);
  const key = layer + t;
  const cacheable = !remote && !bundled(layer, t);
  try {
    const saved = cacheable
      ? await restore(key).catch(() => undefined)
      : undefined;
    if (current.signal.aborted) return;
    const grid = saved ?? (await load(layer, t, current.signal, base, remote));
    if (!grid.a.some(Number.isFinite)) throw Error("Missing observations");
    if (current.signal.aborted) return;
    self.postMessage({ id, grid });
    if (cacheable && !saved)
      void persist(key, t, grid, final).catch(() => {
        /* Private browsing or quota limit. */
      });
  } catch (e) {
    if (current.signal.aborted) return;
    current.abort();
    self.postMessage({
      id,
      error: e instanceof Error ? e.message : "Archive unavailable",
    });
  } finally {
    jobs.delete(id);
  }
};
