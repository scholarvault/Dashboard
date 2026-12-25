/** RealtimeKit 2.2 Core SDK owns the remote media subscription; never slice an active-grid subset.
 * In PAGINATED, recent speakers on other pages remain subscribed for audio.
 * Docs: https://developers.cloudflare.com/realtime/realtimekit/humans/core/view-modes/
 */
export type SdkPageMode = "ACTIVE_GRID" | "PAGINATED";
export type SdkPager = {
  viewMode: string; currentPage: number; pageCount: number; maxActiveParticipantsCount: number;
  setViewMode: (mode: SdkPageMode) => Promise<void>;
  setMaxActiveParticipantsCount: (limit: number) => void;
  setPage: (page: number) => Promise<void>;
};
export async function configureSdkPage(p: SdkPager, paginated: boolean, remoteLimit: number) {
  const mode: SdkPageMode = paginated ? "PAGINATED" : "ACTIVE_GRID";
  const limit = Math.max(1, Math.min(24, Math.floor(remoteLimit)));
  if (p.maxActiveParticipantsCount !== limit) p.setMaxActiveParticipantsCount(limit);
  if (p.viewMode !== mode) await p.setViewMode(mode);
  if (paginated && p.pageCount > 0) {
    const page = Math.max(1, Math.min(p.currentPage || 1, p.pageCount));
    if (p.currentPage !== page) await p.setPage(page);
  }
}
export async function changeSdkPage(p: SdkPager, page: number) {
  if (p.viewMode !== "PAGINATED" || p.pageCount <= 0) return;
  const next = Math.max(1, Math.min(Math.floor(page), p.pageCount));
  if (next !== p.currentPage) await p.setPage(next);
}
