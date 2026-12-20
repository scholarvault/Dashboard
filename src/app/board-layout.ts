/**
 * Home's layout, kept (17 Dec 2026). Which widgets are on a board, their order, sizes and auto-arrange used to live
 * only in memory, so every reload and every release put the board back to its default. Now:
 *
 *   on the account   /api/real/board/:board (table board_layouts), so it follows you to other devices
 *   on the device    localStorage sv:board:<user>:<board>, so the board opens as you left it with no jump
 *
 * `known` is the widgets the board had when you saved it. A widget added in a later release is not in it, so it
 * appears on your board once (at its default place); one you removed stays removed. Nothing is kept with Demo data on.
 */
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { REAL_DATA, useMe, usePost, useTokenGetter } from "@/app/api";
import { useDemo } from "@/app/demo";
import type { Span } from "@/widgets/kit";

type Layout = { ids: string[]; known: string[]; spans: Record<string, Span>; auto: boolean };

const localKey = (user: string, board: string) => `sv:board:${user}:${board}`;
function readLocal(user: string | undefined, board: string): Layout | null {
  if (!user) return null;
  try {
    return JSON.parse(localStorage.getItem(localKey(user, board)) ?? "null") as Layout | null;
  } catch {
    return null;
  }
}

/** The saved list, with widgets new since it was saved put back in at their default place. */
function merge(saved: Layout, defaults: string[], catalog: string[]): string[] {
  const ok = new Set(catalog);
  const ids = saved.ids.filter((id) => ok.has(id));
  const known = new Set(saved.known.length ? saved.known : saved.ids);
  defaults.forEach((id, i) => {
    if (known.has(id) || ids.includes(id) || !ok.has(id)) return;
    // After the default neighbour it follows, if that is on the board; else at the end.
    const before = defaults.slice(0, i).reverse().find((x) => ids.includes(x));
    ids.splice(before ? ids.indexOf(before) + 1 : ids.length, 0, id);
  });
  return ids;
}

export function useBoardLayout(board: string, defaults: string[], catalog: string[]) {
  const [demo] = useDemo();
  const me = useMe();
  const user = me.data?.userId;
  const post = usePost();
  const token = useTokenGetter();
  const keep = REAL_DATA && !demo && Boolean(user);

  const first = keep ? readLocal(user, board) : null;
  const [restored, ready] = useState(!keep || !!first);
  const [ids, setIds] = useState<string[]>(() => (first ? merge(first, defaults, catalog) : defaults));
  const [spans, setSpans] = useState<Record<string, Span>>(() => first?.spans ?? {});
  const [auto, setAuto] = useState<boolean>(() => first?.auto ?? true);
  // Changes made here before the account's copy arrives win over it.
  const touched = useRef(false);

  // The account's copy: once per board and user.
  useEffect(() => {
    if (!keep || !user) return;
    let gone = false;
    const fallback = window.setTimeout(()=>ready(true),2500);
    touched.current = false;
    const local = readLocal(user, board);
    if (local) {
      setIds(merge(local, defaults, catalog));
      setSpans(local.spans ?? {});
      setAuto(local.auto ?? true);
    }
    void (async () => {
      try {
        const t = await token();
        const res = await fetch(`/api/real/board/${encodeURIComponent(board)}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
        const j = (await res.json().catch(() => null)) as { layout: Layout | null } | null;
        if (gone || touched.current || !res.ok || !j?.layout) return;
        setIds(merge(j.layout, defaults, catalog));
        setSpans(j.layout.spans ?? {});
        setAuto(j.layout.auto ?? true);
        try {
          localStorage.setItem(localKey(user, board), JSON.stringify(j.layout));
        } catch {
          /* private mode */
        }
      } catch {
        // Keep the device layout if the saved account layout is unavailable.
      }
    })().finally(()=>{window.clearTimeout(fallback); if(!gone) ready(true)});
    return () => {gone=true;window.clearTimeout(fallback)};
  }, [keep, user, board]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save after each change, on the device at once and on the account a moment later.
  useEffect(() => {
    // Restoring an existing layout must not trigger another account save.
    if (!keep || !user || !touched.current) return;
    const layout: Layout = { ids, known: catalog, spans, auto };
    try {
      localStorage.setItem(localKey(user, board), JSON.stringify(layout));
    } catch {
      /* private mode */
    }
    const t = window.setTimeout(() => void post(`/real/board/${encodeURIComponent(board)}`, layout).catch(() => {}), 600);
    return () => window.clearTimeout(t);
  }, [ids, spans, auto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stable setters that also mark the board as changed by you.
  const setters = useMemo(() => {
    const mark =
      <T,>(set: Dispatch<SetStateAction<T>>): Dispatch<SetStateAction<T>> =>
      (v) => {
        touched.current = true;
        set(v);
      };
    return { setIds: mark(setIds), setSpans: mark(setSpans), setAuto: mark(setAuto) };
  }, []);
  return { ids, spans, auto, restored, sizeScope:keep&&user?localKey(user,board):"preview:"+board, ...setters };
}
