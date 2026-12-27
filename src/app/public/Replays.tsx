import {useQuery} from "@tanstack/react-query";
import {useParams} from "@tanstack/react-router";
import {Video} from "lucide-react";

type Archive={name:string; recordings:{id:string;title:string;url:string|null}[]};
export function Replays(){
 const {slug}=useParams({strict:false}) as {slug:string};
 const archive=useQuery({queryKey:["public-replays",slug],queryFn:async()=>{
   const res=await fetch("/api/public/archives/replays/"+encodeURIComponent(slug));
   if(!res.ok)throw Error(res.status===404?"Conference not found":"Couldn’t load the archive.");
   return await res.json() as Archive;
 },retry:false});
 return <main className="min-h-dvh bg-paper px-4 py-8 text-ink">
 <div className="mx-auto max-w-4xl"><a href={"/c/"+encodeURIComponent(slug)} className="text-sm">← Conference page</a>
 <h1 className="mb-2 mt-8 text-3xl font-semibold">{archive.data?.name??"Session archive"}</h1>
 <p className="mb-6 text-ink-2">Virtual Stage · Session replays</p>
 {archive.isPending?<p role="status">Checking for published recordings…</p>:archive.error?<p role="alert">{archive.error.message} <button className="underline" onClick={()=>archive.refetch()}>Try again</button></p>:archive.data.recordings.length?
 archive.data.recordings.map(r=><article key={r.id} className="mb-5 rounded-2xl border border-line bg-surface p-4">
 <h2 className="mb-3 font-semibold">{r.title}</h2>{r.url?<video className="aspect-video w-full rounded-xl bg-black" preload="none" controls playsInline src={r.url} aria-label={r.title}/>:<p>Recording temporarily unavailable.</p>}</article>):
 <section className="rounded-2xl border border-line bg-surface px-6 py-12 text-center"><Video className="mx-auto mb-4"/><h2 className="text-lg font-semibold">No published recordings yet</h2><p className="mt-2 text-sm text-ink-2">Sessions will appear here when the organizers release them.</p></section>}</div></main>
}
