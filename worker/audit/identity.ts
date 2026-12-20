/** A host can advertise many events. Preserve paths, case, edition parameters and hash routes. */
export function auditIdentity(raw:string,name?:string,date?:string) {
  try {
    const url=new URL(raw);
    if(!/^https?:$/.test(url.protocol)||url.username||url.password) return null;
    for(const key of [...url.searchParams.keys()]){
      if(/^(utm_.*|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return JSON.stringify([url.href,typeof name==="string"?name.trim().toLowerCase().replace(/\s+/g," ").slice(0,300):"",typeof date==="string"?date.slice(0,10):""]);
  } catch {return null}
}
