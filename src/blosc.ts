// Strict reader for the byte-shuffled LZ4 Blosc v1 frames used in these archives.
// All indices are bytes. Read the block offsets before requesting a pressure slice.
function u32(data: Uint8Array, pos: number) {
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(
    pos,
    true,
  );
}
export function directory(data: Uint8Array) {
  const size = u32(data, 4),
    block = u32(data, 8),
    total = u32(data, 12),
    typesize = data[3],
    flags = data[2];
  if (
    data[0] !== 2 ||
    ![2, 4].includes(typesize) ||
    !block ||
    !size ||
    size > 180e6 ||
    block > size ||
    total < 16
  )
    throw Error("Unexpected Blosc frame");
  const raw = !!(flags & 2);
  if (!raw && (flags >> 5 !== 1 || flags & 4))
    throw Error("Unsupported archive compression");
  const offsets = Array.from({ length: Math.ceil(size / block) }, (_, i) =>
    raw ? 16 + i * block : u32(data, 16 + i * 4),
  );
  return { size, block, total, typesize, flags, raw, offsets };
}
function lz4(src: Uint8Array, out: Uint8Array) {
  if (src.length === out.length) {
    out.set(src);
    return;
  }
  let a = 0,
    b = 0;
  function len(n: number) {
    if (n === 15) {
      let x;
      do {
        if (a >= src.length) throw Error("Short LZ4 run");
        x = src[a++];
        n += x;
      } while (x === 255);
    }
    return n;
  }
  while (a < src.length) {
    const token = src[a++],
      l = len(token >> 4);
    if (a + l > src.length || b + l > out.length)
      throw Error("Bad LZ4 literal");
    out.set(src.subarray(a, a + l), b);
    a += l;
    b += l;
    if (a === src.length) break;
    const delta = src[a++] | (src[a++] << 8),
      count = len(token & 15) + 4;
    if (!delta || delta > b || b + count > out.length)
      throw Error("Bad LZ4 reference");
    for (let j = 0; j < count; j++) {
      out[b] = out[b - delta];
      b++;
    }
  }
  if (b !== out.length) throw Error("Truncated LZ4 output");
}
export function span(
  dir: ReturnType<typeof directory>,
  from: number,
  to: number,
) {
  const { size, block, total, offsets } = dir;
  if (!(from >= 0 && to <= size && from < to))
    throw Error("Slice outside archive");
  const first = Math.floor(from / block),
    last = Math.ceil(to / block);
  const chosen = offsets.slice(first, last);
  const start = Math.min(...chosen),
    max = Math.max(...chosen);
  // Blosc may write blocks out of order when the producer is multi-threaded.
  const end = Math.min(total, ...offsets.filter((x) => x > max));
  if (start < 16 || end <= max) throw Error("Invalid block directory");
  return { first, last, start, end };
}
export function decode(
  data: Uint8Array,
  dir = directory(data),
  from = 0,
  to = dir.size,
  base = 0,
) {
  const { block, size, flags, offsets, typesize, raw } = dir;
  const { first, last, start, end } = span(dir, from, to);
  if (start < base || end > base + data.length)
    throw Error("Short archive response");
  const output = new Uint8Array((last - first) * block);
  for (let i = first; i < last; i++) {
    const length = Math.min(block, size - i * block),
      at = (i - first) * block;
    let pos = offsets[i] - base;
    if (raw) {
      output.set(data.subarray(pos, pos + length), at);
      continue;
    }
    const temp = new Uint8Array(length),
      splits = flags & 16 || length !== block ? 1 : typesize;
    for (let k = 0; k < splits; k++) {
      const n = u32(data, pos);
      pos += 4;
      if (pos + n > data.length) throw Error("Truncated block");
      lz4(
        data.subarray(pos, pos + n),
        temp.subarray((k * length) / splits, ((k + 1) * length) / splits),
      );
      pos += n;
    }
    if (flags & 1) {
      for (let j = 0; j < typesize; j++)
        for (let k = 0; k < length / typesize; k++)
          output[at + k * typesize + j] = temp[(j * length) / typesize + k];
    } else output.set(temp, at);
  }
  return output.slice(from - first * block, to - first * block);
}
