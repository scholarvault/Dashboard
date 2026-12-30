type Entry={
 id:string;status:string;updatedAt:string;createdAt:string;sourcePublishedAt?:string|null;
 title:string;source:string;category:string;region:string;intro:string;points:string[];url:string;
};
export function shortlist<T extends Entry>(items:T[],now:number){
 const pool=items.filter(x=>{
   const age=now-Date.parse(x.sourcePublishedAt||x.createdAt);
   return (x.status==="pending"||x.status==="approved")&&age>=0&&age<7*86400000&&
    x.intro.trim()&&x.points.length&&x.url.startsWith("https://")&&x.category!=="Integrity";
 });
 const chosen:T[]=[];
 const seen=new Set<string>();
 while(chosen.length<6&&pool.length){
   const score=(x:T)=>(Date.parse(x.sourcePublishedAt||x.createdAt)-now)/86400000+
     (x.status==="approved"?2:0)-chosen.reduce((n,y)=>n+(x.source===y.source?5:0)+(x.category===y.category?2:0)+(x.region===y.region?1:0),0);
   pool.sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id));
   const item=pool.shift()!;
   const key=item.title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
   if(!key||seen.has(key))continue;
   seen.add(key);chosen.push(item);
 }
 return chosen;
}

export type Decision="approve"|"publish"|"schedule";
export async function reviewBatch<T extends Entry>(picked:T[],decision:Decision,start:string,
 send:(item:T,action:Decision,scheduledFor?:string)=>Promise<T>,now=Date.now()){
 if(!picked.length||picked.length>6||new Set(picked.map(x=>x.id)).size!==picked.length)throw Error("Select up to six different stories.");
 const first=new Date(start);
 if(decision==="schedule"&&!(first.getTime()>now))throw Error("Choose a future time.");
 const failed:string[]=[];
 let done=0;
 for(const [i,item] of picked.entries()){
   try{
     if(!["pending","approved"].includes(item.status))throw Error("Status changed.");
     const approved=item.status==="pending"?await send(item,"approve"):item;
     if(approved.id!==item.id||approved.status!=="approved"||!approved.updatedAt)throw Error("Refresh to confirm approval.");
     if(decision==="schedule"){
       const slot=new Date(first);
       slot.setDate(slot.getDate()+Math.floor(i/3));
       await send(approved,"schedule",slot.toISOString());
     }else if(decision==="publish")await send(approved,"publish");
     done++;
   }catch{failed.push(item.title);}
 }
 return {done,failed};
}
