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
import { toast } from "@/components/hairline/toast-stack";

type Peer = { videoEnabled?: boolean; videoTrack?: MediaStreamTrack | null; audioTrack?: MediaStreamTrack | null };
type MeetingLike = { self: Peer; participants: { joined: { toArray: () => Peer[] } } };
type SafariVideo = HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean; webkitSetPresentationMode?: (m: string) => void; webkitPresentationMode?: string; autoPictureInPicture?: boolean };

/** The app opened from the Home Screen (not a Safari tab). */
function installedApp() {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * iOS refuses to float live call video in apps added to the Home Screen (WebKit bug 303885, still open in iOS 26),
 * and says nothing when it does. So we look a moment later, and say so plainly when the window didn't open.
 */
function checkFloated(v: SafariVideo) {
  window.setTimeout(() => {
    if (v.webkitPresentationMode === "picture-in-picture" || document.pictureInPictureElement === v) return;
    tellCantFloat();
  }, 900);
}

function tellCantFloat() {
  toast.info("This iPhone didn't float the call", {
    description: installedApp()
      ? "iOS doesn't allow a floating call window in apps added to the Home Screen yet. Open the call in Safari to float it."
      : "iOS said no to a floating window for this call. The call keeps going when you come back.",
  });
}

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
  // Tiny and nearly clear, but not hidden: iOS won't float a video it considers invisible.
  Object.assign(v.style, { position: "fixed", width: "48px", height: "27px", opacity: "0.01", pointerEvents: "none", bottom: "0", left: "0", zIndex: "-1" });
  document.body.appendChild(v);
  video = v;
  return v;
}

/** Puts the current speaker's tracks on the video, only when they changed (a new stream restarts the picture). */
function feedVideo(v: SafariVideo, meeting: MeetingLike) {
  const s = streamFor(meeting);
  if (!s) return false;
  const now = v.srcObject instanceof MediaStream ? v.srcObject.getTracks().map((t) => t.id).join() : "";
  if (now !== s.getTracks().map((t) => t.id).join()) v.srcObject = s;
  if (v.paused) void v.play().catch(() => {});
  return true;
}

/**
 * Opens the floating window. iOS only allows it straight from a tap, so nothing here waits before asking: the video
 * is already playing (useAutoFloat keeps it fed), and the request goes out in the same moment as the tap.
 */
export function floatVideo(meeting: MeetingLike): boolean {
  const v = ensureVideo();
  if (!feedVideo(v, meeting)) return false;
  try {
    if (v.webkitSupportsPresentationMode?.("picture-in-picture")) {
      v.webkitSetPresentationMode?.("picture-in-picture");
      checkFloated(v);
      return true;
    }
    if (document.pictureInPictureEnabled) {
      void v.requestPictureInPicture().catch(tellCantFloat);
      return true;
    }
  } catch {
    /* the phone said no */
  }
  tellCantFloat();
  return false;
}

/** Keeps the floating video fed with the current speaker while on stage, ready for iOS's automatic PiP. */
export function useAutoFloat(meeting: MeetingLike | null, on: boolean) {
  useEffect(() => {
    if (!meeting || !on || !canFloatVideo()) return;
    const v = ensureVideo();
    const feed = () => void feedVideo(v, meeting);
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
