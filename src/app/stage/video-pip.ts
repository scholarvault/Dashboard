/**
 * A floating window of the call on iPhones (17 Dec 2026). RealtimeKit's own PiP draws on a canvas that only Chrome
 * can float; Safari floats real <video> elements. So: one hidden <video> fed with the main speaker's camera (someone
 * else's if anyone has theirs on, else your own) and the call's sound, and Safari's picture-in-picture on it.
 *
 *   floatVideo(meeting)   opens the floating window now (needs a tap). True if the phone accepted.
 *   useAutoFloat(meeting) keeps that <video> ready while on stage and marked `autopictureinpicture`, so iOS can
 *                         float the call by itself when you swipe home. Whether it does is iOS's call.
 *
 * iOS pauses a web page's camera and microphone in the background; the window keeps showing and playing the others.
 */
import { useEffect } from "react";

type Peer = { videoEnabled?: boolean; videoTrack?: MediaStreamTrack | null; audioTrack?: MediaStreamTrack | null };
type MeetingLike = { self: Peer; participants: { joined: { toArray: () => Peer[] } } };
type SafariVideo = HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean; webkitSetPresentationMode?: (m: string) => void; autoPictureInPicture?: boolean };

let video: SafariVideo | null = null;

/** Whether this browser can float a plain video (Safari on iPhone/iPad/Mac, and Chrome's standard PiP). */
export function canFloatVideo() {
  if (typeof document === "undefined") return false;
  const v = document.createElement("video") as SafariVideo;
  return Boolean(v.webkitSupportsPresentationMode?.("picture-in-picture") || document.pictureInPictureEnabled);
}

function streamFor(meeting: MeetingLike) {
  const others = meeting.participants.joined.toArray();
  const speaker = others.find((p) => p.videoEnabled && p.videoTrack) ?? (meeting.self.videoEnabled && meeting.self.videoTrack ? meeting.self : null);
  const tracks: MediaStreamTrack[] = [];
  if (speaker?.videoTrack) tracks.push(speaker.videoTrack);
  for (const p of others) if (p.audioTrack) tracks.push(p.audioTrack);
  return tracks.length ? new MediaStream(tracks) : null;
}

function ensureVideo() {
  if (video) return video;
  const v = document.createElement("video") as SafariVideo;
  v.playsInline = true;
  v.muted = true; // the call's own audio elements keep playing the sound; this one only shows
  v.autoplay = true;
  v.setAttribute("playsinline", "");
  v.setAttribute("autopictureinpicture", "");
  v.autoPictureInPicture = true;
  Object.assign(v.style, { position: "fixed", width: "2px", height: "2px", opacity: "0", pointerEvents: "none", bottom: "0", left: "0" });
  document.body.appendChild(v);
  video = v;
  return v;
}

export async function floatVideo(meeting: MeetingLike): Promise<boolean> {
  const stream = streamFor(meeting);
  if (!stream) return false;
  const v = ensureVideo();
  v.srcObject = stream;
  await v.play().catch(() => {});
  try {
    if (v.webkitSupportsPresentationMode?.("picture-in-picture")) {
      v.webkitSetPresentationMode?.("picture-in-picture");
      return true;
    }
    if (document.pictureInPictureEnabled) {
      await v.requestPictureInPicture();
      return true;
    }
  } catch {
    /* the phone said no */
  }
  return false;
}

/** Keeps the floating video fed with the current speaker while on stage, ready for iOS's automatic PiP. */
export function useAutoFloat(meeting: MeetingLike | null, on: boolean) {
  useEffect(() => {
    if (!meeting || !on || !canFloatVideo()) return;
    const v = ensureVideo();
    const feed = () => {
      const s = streamFor(meeting);
      if (s) {
        v.srcObject = s;
        void v.play().catch(() => {});
      }
    };
    feed();
    const t = window.setInterval(feed, 4000);
    return () => {
      window.clearInterval(t);
      v.srcObject = null;
      v.remove();
      video = null;
    };
  }, [meeting, on]);
}
