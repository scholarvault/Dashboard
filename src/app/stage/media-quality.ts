/** Request an ideal, not exact camera resolution. RealtimeKit's existing simulcast and
 * congestion control decide the transmitted layers; do not override codec or disable simulcast. */
export type CameraProfile={width:{ideal:number};height:{ideal:number};frameRate:{ideal:number}};
type DeviceHint={mobile:boolean;cores:number;memory?:number;saveData?:boolean;effectiveType?:string};
export function chooseCameraQuality(h:DeviceHint):CameraProfile {
  const constrained=h.saveData||h.effectiveType==='slow-2g'||h.effectiveType==='2g';
  const lowPower=(h.memory!==undefined&&h.memory<=2)||h.cores<=2;
  const modest=lowPower||h.effectiveType==='3g';
  const [w,height,fps]=constrained?[640,480,20]:h.mobile||modest?[1280,720,24]:[1920,1080,30];
  return {width:{ideal:w},height:{ideal:height},frameRate:{ideal:fps}};
}
export function deviceHints():DeviceHint {
  if(typeof navigator==='undefined')return {mobile:false,cores:4};
  const n=navigator as Navigator&{deviceMemory?:number;connection?:{saveData?:boolean;effectiveType?:string};userAgentData?:{mobile?:boolean}};
  return {mobile:n.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent)||(n.platform==='MacIntel'&&n.maxTouchPoints>1),cores:n.hardwareConcurrency||4,memory:n.deviceMemory,saveData:n.connection?.saveData,effectiveType:n.connection?.effectiveType};
}
export const cameraQuality=()=>chooseCameraQuality(deviceHints());
