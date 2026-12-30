import {useEffect,useRef,useState} from "react";
import type {useRealtimeKitClient} from "@cloudflare/realtimekit-react";
import {ToolWindow} from "../ToolWindow";
import type {StageStore} from "./host/HostPanel";
import type {Board} from "./host/room-policy";
import {PenLine,Lock,Lightbulb,Vote} from "lucide-react";
type Meeting=NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Props={meeting:Meeting;stage:StageStore;host:boolean;open:boolean;close:()=>void};
type Input={round:string;note?:string;vote?:number};
const actions="sv-workshop-input";
export function Workshop({meeting,stage,host,open,close}:Props){
 const board=stage.board;
 const [ending,setEnding]=useState(false);
 useEffect(()=>setEnding(false),[open,board?.round]);
 const [prompt,question]=useState("What should we investigate next?");
 const [text,edit]=useState("");
 const [status,notify]=useState("");
 const [pending,wait]=useState(false);
 const [drawing,draw]=useState(false),[line,stroke]=useState("");
 const owner=host&&board?.owner===meeting.self.id;
 const ledger=useRef({authors:new Set<string>(),votes:new Set<string>()});
 const queue=useRef<Promise<void>>(Promise.resolve());
 const latest=useRef({board,stage,host,meeting});
 useEffect(()=>{latest.current={board,stage,host,meeting}},[board,stage,host,meeting]);
 useEffect(()=>{ledger.current={authors:new Set(),votes:new Set()};edit("");notify("");draw(false);stroke("")},[board?.round,meeting]);
 useEffect(()=>{notify("")},[board?.phase]);
 function receive(id:string,input:Input){
   queue.current=queue.current.then(async()=>{
     const state=latest.current,b=state.board;
     if(!state.host||state.meeting!==meeting||!b||b.owner!==meeting.self.id||b.round!==input.round)return;
     const peer=id===meeting.self.id?meeting.self:meeting.participants.joined.toArray().find(p=>p.id===id);
     if(!peer)return;
     const key=peer.userId||id;
     const {authors,votes}=ledger.current;
     let notes=b.notes;
     if(b.phase==="collect"&&typeof input.note==="string"&&input.note.trim()&&input.note.length<=120&&notes.length<16&&!authors.has(key)){
       authors.add(key);notes=[...notes,{text:input.note.trim(),votes:0}];
     }else if(b.phase==="vote"&&Number.isInteger(input.vote)&&notes[input.vote!]&&!votes.has(key)){
       votes.add(key);notes=notes.map((note,i)=>i===input.vote?{...note,votes:note.votes+1}:note);
     }else return;
     const next={...b,notes};
     latest.current={...state,board:next};
     await state.stage.put("board",next);
   }).catch(()=>notify("The board could not sync. Check the room connection."));
 }
 useEffect(()=>{
   if(!owner)return;
   function onMessage(e:{type:string;payload:unknown;peerId:string}){
     if(e.type===actions&&e.payload&&typeof e.payload==="object")receive(e.peerId,e.payload as Input);
   }
   meeting.participants.on("broadcastedMessage",onMessage);
   return()=>{meeting.participants.removeListener("broadcastedMessage",onMessage)};
   // The queue reads current policy and phase when it processes each message.
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[meeting,owner]);
 async function change(next:Board|null){
   if(!host||pending)return;
   wait(true);
   try{
   await queue.current;
   const current=latest.current.board;
   if(next&&current&&next.round===current.round)next={...next,notes:current.notes};
   latest.current={...latest.current,board:next};
   await stage.put("board",next);
   }catch{notify("The board could not sync. Please try again.")}finally{wait(false);setEnding(false)}
 }
 async function submit(input:Input){
   if(pending)return;
   wait(true);
   try{
     if(owner){receive(meeting.self.id,input);await queue.current}
     else await meeting.participants.broadcastMessage(actions,input);
     notify(input.note?"Idea sent · one per round":"Vote sent · one per round");
   }catch{notify("Could not send. Check your connection.")}
   finally{wait(false)}
 }
 if(!open||(!host&&!board))return null;
 const point=(e:React.PointerEvent<SVGSVGElement>)=>{
   const r=e.currentTarget.getBoundingClientRect();
   return Math.round(Math.max(0,Math.min(1000,(e.clientX-r.left)*1000/r.width)))+","+Math.round(Math.max(0,Math.min(300,(e.clientY-r.top)*300/r.height)));
 };
 return <ToolWindow workshop title={board?.prompt||"Run a workshop"} caption={board?"Shared board · "+board.phase:"Host controls · Closed to participants"} close={close}>
 {!board?<main><div className="mx-auto mt-8 grid max-w-md gap-4 rounded-2xl bg-surface p-6">
   <Lightbulb className="text-brand"/><h3 className="text-xl font-semibold">Start with a question</h3>
   <input aria-label="Workshop question" maxLength={100} value={prompt} onChange={e=>question(e.target.value)}/>
   <p>Collect up to 16 ideas. Open voting when everyone is ready, then lock the results. This board is visible to the room and clears when closed.</p>
   <button className="primary" disabled={!stage.ready||pending||!prompt.trim()} onClick={()=>void change({round:crypto.randomUUID(),prompt:prompt.trim(),owner:meeting.self.id,phase:"collect",notes:[],ink:[]})}>Open board for everyone</button>
 </div></main>:<>
 {owner&&<nav>
  <button disabled={pending||board.phase!=="collect"||!board.notes.length} onClick={()=>void change({...board,phase:"vote"})}><Vote size={16}/>Start voting</button>
  <button disabled={pending||board.phase==="locked"} onClick={()=>void change({...board,phase:"locked"})}><Lock size={16}/>Lock results</button>
  <button aria-pressed={drawing} disabled={board.phase==="locked"} onClick={()=>draw(!drawing)}><PenLine size={16}/>Sketch</button>
  <button disabled={!board.ink.length||board.phase==="locked"} onClick={()=>void change({...board,ink:board.ink.slice(0,-1)})}>Undo stroke</button>
 </nav>}
 <main>
   {(drawing||board.ink.length>0)&&<svg className="mb-4 w-full rounded-2xl bg-white" style={{touchAction:owner&&drawing?"none":"auto",cursor:owner&&drawing?"crosshair":"auto"}} viewBox="0 0 1000 300"
    onPointerDown={e=>{if(e.isPrimary&&drawing&&owner&&!pending&&board.ink.length<10&&board.phase!=="locked"){e.currentTarget.setPointerCapture(e.pointerId);stroke(point(e))}}}
    onPointerMove={e=>{if(line&&line.length<310&&e.isPrimary)stroke(line+" "+point(e))}}
    onPointerCancel={()=>stroke("")}
    onPointerUp={e=>{if(line&&e.isPrimary&&owner&&board.phase!=="locked")void change({...board,ink:[...board.ink,line]});stroke("")}}>
    {[...board.ink,line].map((l,i)=><polyline key={i} points={l} stroke="#246483" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>)}
   </svg>}
   {owner&&drawing&&<small>Host sketch · {board.ink.length} of 10 strokes</small>}
   <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {board.notes.map((note,i)=><div key={i} className="flex min-h-36 flex-col items-start justify-between gap-3 rounded-2xl p-4 text-[#2c2925]" style={{background:["#ffecb8","#cce8de","#e3dcf3","#f8d9ce"][i%4]}}>
     <b className="text-lg leading-snug [overflow-wrap:anywhere]">{note.text}</b>
     {board.phase==="vote"?<button className="text-ink" disabled={pending||status.startsWith("Vote sent")} onClick={()=>void submit({round:board.round,vote:i})}>Vote · {note.votes}</button>:<span>{board.phase==="locked"?note.votes+" votes":"Idea "+(i+1)}</span>}
    </div>)}
   </div>
   {!board.notes.length&&<p className="py-10 text-center text-ink-2">The first idea will appear here.</p>}
 </main>
 <footer>
   {board.phase==="collect"&&board.notes.length<16&&<><input placeholder="Share one idea with everyone" aria-label="Idea" className="min-w-0 flex-1" value={text} maxLength={120} onChange={e=>edit(e.target.value)}/>
   <button className="primary" disabled={!text.trim()||pending||status.startsWith("Idea sent")} onClick={()=>void submit({round:board.round,note:text})}>Post idea</button></>}
   <small role="status">{status||board.notes.length+" / 16 ideas"}</small>
   {host&&(ending?<div role="group" aria-label="Clear the board for everyone?" className="flex flex-wrap items-center gap-2">
    <span>Clear the board for everyone?</span>
    <button disabled={pending} onClick={()=>setEnding(false)}>Cancel</button>
    <button disabled={pending} className="primary" onClick={()=>void change(null)}>{pending?"Closing…":"Confirm end"}</button>
   </div>:<button disabled={pending} onClick={()=>setEnding(true)}>End board</button>)}
 </footer></>}
 {stage.error&&<p role="alert">{stage.error}</p>}
 </ToolWindow>
}
