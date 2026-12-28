const clean=(s?:string)=>(s||"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu," ").trim();
type Paper={title?:string;abstract?:string};
export function matchReason(a:Paper,b:Paper){
 const t=clean(a.title),u=clean(b.title);
 if(t&&t===u)return "Same title";
 const x=clean(a.abstract),y=clean(b.abstract);
 if(x.length<50||y.length<50)return "";
 if(x===y)return "Same abstract";
 const words=new Set(x.split(" ")),other=new Set(y.split(" "));
 if(Math.min(words.size,other.size)<20)return "";
 const common=[...words].filter(w=>other.has(w)).length;
 return common/(words.size+other.size-common)>=0.85?"Similar abstract wording":"";
}
