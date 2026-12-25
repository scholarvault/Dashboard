/**
 * Carry-overs from Ask AI to the research tools (Phase A, 11 Dec 2026).
 *
 * The assistant offers a button ("Continue in Abstract polish"); pressing it stores what to carry over in
 * sessionStorage and opens the tool, which takes it once on arrival. Session-only: nothing is kept after the tab
 * closes, and a tool opened any other way never sees it.
 */
export type HandoffTool = "polish" | "studio" | "cite" | "venue" | "cv";
export type Handoff = { tool: HandoffTool; title?: string | null; text?: string | null; at: number; owner?: string | null; };

const KEY = "sv:handoff";

/** The tool's page id under /research. */
export const HANDOFF_PAGE: Record<HandoffTool, { page: string; label: string }> = {
  polish: { page: "polish", label: "Abstract polish" },
  studio: { page: "studio", label: "Manuscript Studio" },
  cite: { page: "cite", label: "Citation audit" },
  venue: { page: "venue", label: "Conference check" },
  cv: { page: "cv", label: "Academic CV" },
};

export function giveHandoff(h: Omit<Handoff, "at">) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...h, at: Date.now() }));
  } catch {
    /* private mode: the tool opens without the carry-over */
  }
}

/** Read and clear a carry-over meant for this tool, if it is fresh (two minutes). */
export function takeHandoff(tool: HandoffTool, owner?:string): Handoff | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const h = JSON.parse(raw) as Handoff;
    if (h.tool !== tool || Date.now() - h.at > 120_000) return null;
    if (tool === "cv" && (!owner || h.owner !== owner)) { sessionStorage.removeItem(KEY); return null; }
    sessionStorage.removeItem(KEY);
    return h;
  } catch {
    return null;
  }
}

// Keep unpublished text out of URLs and take it once during in-app navigation.
let pendingAbstract: {text:string; at:number} | undefined;
export function prepareAbstract(text:string) {pendingAbstract = {text,at:Date.now()}}
export function takeAbstract() {
  const draft = pendingAbstract;
  pendingAbstract = undefined;
  return draft && Date.now()-draft.at<120000 ? draft.text : undefined;
}

// A private CV draft source is kept in memory, scoped to the current Clerk user.
let pendingCvSource:{owner:string;text:string;at:number}|undefined;
export function prepareCvSource(owner:string,text:string){pendingCvSource={owner,text,at:Date.now()};}
export function takeCvSource(owner:string|null){const source=pendingCvSource;pendingCvSource=undefined;return source&&owner===source.owner&&Date.now()-source.at<120000?source.text:undefined;}
