import {createRoot} from "react-dom/client";
import {useState} from "react";
import {PDFDocument} from "pdf-lib";
import "../src/index.css";
import {RecordTalk} from "../src/app/stage/RecordTalk";
import {Workshop} from "../src/app/stage/Workshop";
import {Slides} from "../src/app/stage/Slides";
import VaultPdf from "../src/app/research/VaultPdf";
const roster=new Set();
const meeting={self:{id:"host",userId:"host"},participants:{joined:{toArray:()=>[{id:"speaker",userId:"speaker"}]},on:(_,fn)=>roster.add(fn),removeListener:(_,fn)=>roster.delete(fn)}};
const pdf=await PDFDocument.create();
pdf.addPage([620,820]).drawText("Clinical validation across three hospitals",{x:50,y:730,size:22});
pdf.addPage([620,820]).drawText("Study limitations",{x:50,y:730,size:22});
const bytes=new Uint8Array(await pdf.save()).buffer;
function Demo(){
 const [mode,change]=useState(location.hash.substring(1)),[board,set]=useState(null);
 const close=()=>change("");
 return <div className="mx-auto max-w-5xl p-3"><nav className="flex flex-wrap gap-4 text-sm"><b>Local preview</b><a href="/record-talk">Recorder</a><button onClick={()=>change("slides")}>Slides</button><button onClick={()=>change("workshop")}>Workshop</button><button onClick={()=>change("pdf")}>PDF editor</button></nav>
 <RecordTalk/>
 {mode==="slides"&&<Slides allowed close={close} send={async f=>{window.shown=f.size;return true}}/>}
 <Workshop meeting={meeting} stage={{board,ready:true,put:async(_,value)=>set(value)}} host open={mode==="workshop"} close={close}/>
 {mode==="pdf"&&<VaultPdf bytes={bytes} name="Sample study.pdf" close={close}/>}
 </div>
}
createRoot(document.getElementById("app")).render(location.search==="?speaker"?<RecordTalk/>:<Demo/>);