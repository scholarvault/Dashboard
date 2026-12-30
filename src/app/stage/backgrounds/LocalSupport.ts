export function appleMobile(){
 return /iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
}
export function canUseLocalPortrait(){
 return appleMobile()&&typeof WebAssembly!=="undefined"&&typeof HTMLCanvasElement.prototype.captureStream==="function";
}
