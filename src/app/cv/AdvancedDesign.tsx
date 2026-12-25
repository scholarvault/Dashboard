import { useRef, useState } from "react";
import { ChevronDown, RotateCcw, Undo2, Plus, ArrowUp, ArrowDown, Link2, Eye } from "lucide-react";
import { Slider } from "@/components/hairline/slider";
import { ColorPicker } from "@/components/hairline/color-picker";
import { SortableList } from "@/components/hairline/sortable-list";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { RichText } from "@/components/doc/rich-text";
import { Card } from "@/components/doc/bits";
import { ACCENTS, cvMarginMm, isCustomSection, safeCvLink, sectionContent, sectionTitle, updateVersion, type Item, type Look, type SectionKey, type SectionStyle, type Version } from "./cv";

const input="w-full min-w-0 rounded-lg border border-line bg-paper px-3 py-2 text-base text-ink sm:text-sm";
const snapshot=(v:Version) => ({look:v.look, order:v.order, pageBreaks:v.pageBreaks, sectionStyles:v.sectionStyles,customSections:v.customSections,entryLinks:v.entryLinks});
type Snapshot=ReturnType<typeof snapshot>;
const label=(key:SectionKey,v:Version)=>sectionTitle(v,key);
const pageSections=(ids:string[],v:Version,items:Item[])=>[...new Set(ids.flatMap(id=>{if(id.startsWith("h-"))return [id.slice(2) as SectionKey]; if(id==="summary")return ["summary" as SectionKey]; if(id==="i-languages")return ["languages" as SectionKey]; if(id==="i-extra")return ["skills" as SectionKey]; if(id.startsWith("custom-"))return [id as SectionKey]; const item=items.find(i=>"i-"+i.id===id);return item?[item.section]:[];}))].filter(k=>v.order.includes(k));

