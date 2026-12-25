/**
 * Small, testable formatter for live call metrics. SDK media scores are per stream
 * (producer/consumer), not a guarantee that media is audible or rendered.
 */
export type TrackState = "off" | "absent" | "ended" | "muted" | "disabled" | "live";
export type PlaybackIssue = "blocked" | "stalled" | "speaker" | "waiting" | null;
export type Direction = "send" | "receive";
export type StreamKind = "audio" | "video";
export type ScoreEvent = {
  kind: string; isScreenshare: boolean; participantId?: string; score?: unknown;
  scoreStats?: unknown;
};
export type MediaMetric = {
  score: number | null; bitrate: number | null; loss: number | null;
  width: number | null; height: number | null; fps: number | null;
  at: number; trackId: string;
};
export type TrackLike = Pick<MediaStreamTrack,"id"|"kind"|"readyState"|"enabled"|"muted">;
export type StreamRow = {
  key: string; owner: string; direction: Direction; kind: StreamKind;
  share: boolean; active: boolean; track?: TrackLike | null;
};
export const STALE_MS = 15_000;
const number = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;

export function metricFrom(event: ScoreEvent, trackId: string, at: number): MediaMetric {
  const stats = event.scoreStats && typeof event.scoreStats === "object" ?
    event.scoreStats as Record<string, unknown> : {};
  return {
    score: number(event.score ?? stats.score, 0, 10),
    bitrate: number(stats.bitrate, 0, Number.MAX_SAFE_INTEGER),
    loss: number(stats.packetsLostPercentage, 0, 100),
    width: number(stats.frameWidth, 1, 16384), height: number(stats.frameHeight, 1, 16384),
    fps: number(stats.framesPerSecond, 0, 1000), at, trackId,
  };
}

export const keyFor = (direction: Direction, participantId: string, kind: StreamKind, share: boolean) =>
  JSON.stringify([direction, participantId, kind, share]);

export function freshMetric(row: StreamRow, metric: MediaMetric | undefined, now: number) {
  return metric && row.active && row.track?.readyState === "live" && row.track.id === metric.trackId &&
    now - metric.at <= STALE_MS && now >= metric.at ? metric : undefined;
}

export function trackState(active: boolean, track: TrackLike | null | undefined): TrackState {
  if (!active) return "off";
  if (!track) return "absent";
  if (track.readyState !== "live") return "ended";
  if (!track.enabled) return "disabled";
  if (track.muted) return "muted";
  return "live";
}
export const trackLabel: Record<TrackState, string> = {
  off: "Off", absent: "No media track", ended: "Track ended", muted: "Source muted",
  disabled: "Track disabled", live: "Track active",
};
export const playbackLabel: Record<NonNullable<PlaybackIssue>, string> = {
  blocked: "Playback blocked by browser", stalled: "Playback stalled",
  speaker: "Selected speaker unavailable", waiting: "Waiting for audio track",
};
export type Health = { tone: "bad" | "warn" | "neutral" | "good"; label: string; detail: string };

export function connectionHealth({ online, socket, send, receive, rows, metrics, now, issue, captureFailed }: {
  online: boolean; socket?: string; send?: string; receive?: string;
  rows: StreamRow[]; metrics: Record<string, MediaMetric>; now: number;
  issue: PlaybackIssue; captureFailed?: boolean;
}): Health {
  if (!online) return {tone:"bad",label:"Offline",detail:"The browser reports that the device is offline."};
  if (issue && issue !== "waiting") return {tone:"bad",label:"Audio problem",detail:playbackLabel[issue]};
  if (captureFailed) return {tone:"bad",label:"Capture problem",detail:"A camera or microphone capture request failed."};
  const sending = rows.some(row=>row.active&&row.direction==="send");
  const receiving = rows.some(row=>row.active&&row.direction==="receive");
  const relevant = [socket, ...(sending ? [send] : []), ...(receiving ? [receive] : [])];
  if (relevant.some(v=>v==="failed"||v==="disconnected"||v==="closed"))
    return {tone:"bad",label:"Connection interrupted",detail:"The meeting signaling or active media transport is disconnected."};
  if (relevant.some(v=>v==="new"||v==="connecting"||v==="reconnecting"))
    return {tone:"warn",label:"Connecting",detail:"Meeting signaling or media transport is connecting or recovering."};
  if (issue === "waiting") return {tone:"warn",label:"Waiting for audio",detail:playbackLabel.waiting};
  const activeRows = rows.filter(row=>row.active);
  if (activeRows.some(row=>trackState(true,row.track)!=="live"))
    return {tone:"warn",label:"Media unavailable",detail:"At least one active stream has no usable media track."};
  const stats = activeRows.map(row=>freshMetric(row,metrics[row.key],now));
  if (stats.some(stat=>stat && stat.score!==null && stat.score<5))
    return {tone:"warn",label:"Poor media quality",detail:"RealtimeKit reports a poor score for at least one active stream."};
  if (socket !== "connected" || (sending&&send!=="connected") || (receiving&&receive!=="connected"))
    return {tone:"neutral",label:"Checking connection",detail:"Connection state is not yet available."};
  if (!activeRows.length)
    return {tone:"neutral",label:"Connected",detail:"Signaling is connected; there are no active media streams to assess."};
  if (stats.some(stat=>!stat || stat.score===null))
    return {tone:"neutral",label:"Connected · checking media",detail:"Waiting for current SDK media scores; playback is not yet confirmed by scores."};
  return {tone:"good",label:"Media looks good",detail:"Current SDK media scores are not poor. They do not prove that another participant can hear or see you."};
}
export function metricsText(metric?: MediaMetric, kind?: StreamKind) {
  if (!metric) return "No current SDK measurement";
  const parts: string[] = [];
  if (metric.score!==null) parts.push(`Score ${Math.round(metric.score)}/10`);
  if (metric.loss!==null) parts.push(`${metric.loss.toFixed(1).replace(/\.0$/,"")}% packet loss`);
  if (metric.bitrate!==null) parts.push(metric.bitrate>=1_000_000?
    `${(metric.bitrate/1_000_000).toFixed(1)} Mbps`:`${Math.round(metric.bitrate/1000)} kbps`);
  if (kind!=="audio" && metric.width!==null && metric.height!==null) parts.push(`${Math.round(metric.width)} × ${Math.round(metric.height)}`);
  if (kind!=="audio" && metric.fps!==null) parts.push(`${Math.round(metric.fps)} fps`);
  return parts.join(" · ") || "No current SDK measurement";
}
