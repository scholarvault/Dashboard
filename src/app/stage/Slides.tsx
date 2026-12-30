import {useRef,useState} from "react";
import {ArrowUp,ArrowDown,Copy,Plus,Trash2,Play,Download} from "lucide-react";
import {ToolWindow} from "../ToolWindow";
type Slide={title:string;body:string;theme:number};
const themes=[["#102f36","#faf7ef","#78dece"],["#fff9ed","#2d251e","#92551f"],["#1b1735","#ffffff","#bfacff"]];
export function Slides({close,send,allowed}:{close:()=>void;send:(file:File)=>Promise<boolean>;allowed:boolean}){
 const [slides,update]=useState<Slide[]>([{title:"",body:"",theme:0}]),[i,go]=useState(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const pick=useRef<HTMLInputElement>(null);
 const s=slides[i],colors=themes[s.theme];
 function set(patch:Partial<Slide>){update(slides.map((x,j)=>i===j?{...x,...patch}:x))}
 function move(dir:number){const next=slides.slice();next.splice(i,1);next.splice(i+dir,0,s);update(next);go(i+dir)}
 function add(x:Slide){update([...slides.slice(0,i+1),x,...slides.slice(i+1)]);go(i+1)}
 function download(file:File){const a=document.createElement("a");a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
 async function render(live:boolean){
   if(busy)return;
   setBusy(true);setError("");
   try{
    const {jsPDF}=await import("jspdf");
    const pdf=new jsPDF({orientation:"landscape",unit:"pt",format:[960,540]});
    await document.fonts.ready;
    for(const [n,slide] of slides.entries()){
     if(!slide.title.trim())throw Error("Add a title to slide "+(n+1));
     const [bg,fg,accent]=themes[slide.theme];
     const c=document.createElement("canvas");c.width=1920;c.height=1080;
     const g=c.getContext("2d")!;g.scale(2,2);g.fillStyle=bg;g.fillRect(0,0,960,540);
     g.strokeStyle=accent;g.globalAlpha=.35;
     for(let r=60;r<370;r+=9){g.beginPath();g.arc(990,52,r,0,7);g.stroke()}
     g.globalAlpha=1;g.fillStyle=accent;g.font="bold 17px sans-serif";g.fillText("SCHOLARVAULT    /    VIRTUAL STAGE",56,62);
     g.fillText((n+1)+"    /    "+slides.length,56,497);g.fillStyle=fg;
     let y=134;
     function draw(text:string,font:string,height:number){
       g.font=font;
       for(const paragraph of text.split("\n")){
        let line="";
        for(const word of paragraph.split(" ")){
          if(g.measureText(word).width>815)throw Error("Shorten the long word on slide "+(n+1));
          if(g.measureText(line+" "+word).width>815){g.fillText(line,56,y);line="";y+=height}
          line+=(line?" ":"")+word;
        }
        if(y>450)throw Error("Too much text on slide "+(n+1)+". Split it into two slides.");
        g.fillText(line,56,y);y+=height;
       }
     }
     draw(slide.title,"bold 46px sans-serif",53);draw(slide.body,"26px sans-serif",35);
     if(n)pdf.addPage([960,540],"landscape");
     pdf.addImage(c.toDataURL("image/jpeg",.94),"JPEG",0,0,960,540);
    }
    const file=new File([pdf.output("blob")],"ScholarVault-slides.pdf",{type:"application/pdf"});
    if(!live)download(file);
    else if(await send(file))close();else setError("Could not present. Check your host permissions and try again.");
   }catch(e){setError(e instanceof Error?e.message:"Unable to prepare the slides.")}
   finally{setBusy(false)}
 }
 return <ToolWindow title="Create slides" caption="Virtual Stage · Private until presented" close={()=>{if(!busy&&confirm("Close the editor? Save the draft first to keep editing later."))close()}}>
   <nav><button onClick={()=>pick.current?.click()}>Open draft</button>
    <input ref={pick} type="file" hidden style={{display:"none"}} accept=".json" onChange={async e=>{
     const f=e.target.files?.[0];e.target.value="";if(!f)return;
     try{if(f.size>100000)throw Error();const a=JSON.parse(await f.text());
       if(!Array.isArray(a)||!a.length||a.length>24||a.some(x=>typeof x?.title!=="string"||x.title.length>100||typeof x?.body!=="string"||x.body.length>500||![0,1,2].includes(x.theme)))throw Error();
       if(slides.some(t=>t.title||t.body)&&!confirm("Replace this draft?"))return;
       update(a);go(0);setError("");
     }catch{setError("Choose a ScholarVault slide draft.")}
    }}/>
    <button onClick={()=>download(new File([JSON.stringify(slides)],"talk.json",{type:"application/json"}))}>Save draft</button>
    <button disabled={slides.length>=24} onClick={()=>add({title:"",body:"",theme:s.theme})}><Plus size={16}/>Slide</button>
    <button disabled={slides.length>=24} onClick={()=>add({...s})}><Copy size={16}/>Duplicate</button>
    <button aria-label="Move up" disabled={!i} onClick={()=>move(-1)}><ArrowUp size={16}/></button>
    <button aria-label="Move down" disabled={i===slides.length-1} onClick={()=>move(1)}><ArrowDown size={16}/></button>
    <button aria-label="Remove slide" disabled={slides.length===1} onClick={()=>{update(slides.filter((_,j)=>j!==i));go(Math.max(0,i-1))}}><Trash2 size={16}/></button>
   </nav>
   <main className="flex flex-col gap-4 sm:flex-row">
    <div className="flex shrink-0 gap-2 overflow-auto sm:w-40 sm:flex-col">{slides.map((x,j)=><button key={j} aria-pressed={i===j} onClick={()=>go(j)}><span className="truncate">{j+1} · {x.title||"Untitled"}</span></button>)}</div>
    <div className="grid min-w-0 flex-1 content-start gap-4 lg:grid-cols-[minmax(0,1fr)_230px]">
     <div className="flex aspect-video self-start flex-col justify-center gap-3 overflow-auto rounded-2xl p-[6%] [overflow-wrap:anywhere]" style={{background:"repeating-radial-gradient(circle at 104% 6%,transparent 0 6px,"+colors[2]+"30 6px 7px,transparent 7px 10px) right top / 40% 100% no-repeat, "+colors[0],color:colors[1]}}>
       <div className="text-xs tracking-widest" style={{color:colors[2]}}>SCHOLARVAULT　 /　 {i+1}</div>
       <b className="text-xl sm:text-2xl">{s.title||"Your research question"}</b><p className="whitespace-pre-line">{s.body}</p>
     </div>
     <div className="flex min-w-0 flex-col gap-3">
     <b>Slide design</b>
     <div className="flex flex-wrap gap-2">{["Marine","Linen","Iris"].map((x,j)=><button key={x} aria-pressed={j===s.theme} onClick={()=>set({theme:j})}>{x}</button>)}</div>
     <small>Heading</small><input aria-label="Slide title" className="w-full" value={s.title} maxLength={100} placeholder="Slide title" onChange={e=>set({title:e.target.value})}/>
     <small>Content</small><textarea aria-label="Slide text" rows={4} className="w-full" value={s.body} maxLength={500} placeholder="Key points or findings" onChange={e=>set({body:e.target.value})}/>
    </div>
    </div>
   </main>
   {error&&<p role="alert">{error}</p>}
   <footer><small className="mr-auto">{allowed?"Save the draft before going live.":"The host must allow presenting first."}</small>
    <button disabled={busy} onClick={()=>void render(false)}><Download size={16}/>PDF</button>
    <button className="primary" disabled={!allowed||busy} onClick={()=>{if(confirm("Present these slides to everyone in the room?"))void render(true)}}><Play size={16}/>Present</button>
   </footer>
 </ToolWindow>
}