export function AdvancedDesign({v,items,pages,onPreview}:{v:Version;items:Item[];pages:string[][];onPreview:()=>void}) {
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<SectionKey>("summary");
  const [itemId,setItemId]=useState("");
  const [history,setHistory]=useState<Snapshot[]>([]);
  const last=useRef({key:"",at:0});
  const current=useRef(v); current.current=v;
  const change=(patch:Partial<Version>,key="")=>{
    const now=Date.now();
    if(!key || last.current.key!==key || now-last.current.at>800) setHistory(h=>[...h.slice(-29),snapshot(current.current)]);
    last.current={key,at:now};
    updateVersion(v.id,patch);
  };
  const look=(patch:Partial<Look>,key="")=>change({look:{...current.current.look,...patch}},key);
  const section=v.order.includes(selected)?selected:v.order[0]??"summary";
  const style=v.sectionStyles?.[section]??{};
  const setStyle=(patch:Partial<SectionStyle>)=>change({sectionStyles:{...v.sectionStyles,[section]:{...style,...patch}}},"style-"+section+Object.keys(patch).join());
  const slider=(title:string,field:keyof Look,value:number,min:number,max:number,step:number,unit:string)=>{
    const format=(n:number)=>Number(n.toFixed(2))+unit;
    return <div key={field}><div className="mb-1 flex justify-between text-xs"><span>{title}</span><span className="num text-ink-2">{format(value)}</span></div><Slider label={title} value={value} min={min} max={max} step={step} format={format} onValueChange={([n])=>look({[field]:n},String(field))}/></div>;
  };
  const toggleBreak=(k:SectionKey)=>change({pageBreaks:v.pageBreaks?.includes(k)?v.pageBreaks.filter(x=>x!==k):[...(v.pageBreaks??[]),k]});
  const move=(k:SectionKey,delta:number)=>{const order=[...v.order],i=order.indexOf(k),j=i+delta;if(j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];change({order});};
  const customAdd=()=>{const k=`custom-${crypto.randomUUID()}` as SectionKey;change({order:[...v.order,k],customSections:{...v.customSections,[k]:""},sectionStyles:{...v.sectionStyles,[k]:{title:"Custom section"}}});setSelected(k);};
  const shown=items.filter(i=>v.order.includes(i.section)&&!v.hidden.includes(i.section)&&!v.off.includes(i.id));
  const linkItem=shown.find(i=>i.id===itemId)??shown[0];
  const link=linkItem?v.entryLinks?.[linkItem.id]??"":"";
  return <Card title="Advanced Design" aside={<Button size="xs" variant="ghost" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Collapse":"Customize"} <ChevronDown className={open?"rotate-180":""}/></Button>}>
    {!open?<p className="text-xs text-ink-2">Fine-tune page layout, spacing, colours and links.</p>:<div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="2xl:hidden" onClick={onPreview}><Eye/>Preview CV</Button>
        <Button variant="outline" size="sm" disabled={!history.length} onClick={()=>{const old=history.at(-1);if(old){updateVersion(v.id,old);setHistory(h=>h.slice(0,-1));last.current={key:"",at:0};}}}><Undo2/>Undo change</Button>
        <Button variant="ghost" size="sm" onClick={()=>{const {look:l}=v;change({look:{...l,lineHeight:undefined,letterSpacing:undefined,wordSpacing:undefined,paragraphSpacing:undefined,sectionSpacing:undefined,marginMm:undefined}})}}><RotateCcw/>Reset spacing</Button>
      </div>
      <section className="space-y-3 rounded-xl border border-line p-3">
        <div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Page arrangement</h3><p className="text-xs text-ink-2">Measured from your live A4 preview.</p></div><Button variant="outline" size="xs" disabled={!v.pageBreaks?.length} onClick={()=>change({pageBreaks:[]})}>Auto flow</Button></div>
        <div className="grid grid-cols-2 gap-2">
          {pages.map((ids,n)=><div key={n} className="min-w-0 rounded-lg border border-line bg-sunken p-2"><span className="text-xs font-medium">Page {n+1}</span><div className="mt-1 min-h-12 rounded border border-line bg-white p-2 text-[10px] text-[#333]">{pageSections(ids,v,items).map(k=><div key={k} className="truncate border-b border-[#eee] py-1">{label(k,v)}</div>)}{!pageSections(ids,v,items).length&&<div className="text-[#666]">Header / overview</div>}</div></div>)}
        </div>
        <p className="text-xs text-ink-2">Drag to reorder sections or use the arrows. Start a section on a fresh page only when needed; Auto flow removes manual breaks.</p>
        <SortableList label="Page section order" items={v.order.map(id=>({id}))} getLabel={r=>label(r.id as SectionKey,v)} onReorder={rows=>change({order:rows.map(x=>x.id as SectionKey)})} renderItem={r=>{const k=r.id as SectionKey;const index=v.order.indexOf(k);const page=pages.findIndex(ids=>ids.includes("h-"+k));return <div className="min-w-0 flex-1 space-y-1 py-1"><div className="flex items-center gap-1"><span className="flex-1 truncate text-xs font-medium">{label(k,v)}</span>{page>=0&&<span className="text-[10px] text-ink-3">P{page+1}</span>}<button type="button" className="grid size-7 place-items-center rounded hover:bg-sunken disabled:opacity-35" aria-label={"Move "+label(k,v)+" earlier"} disabled={index===0} onClick={()=>move(k,-1)}><ArrowUp size={13}/></button><button type="button" className="grid size-7 place-items-center rounded hover:bg-sunken disabled:opacity-35" aria-label={"Move "+label(k,v)+" later"} disabled={index===v.order.length-1} onClick={()=>move(k,1)}><ArrowDown size={13}/></button></div><label className="flex items-center gap-2 text-[11px] text-ink-2"><input type="checkbox" disabled={index===0} checked={v.pageBreaks?.includes(k)??false} onChange={()=>toggleBreak(k)}/>Start on new page</label></div>;}}/>
      </section>
      <section className="space-y-4 rounded-xl border border-line p-3"><h3 className="text-sm font-semibold">Typography & spacing</h3>
        {slider("Line height","lineHeight",v.look.lineHeight??1.42,1,2,.05,"×")}
        {slider("Letter spacing","letterSpacing",v.look.letterSpacing??0,0,1,.1," px")}
        {slider("Word spacing","wordSpacing",v.look.wordSpacing??0,0,5,.25," px")}
        {slider("Paragraph spacing","paragraphSpacing",v.look.paragraphSpacing??4,0,16,1," px")}
        {slider("Section spacing","sectionSpacing",v.look.sectionSpacing??(v.look.density==="airy"?1.3:v.look.density==="tight"?.7:1),.5,2,.1,"×")}
        {slider("Page margins","marginMm",cvMarginMm(v),10,28,1," mm")}
      </section>
      <section className="space-y-3 rounded-xl border border-line p-3"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Section styling</h3><Button variant="outline" size="xs" disabled={v.order.length>=30} onClick={customAdd}><Plus/>Custom section</Button></div>
        <label className="block text-xs">Section<select aria-label="Section" className={input} value={section} onChange={e=>setSelected(e.target.value as SectionKey)}>{v.order.map(k=><option key={k} value={k}>{label(k,v)}</option>)}</select></label>
        <label className="block text-xs">Heading title<input className={input} placeholder={label(section,v)} value={style.title??""} maxLength={120} onChange={e=>setStyle({title:e.target.value})}/></label>
        {isCustomSection(section)&&<RichText label="Section content" value={sectionContent(v,section)} onChange={html=>change({customSections:{...v.customSections,[section]:html}},"custom-text-"+section)}/>}
        <div className="space-y-1 text-xs"><span>Heading colour</span><ColorPicker label="Heading colour" value={style.color??v.look.accent} onValueChange={c=>c&&setStyle({color:c})} swatches={ACCENTS.map(a=>a.value)} format="hex"/></div>
        <div className="space-y-1 text-xs"><div className="flex justify-between"><span>Heading highlight</span><button type="button" className="text-ink-2 underline" onClick={()=>setStyle({background:undefined})}>None</button></div><ColorPicker label="Highlight colour" value={style.background??"#ffffff"} onValueChange={c=>c&&setStyle({background:c})} swatches={["#ffffff","#f5efe1","#e9eff5","#e6f1e9","#eee8f3"]} format="hex"/></div>
        <div className="space-y-1"><span className="text-xs">Heading size · {Math.round((style.size??1)*100)}%</span><Slider label="Heading size" min={.8} max={1.4} step={.05} value={style.size??1} onValueChange={([size])=>setStyle({size})} format={n=>Math.round(n*100)+"%"}/></div>
        <label className="flex justify-between items-center gap-2 text-xs">Heading divider<Switch checked={style.rule??true} onCheckedChange={rule=>setStyle({rule})}/></label>
        <Button variant="ghost" size="xs" onClick={()=>change({sectionStyles:{...v.sectionStyles,[section]:{title:style.title}}})}>Reset section appearance</Button>
      </section>
      {linkItem&&<section className="space-y-2 rounded-xl border border-line p-3"><h3 className="flex items-center gap-2 text-sm font-semibold"><Link2 size={15}/>Entry links</h3><p className="text-xs text-ink-2">Attach a real certificate, project or source URL. This is not a ScholarVault verification badge.</p><label className="block text-xs">Entry<select aria-label="Entry" className={input} value={linkItem.id} onChange={e=>setItemId(e.target.value)}>{shown.map(i=><option key={i.id} value={i.id}>{i.title||"Untitled entry"}</option>)}</select></label><label className="block text-xs">External URL<input aria-label="External URL" type="url" className={input} value={link} onChange={e=>change({entryLinks:{...v.entryLinks,[linkItem.id]:e.target.value.slice(0,2048)}},"link-"+linkItem.id)} placeholder="https://..." aria-invalid={!!link&&!safeCvLink(link)}/></label>{link&&!safeCvLink(link)&&<p className="text-xs text-warn">Enter a valid HTTP or HTTPS link to include it.</p>}</section>}
      <label className="flex items-center gap-3 rounded-xl border border-line p-3"><span className="flex-1"><span className="block text-sm font-semibold">ATS-friendly mode</span><span className="block text-xs text-ink-2">Simplified single-column document, no portrait or decorative heading fills.</span></span><Switch checked={v.look.ats??false} onCheckedChange={ats=>look({ats})}/></label>
      <p className="text-xs text-ink-3">Settings apply to this CV version only. PDF matches your preview; editable Word uses native document formatting and may repaginate.</p>
    </div>}
  </Card>;
}
