import { load } from "./archive.ts";
let controller: AbortController;
self.onmessage = async ({ data: { id, layer, t, base, remote, cancel } }) => {
  controller?.abort();
  if (cancel) return;
  const current = (controller = new AbortController());
  try {
    const grid = await load(layer, t, current.signal, base, remote);
    if (!grid.a.some(Number.isFinite)) throw Error("Missing observations");
    if (!current.signal.aborted) self.postMessage({ id, grid });
  } catch (e) {
    if (current.signal.aborted) return;
    current.abort();
    self.postMessage({
      id,
      error: e instanceof Error ? e.message : "Archive unavailable",
    });
  }
};
