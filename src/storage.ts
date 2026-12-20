import { gunzipSync } from "fflate";
import { HOUR, type Grid } from "./archive.ts";

// Store the cropped Float32 planes losslessly. Change the database name when changing the grid schema.
const capacity = 100_000_000;
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("isobar-frames", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("frames");
      req.result.createObjectStore("usage");
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error("Cache blocked"));
    req.onsuccess = () => resolve(req.result);
  }));
}

export async function restore(key: string): Promise<Grid | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["frames", "usage"], "readwrite");
    const store = tx.objectStore("frames");
    const usage = tx.objectStore("usage");
    const request = store.get(key);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const entry = request.result;
      if (!entry) return resolve(undefined);
      try {
        if (entry.expires <= Date.now()) throw Error("Expired");
        const { meta, pair, bytes } = entry;
        const raw = gunzipSync(bytes);
        const n = meta.w * meta.h * (meta.planes ?? 1);
        if (raw.length !== n * 4 * (pair ? 2 : 1)) throw Error("Invalid frame");
        const values = new Float32Array(
          raw.buffer,
          raw.byteOffset,
          raw.length / 4,
        );
        usage.put(
          {
            key,
            used: Date.now(),
            expires: entry.expires,
            size: bytes.byteLength,
          },
          key,
        );
        resolve({
          ...meta,
          a: values.subarray(0, n),
          b: pair ? values.subarray(n) : undefined,
        });
      } catch {
        store.delete(key);
        usage.delete(key);
        resolve(undefined);
      }
    };
  });
}

export async function persist(
  key: string,
  t: number,
  grid: Grid,
  final: number,
) {
  const { a, b, ...meta } = grid;
  const raw = new Float32Array(a.length + (b?.length ?? 0));
  raw.set(a);
  if (b) raw.set(b, a.length);
  const stream = new Blob([raw.buffer])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const db = await database();
  const tx = db.transaction(["frames", "usage"], "readwrite");
  const store = tx.objectStore("frames");
  const usage = tx.objectStore("usage");
  const now = Date.now();
  const expires = now + (t <= final ? 720 : 24) * HOUR;
  store.put({ meta, pair: !!b, bytes, expires }, key);
  usage.put({ key, used: now, size: bytes.byteLength, expires }, key);
  // Scan only small metadata entries, never the compressed payloads.
  const entries = usage.getAll();
  entries.onsuccess = () => {
    let remaining = capacity;
    for (const row of entries.result.sort((a, b) => b.used - a.used)) {
      if (row.expires <= now || (remaining -= row.size) < 0) {
        store.delete(row.key);
        usage.delete(row.key);
      }
    }
  };
}
