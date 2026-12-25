import { useLayoutEffect, useRef } from "react";

/** The SDK transmits its normal (unmirrored) composite. The second local-only
 * canvas uses a pre-flipped background, so a CSS mirror flips the person but
 * restores the original photo orientation. No preview pixels are published. */
export function PhotoSelfPreview({ canvas }: { canvas?: HTMLCanvasElement | null }) {
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const parent=ref.current;
    if(!parent||!canvas)return;
    Object.assign(canvas.style,{display:"block",width:"100%",height:"100%",objectFit:"contain",transform:"scaleX(-1)",transformOrigin:"center"});
    parent.appendChild(canvas);
    return()=>{if(canvas.parentElement===parent)canvas.remove()};
  },[canvas]);
  if(!canvas)return null;
  return <div data-local-photo-preview ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[inherit]"/>;
}
