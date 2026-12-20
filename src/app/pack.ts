/**
 * Packs board widgets into columns with no visible holes.
 *
 * Heights are in 4 px rows. One-column widgets go to the shortest column.
 * Before a wide widget, columns are evened out: if one would leave a hole,
 * a later one-column widget that fits is pulled forward into it (look-ahead,
 * auto-arrange only), and a small remaining gap is closed by stretching the
 * widget above it. Order is otherwise kept.
 */
export type PackItem = { id: string; w: number; h: number };
export type Placed = { id: string; col: number; row: number; w: number; h: number; ext: number };

export function pack(items: PackItem[], cols: number, { lookahead = 6, tolerance = 10, maxStretch = 50 } = {}): Placed[] {
  const sky = Array<number>(cols).fill(0);
  const last = Array<Placed | null>(cols).fill(null);
  const out: Placed[] = [];
  const queue = items.map((x) => ({ ...x, w: Math.max(1, Math.min(x.w, cols)) }));

  const put = (it: PackItem, col: number, row: number) => {
    const p: Placed = { id: it.id, col, row, w: it.w, h: it.h, ext: 0 };
    out.push(p);
    for (let c = col; c < col + it.w; c++) {
      sky[c] = row + it.h;
      last[c] = p;
    }
  };

  // Keep a two-column lane available when another wide card is next.
  // Place the narrow card beside the previous wide card if it fits there.
  function narrowColumn(it: PackItem) {
    const shortest=sky.indexOf(Math.min(...sky));
    if(cols===3 && queue[1]?.w===2){
      for(const edge of [0,2]){
        const opposite=2-edge;
        if(last[1]?.w===2 && last[1]===last[opposite] &&
            sky[edge]<sky[1]+it.h && sky[edge]+it.h>sky[1])return edge;
      }
    }
    return shortest;
  }

  while (queue.length) {
    // Complete a partially filled row before starting another one. Only auto
    // mode can pull a later card forward. Keep the first (possibly pinned) card.
    if (cols===3 && lookahead>0 && sky[0]>sky[1] && sky[1]===sky[2] &&
        queue[0].w===1 && queue[1]?.w===2 && queue[2]?.w===2) {
      queue.unshift(...queue.splice(1,1));
    }
    const it = queue[0];
    if (it.w === 1) {
      const col = narrowColumn(it);
      put(it, col, sky[col]);
      queue.shift();
      continue;
    }

    // The start column where the wide widget sits highest.
    let start = 0;
    let top = Infinity;
    for (let c = 0; c + it.w <= cols; c++) {
      const t = Math.max(...sky.slice(c, c + it.w));
      if (t < top) [top, start] = [t, c];
    }

    // Fill the deepest hole under it with a later one-column widget that fits.
    let deepest = -1;
    for (let c = start; c < start + it.w; c++) if (top - sky[c] > tolerance && (deepest < 0 || sky[c] < sky[deepest])) deepest = c;
    if (deepest >= 0 && lookahead > 0) {
      const hole = top - sky[deepest];
      const fits = queue.slice(1, 1 + lookahead).filter((x) => x.w === 1 && x.h <= hole + tolerance);
      if (fits.length) {
        const pick = fits.reduce((a, b) => (b.h > a.h ? b : a));
        queue.splice(queue.indexOf(pick), 1);
        put(pick, deepest, sky[deepest]);
        continue;
      }
    }

    // Close small gaps by stretching the one-column widget above them.
    for (let c = start; c < start + it.w; c++) {
      const gap = top - sky[c];
      const above = last[c];
      if (gap > 0 && gap <= maxStretch && above && above.w === 1) {
        above.ext += gap;
        sky[c] = top;
      }
    }
    put(it, start, top);
    queue.shift();
  }
  return out;
}

/** Columns for a board this wide (matches the @2xl and @5xl container sizes). */
export const columnsFor = (width: number) => (width >= 1024 ? 3 : width >= 672 ? 2 : 1);
