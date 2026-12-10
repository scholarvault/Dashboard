export type QrLevel = "L" | "M" | "Q" | "H";

export interface QrCode {
  version: number;
  /** Modules per side: 17 + 4 × version. */
  size: number;
  /** size × size, row by row; 1 is dark. */
  modules: Uint8Array;
  /** size × size; 1 where the module belongs to a fixed pattern (finders, timing, alignment, format, version). */
  fixed: Uint8Array;
}

// Per version 1–40: error-correction codewords in each block, then the number of blocks (ISO/IEC 18004, table 9).
const EC_PER_BLOCK: Record<QrLevel, number[]> = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const BLOCKS: Record<QrLevel, number[]> = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};
// The two bits each level writes into the format information.
const LEVEL_BITS: Record<QrLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };

/* ── Arithmetic in GF(256), modulo x⁸ + x⁴ + x³ + x² + 1 ── */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

// The generator (x − α⁰)(x − α¹)…(x − αⁿ⁻¹), highest power first, cached by degree.
const generators = new Map<number, Uint8Array>();
function generator(degree: number) {
  const cached = generators.get(degree);
  if (cached) return cached;
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  generators.set(degree, poly);
  return poly;
}

/** The Reed–Solomon check bytes for one block: the remainder of data × xⁿ divided by the generator. */
function checkBytes(data: Uint8Array, count: number) {
  const gen = generator(count);
  const rest = new Uint8Array(count);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest.copyWithin(0, 1);
    rest[count - 1] = 0;
    for (let k = 0; k < count; k++) rest[k] ^= gfMul(gen[k + 1], factor);
  }
  return rest;
}

/* ── The fixed patterns ── */

function alignmentCentres(version: number) {
  if (version === 1) return [];
  const size = version * 4 + 17;
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((size - 13) / (count * 2 - 2)) * 2;
  const centres = [6];
  for (let at = size - 7; centres.length < count; at -= step) centres.splice(1, 0, at);
  return centres;
}

/** A blank symbol with every fixed pattern drawn and marked; format and version areas are reserved (marked, light). */
function blankSymbol(version: number) {
  const size = version * 4 + 17;
  const modules = new Uint8Array(size * size);
  const fixed = new Uint8Array(size * size);
  const put = (row: number, col: number, dark: boolean) => {
    if (row < 0 || col < 0 || row >= size || col >= size) return;
    modules[row * size + col] = dark ? 1 : 0;
    fixed[row * size + col] = 1;
  };

  // Timing lines first, so the finders and alignment patterns draw over their ends.
  for (let i = 0; i < size; i++) {
    put(6, i, i % 2 === 0);
    put(i, 6, i % 2 === 0);
  }
  // Finders with their light separators: rings at distance 0–1 dark, 2 light, 3 dark, 4 light (the separator).
  for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const ring = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        put(top + dr, left + dc, ring !== 2 && ring !== 4);
      }
    }
  }
  // Alignment patterns, except where a finder already sits.
  const centres = alignmentCentres(version);
  const last = centres.length - 1;
  centres.forEach((row, i) =>
    centres.forEach((col, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) put(row + dr, col + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }),
  );
  // Reserve the format areas (filled in once the mask is chosen) and the always-dark module.
  for (let i = 0; i < 9; i++) {
    if (i === 6) continue; // the timing lines cross here
    put(8, i, false);
    put(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    put(8, size - 1 - i, false);
    put(size - 1 - i, 8, false);
  }
  put(size - 8, 8, true);
  // Version information, from version 7: two 6 × 3 blocks.
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      put(b, a, dark);
      put(a, b, dark);
    }
  }
  return { size, modules, fixed };
}

/** Writes the 15 format bits (level and mask, BCH-protected) in both copies. */
function writeFormat(modules: Uint8Array, size: number, level: QrLevel, mask: number) {
  const data = (LEVEL_BITS[level] << 3) | mask;
  let rest = data;
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
  const bits = ((data << 10) | rest) ^ 0x5412;
  const bit = (i: number) => (bits >> i) & 1;
  const set = (row: number, col: number, value: number) => (modules[row * size + col] = value);
  // Around the top-left finder.
  for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
  set(7, 8, bit(6));
  set(8, 8, bit(7));
  set(8, 7, bit(8));
  for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
  // Split between the other two finders.
  for (let i = 0; i < 8; i++) set(8, size - 1 - i, bit(i));
  for (let i = 8; i < 15; i++) set(size - 15 + i, 8, bit(i));
  set(size - 8, 8, 1);
}

