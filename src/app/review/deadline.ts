/** Compare instants before rounding. A missed deadline never rounds to zero. */
export function reviewDays(value?:string|null, now=Date.now()) {
  const due=Date.parse(value??"");
  if(!Number.isFinite(due))return null;
  if(due<=now)return -Math.max(1,Math.ceil((now-due)/86400000));
  return new Date(due).toDateString()===new Date(now).toDateString()?0:Math.ceil((due-now)/86400000);
}
