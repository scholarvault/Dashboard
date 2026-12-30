/** Native video picture-in-picture for browsers where the SDK's canvas window is not suitable.
 * Never use browser-specific PiP APIs without feature detection. A tap must reach the API
 * synchronously; prepare the video ahead of time and prefer a visible, playing SDK video.
 */
import { useEffect } from 'react';
import { toast } from '@/components/hairline/toast-stack';

type Emitter={on?:(event:string,fn:()=>void)=>void;removeListener?:(event:string,fn:()=>void)=>void};
type Peer=Emitter&{id?:string;videoEnabled?:boolean;videoTrack?:MediaStreamTrack|null;screenShareEnabled?:boolean;screenShareTracks?:{video?:MediaStreamTrack|null}};
type MeetingLike={self:Peer;participants:Emitter&{joined:Emitter&{toArray:()=>Peer[]};active?:Emitter&{toArray:()=>Peer[]};lastActiveSpeaker?:string}};
type SafariVideo=HTMLVideoElement&{webkitSupportsPresentationMode?:(mode:string)=>boolean;webkitSetPresentationMode?:(mode:string)=>void;webkitPresentationMode?:string;autoPictureInPicture?:boolean};
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
export function preferNativeVideoPip(){if(typeof navigator==='undefined')return false;return /iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||(/Safari/i.test(navigator.userAgent)&&!/Chromium|Chrome|Edg|OPR|Firefox/i.test(navigator.userAgent));}
function nativeWebKit(v:SafariVideo){return typeof v.webkitSetPresentationMode==='function'&&typeof v.webkitSupportsPresentationMode==='function';}
export function canFloatVideo(){if(typeof document==='undefined')return false;const v=document.createElement('video') as SafariVideo;return Boolean((document.pictureInPictureEnabled!==false&&typeof v.requestPictureInPicture==='function')||nativeWebKit(v));}
const live=(track?:MediaStreamTrack|null):track is MediaStreamTrack=>Boolean(track&&track.kind==='video'&&track.readyState==='live'&&track.enabled&&!track.muted);
/** Prefer the currently shown presentation, then a remote active speaker/camera, then self. */
export function selectFloatTrack(meeting:MeetingLike,preferred?:MediaStreamTrack|null){
  const joined=meeting.participants.joined.toArray(),active=meeting.participants.active?.toArray()??joined;
  const remote=[...active,...joined].filter((p,i,all)=>p!==meeting.self&&(!p.id||p.id!==meeting.self.id)&&all.findIndex(q=>q===p||!!p.id&&q.id===p.id)===i);
  const shares=[...remote,meeting.self].filter(p=>p.screenShareEnabled).map(p=>p.screenShareTracks?.video).filter(live);
  const speaking=remote.find(p=>p.id===meeting.participants.lastActiveSpeaker&&p.videoEnabled&&live(p.videoTrack));
  const cameras=[speaking,...remote,meeting.self].filter(p=>p?.videoEnabled).map(p=>p?.videoTrack).filter(live);
  const all=[...shares,...cameras];
  if(live(preferred)&&all.some(t=>t.id===preferred.id))return preferred;
  return all[0]??null;
}
const trackOf=(v:HTMLVideoElement)=>v.srcObject instanceof MediaStream?v.srcObject.getVideoTracks().find(live)??null:null;
function stageVideos(){
  const list:SafariVideo[]=[];
  const scope=document.querySelector('[data-stage-usable]');
  if(!scope)return list;
  for(const e of scope.querySelectorAll('rtk-screenshare-view,rtk-participant-tile')){
    const v=e.shadowRoot?.querySelector('video') as SafariVideo|null;
    if(v&&trackOf(v)&&v.getClientRects().length&&v.getBoundingClientRect().width>1)list.push(v);
  }
  return list;
}
const ready=(v:SafariVideo)=>Boolean(trackOf(v)&&v.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA&&v.videoWidth>0&&v.videoHeight>0&&!v.disablePictureInPicture);
const pipActive=(v:SafariVideo)=>v.webkitPresentationMode==='picture-in-picture'||document.pictureInPictureElement===v||(v.getRootNode() as ShadowRoot).pictureInPictureElement===v;
let mirror:SafariVideo|null=null, current:SafariVideo|null=null, owner:MeetingLike|null=null, failedTimer:number|undefined;
function clearCheck(){if(failedTimer!==undefined){window.clearTimeout(failedTimer);failedTimer=undefined;}}
function tell(reason:'unsupported'|'no-video'|'waiting'|'denied'){
  const description=reason==='unsupported'?'This browser does not expose a supported floating video window.':reason==='no-video'?'There is no live camera or presentation to float. Wait for a participant to turn video on or share a presentation.':reason==='waiting'?'The video is still getting ready. Tap Float the call again in a moment.':standalone()&&preferNativeVideoPip()?'iOS did not open a floating window. Open Participants to keep video in view here, or try joining in Safari.':'Your browser did not open a floating video window. If available, try its video controls or open the call in Safari on iPhone.';
  toast.info(reason==='no-video'?'No live video to float':reason==='waiting'?'Video is getting ready':reason==='unsupported'?'Floating video unavailable':'Floating window did not open',{description});
}
let attempt=0;
let alternate=false;
let detach=()=>{};
function resetPlayer(){
  ++attempt;
  clearCheck();
  detach();
  detach=()=>{};
  current=null;
}
function observePlayer(v:SafariVideo){
  resetPlayer();
  current=v;
  const id=attempt;
  const entered=()=>{if(id===attempt)clearCheck()};
  const left=()=>{
    if(id!==attempt)return;
    resetPlayer();
    if(v===mirror){
      releaseMirror();
      const meeting=owner;
      window.setTimeout(()=>{if(meeting&&owner===meeting&&!document.hidden&&!current)prepare(meeting)},0);
    }
  };
  const changed=()=>{if(v.webkitPresentationMode==="picture-in-picture")entered();else left()};
  v.addEventListener("enterpictureinpicture",entered);
  v.addEventListener("leavepictureinpicture",left);
  v.addEventListener("webkitpresentationmodechanged",changed);
  detach=()=>{
    v.removeEventListener("enterpictureinpicture",entered);
    v.removeEventListener("leavepictureinpicture",left);
    v.removeEventListener("webkitpresentationmodechanged",changed);
  };
  const denied=()=>{
    if(id!==attempt||pipActive(v))return;
    alternate=!alternate;
    resetPlayer();
    if(owner&&!document.hidden)prepare(owner);
    if(!document.hidden)tell("denied");
  };
  // Only the legacy method lacks a promise. Never report a failure merely
  // because the page was suspended during the transition to the Home Screen.
  const legacy=()=>{if(id===attempt&&!pipActive(v))failedTimer=window.setTimeout(()=>{
    if(id!==attempt)return;
    if(pipActive(v))entered();
    else if(document.hidden)resetPlayer();
    else denied();
  },4000)};
  return {entered,denied,legacy};
}
function ensureMirror(){if(mirror)return mirror;const v=document.createElement('video') as SafariVideo;v.playsInline=true;v.muted=true;v.autoplay=true;v.setAttribute('playsinline','');v.setAttribute('autopictureinpicture','');v.autoPictureInPicture=true;v.setAttribute('aria-hidden','true');v.dataset.stagePipSource='standby';
  // Keep the inline player attached even when a gallery tile unmounts.
  Object.assign(v.style,{position:'fixed',width:'2px',height:'2px',opacity:'1',pointerEvents:'none',bottom:'0',left:'0',zIndex:'0',objectFit:'contain'});document.body.append(v);mirror=v;return v;}
