import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, PictureInPicture2 } from "lucide-react";
import { canFloatVideo, floatVideo, selectFloatTrack } from "./video-pip";

type Meeting = Parameters<typeof selectFloatTrack>[0];

/** Keep the stage visible above narrow-screen panels, even without OS-level PiP.
 * The stream borrows only video. Audio and track lifetime belong to RealtimeKit. */
export function PanelVideo({meeting}:{meeting:Meeting}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [small,setSmall] = useState(false);
  const [label,setLabel] = useState("");
  useEffect(()=>{
    const video = ref.current!;
    function follow(){
      const track=selectFloatTrack(meeting);
      if (!track) {video.srcObject=null;setLabel("");return;}
      const peers=[meeting.self,...meeting.participants.joined.toArray()];
      setLabel(peers.some(p=>p.screenShareTracks?.video?.id===track.id)?"Presentation":meeting.self.videoTrack?.id===track.id?"Your camera":"Live video");
      if(small){video.srcObject=null;return;}
      if((video.srcObject as MediaStream|null)?.getVideoTracks()[0]!==track)
        video.srcObject=new MediaStream([track]);
      if(video.paused)void video.play().catch(()=>{});
    }
    follow();
    const timer=window.setInterval(follow,1000);
    return ()=>{window.clearInterval(timer);video.srcObject=null;};
  },[meeting,small]);
  return <div data-stage-interactive hidden={!label} className="shrink-0 bg-black px-2 text-xs text-white">
    <div className="flex items-center gap-2">
      <button type="button" aria-expanded={!small} onClick={()=>setSmall(!small)} className="flex min-h-11 flex-1 items-center gap-2">
        {small?<ChevronDown className="size-4"/>:<ChevronUp className="size-4"/>}{label}
      </button>
      {!small&&canFloatVideo()&&<button type="button" className="inline-flex min-h-11 items-center gap-1.5" onClick={()=>floatVideo(meeting,ref.current)}>
        <PictureInPicture2 className="size-4"/>Float video
      </button>}
    </div>
    <video ref={ref} hidden={small} playsInline autoPlay muted className="h-[min(17dvh,148px)] w-full object-contain"/>
  </div>;
}