const MASKS: ((row: number, col: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** The four penalty rules of the standard; the mask with the lowest total wins. */
function penalty(modules: Uint8Array, size: number) {
  let score = 0;
  const at = (row: number, col: number) => modules[row * size + col];
  const lines = (horizontal: boolean) => {
    for (let a = 0; a < size; a++) {
      let run = 1;
      let line = "0000";
      for (let b = 0; b < size; b++) {
        const value = horizontal ? at(a, b) : at(b, a);
        line += value;
        if (b > 0 && value === (horizontal ? at(a, b - 1) : at(b - 1, a))) run++;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
      if (run >= 5) score += run - 2;
      // A finder look-alike, 1:1:3:1:1, with four light modules on either side (the quiet zone counts as light).
      line += "0000";
      for (const pattern of ["00001011101", "10111010000"]) {
        for (let from = line.indexOf(pattern); from !== -1; from = line.indexOf(pattern, from + 1)) score += 40;
      }
    }
  };
  lines(true);
  lines(false);
  let dark = 0;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const value = at(row, col);
      dark += value;
      if (row < size - 1 && col < size - 1 && value === at(row, col + 1) && value === at(row + 1, col) && value === at(row + 1, col + 1)) score += 3;
    }
  }
  const total = size * size;
  score += Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}

/** How many data codewords a version holds at a level: the free modules ÷ 8, less the check bytes. */
const capacityCache = new Map<string, { total: number; data: number }>();
function capacity(version: number, level: QrLevel) {
  const key = `${version}${level}`;
  const cached = capacityCache.get(key);
  if (cached) return cached;
  const { fixed } = blankSymbol(version);
  let free = 0;
  for (const f of fixed) free += 1 - f;
  const total = free >> 3;
  const result = { total, data: total - EC_PER_BLOCK[level][version - 1] * BLOCKS[level][version - 1] };
  capacityCache.set(key, result);
  return result;
}

/** The longest text, in UTF-8 bytes, that fits at a level (version 40). */
export const maxBytes = (level: QrLevel) => capacity(40, level).data - 3;

/**
 * Encodes text as a QR code. `minVersion` keeps the symbol at least that size, so a value that grows by a character
 * doesn't change the grid under the viewer. Returns null when the text is too long for any version.
 */
export function encodeQr(text: string, level: QrLevel = "M", minVersion = 1): QrCode | null {
  const bytes = new TextEncoder().encode(text);
  let version = Math.max(1, Math.min(40, Math.floor(minVersion)));
  for (; version <= 40; version++) {
    const countBits = version < 10 ? 8 : 16;
    if (bytes.length < 1 << countBits && 4 + countBits + bytes.length * 8 <= capacity(version, level).data * 8) break;
  }
  if (version > 40) return null;

  // The bit stream: byte mode, the length, the bytes, a terminator, then the alternating pad bytes.
  const { total, data: dataLength } = capacity(version, level);
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, dataLength * 8 - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  const data = new Uint8Array(dataLength);
  for (let i = 0; i < bits.length; i += 8) data[i >> 3] = bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0);
  for (let i = bits.length >> 3, pad = 0xec; i < dataLength; i++, pad ^= 0xec ^ 0x11) data[i] = pad;

  // Split into blocks (the short ones first), add each block's check bytes, then interleave column by column.
  const blockCount = BLOCKS[level][version - 1];
  const ecLength = EC_PER_BLOCK[level][version - 1];
  const longBlocks = total % blockCount;
  const shortData = Math.floor(total / blockCount) - ecLength;
  const blocks: Uint8Array[] = [];
  const checks: Uint8Array[] = [];
  for (let b = 0, at = 0; b < blockCount; b++) {
    const length = shortData + (b >= blockCount - longBlocks ? 1 : 0);
    const block = data.subarray(at, at + length);
    at += length;
    blocks.push(block);
    checks.push(checkBytes(block, ecLength));
  }
  const stream: number[] = [];
  for (let i = 0; i <= shortData; i++) blocks.forEach((block) => i < block.length && stream.push(block[i]));
  for (let i = 0; i < ecLength; i++) checks.forEach((check) => stream.push(check[i]));

  // Place the stream in two-column strips from the bottom right, snaking up and down, around the fixed patterns.
  const { size, modules, fixed } = blankSymbol(version);
  const isData = new Uint8Array(size * size);
  let bit = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // the vertical timing line takes a whole column
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const col of [right, right - 1]) {
        const i = row * size + col;
        if (fixed[i]) continue;
        isData[i] = 1;
        const byte = stream[bit >> 3];
        modules[i] = byte === undefined ? 0 : (byte >> (7 - (bit & 7))) & 1;
        bit++;
      }
    }
    upward = !upward;
  }

  // Try all eight masks and keep the one the penalty rules like best.
  let best: Uint8Array = modules;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const trial = modules.slice();
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const i = row * size + col;
        if (isData[i] && MASKS[mask](row, col)) trial[i] ^= 1;
      }
    }
    writeFormat(trial, size, level, mask);
    const score = penalty(trial, size);
    if (score < bestScore) {
      best = trial;
      bestScore = score;
    }
  }
  return { version, size, modules: best, fixed };
}