function releaseMirror(){if(!mirror)return;mirror.pause();mirror.srcObject=null;mirror.remove();mirror=null;}
function prepare(meeting:MeetingLike,preferred?:SafariVideo|null){
  if(owner&&owner!==meeting)return null;owner=meeting;
  const videos=stageVideos(),main=document.querySelector('[data-present-frame] rtk-screenshare-view');
  const mainVideo=main?.shadowRoot?.querySelector('video')??null;
  // Keep a single player mounted across tile remounts and speaker changes.
  // iOS may temporarily mute a camera when the call goes into the background.
  const attached=mirror?.srcObject instanceof MediaStream?mirror.srcObject.getVideoTracks()[0]:null;
  const floating=mirror&&(pipActive(mirror)||(current===mirror&&failedTimer!==undefined));
  const held=attached?.readyState==='live'&&attached.enabled&&
    [meeting.self,...meeting.participants.joined.toArray()].some(p=>
      (p.videoEnabled&&p.videoTrack===attached)||(p.screenShareEnabled&&p.screenShareTracks?.video===attached));
  if(!preferred&&document.hidden&&held&&mirror&&!selectFloatTrack(meeting))return mirror;
  const selected=selectFloatTrack(meeting,preferred?trackOf(preferred):mainVideo?trackOf(mainVideo):floating?attached:null);
  if(!selected){if(mirror?.srcObject)mirror.srcObject=null;return null;}
  const actual=videos.find(x=>trackOf(x)?.id===selected.id&&ready(x));
  // Keep the existing PiP mirror alive only if the browser is actually using it.
  if(actual&&!actual.paused&&preferNativeVideoPip()&&!floating&&!alternate&&meeting.participants.joined.toArray().length===0){
    if(mirror)releaseMirror();
    return actual;
  }
  if(actual&&!preferNativeVideoPip()&&!floating){releaseMirror();return actual;}
  const v=ensureMirror();if(attached!==selected)v.srcObject=new MediaStream([selected]);if(v.paused)void v.play().catch(()=>{});
  return ready(v)?v:preferNativeVideoPip()?null:actual??null;
}
/** Keep the request inside the tap handler so WebKit retains user activation. */
export function floatVideo(meeting:MeetingLike,visible?:SafariVideo|null):boolean{
  if(!canFloatVideo()){tell('unsupported');return false;}
  if(current&&pipActive(current)){
    try{
      if(current.webkitPresentationMode==='picture-in-picture')current.webkitSetPresentationMode?.('inline');
      else void document.exitPictureInPicture().catch(()=>tell('denied'));
      return true;
    }catch{resetPlayer();tell('denied');return false;}
  }
  const v=visible&&ready(visible)&&!visible.paused?visible:prepare(meeting,visible);
  if(!v){tell(selectFloatTrack(meeting)?'waiting':'no-video');return false;}
  if(v.paused){void v.play().catch(()=>{});tell("waiting");return false;}
  const state=observePlayer(v);
  try{
    const legacy=nativeWebKit(v)&&v.webkitSupportsPresentationMode?.('picture-in-picture');
    if(alternate&&legacy){
      v.webkitSetPresentationMode!('picture-in-picture');
      state.legacy();
      return true;
    }
    if(document.pictureInPictureEnabled!==false&&typeof v.requestPictureInPicture==='function'){
      try{
        void v.requestPictureInPicture().then(state.entered,state.denied);
        return true;
      }catch{if(!legacy)throw Error("Unavailable")}
    }
    if(legacy){
      v.webkitSetPresentationMode!('picture-in-picture');
      state.legacy();
      return true;
    }
  }catch{state.denied();return false;}
  state.denied();return false;
}
/** Keep a ready video track without duplicating call audio or stopping the SDK-owned tracks. */
export function useAutoFloat(meeting:MeetingLike|null,on:boolean,prewarm=true){
  useEffect(()=>{if(!meeting||!on||!canFloatVideo())return;owner=meeting;
    const active=()=>prewarm||!!mirror||!!current&&pipActive(current);
    let queued:number|undefined;const feed=()=>{if(active())void prepare(meeting);};
    const schedule=()=>{if(queued!==undefined)window.clearTimeout(queued);queued=window.setTimeout(feed,180);};
    const events:[Emitter|undefined,string[]][]=[[meeting.self,['screenShareUpdate','videoUpdate']],[meeting.participants,['activeSpeaker','viewModeChanged','pageChanged']],[meeting.participants.joined,['participantJoined','participantLeft','screenShareUpdate','videoUpdate']],[meeting.participants.active,['participantsUpdate','screenShareUpdate','videoUpdate']]];
    for(const [emitter,names] of events)for(const name of names)emitter?.on?.(name,schedule);
    if(prewarm)feed();
    const resume=()=>{if(!document.hidden&&current&&!pipActive(current))resetPlayer();feed()};
    window.addEventListener('pageshow',resume);
    const timer=window.setInterval(feed,2500);document.addEventListener('visibilitychange',resume);
    return()=>{window.removeEventListener('pageshow',resume);window.clearInterval(timer);if(queued!==undefined)window.clearTimeout(queued);document.removeEventListener('visibilitychange',resume);for(const [emitter,names] of events)for(const name of names)emitter?.removeListener?.(name,schedule);if(owner!==meeting)return;clearCheck();if(current&&pipActive(current)){try{if(current.webkitPresentationMode==='picture-in-picture')current.webkitSetPresentationMode?.('inline');else void document.exitPictureInPicture().catch(()=>{});}catch{/* browser owns window */}}resetPlayer();alternate=false;releaseMirror();owner=null;};
  },[meeting,on,prewarm]);
}