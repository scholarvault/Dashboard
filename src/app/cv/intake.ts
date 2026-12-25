import type { Item, SectionKey } from "./cv";

/** All extracted text is a local, unverified proposal, never a credential. */
export type Candidate = Pick<Item,"title"|"year"> & {
  section: SectionKey | "";
  sub?: string;
  detail?: string;
  tags?: string[];
  sourceHeading?: string;
  selected: boolean;
};
const headings: [RegExp,SectionKey][] = [
  [/^(professional summary|career summary|executive summary|summary|profile|about me|objective)(?:\s{2,}.+)?$/i,"summary"],
  [/^(education|academic qualifications|degrees|qualifications|academic background)(?:\s{2,}.+|\s+academic base)?$/i,"education"],
  [/^((professional |work |research |career |leadership |relevant )?experience|employment( history)?|positions|academic appointments|platform operations & scaling leadership)(?:\s{2,}.+)?$/i,"positions"],
  [/^(publications|journal articles|research papers|selected publications)(?:\s{2,}.+)?$/i,"journals"],
  [/^(conferences?|conference papers|presentations)(?:\s{2,}.+)?$/i,"conferences"],
  [/^(funding|grants|research grants)$/i,"grants"],
  [/^(awards|honours|honors|awards and honours)$/i,"awards"],
  [/^(teaching|teaching experience|supervision)$/i,"teaching"],
  [/^(patents)$/i,"patents"],
  [/^(talks|invited talks)$/i,"talks"],
  [/^(peer review|service|reviewing)$/i,"reviewing"],
  [/^(selected projects|projects|projects and initiatives|ecosystem initiatives)(?:\s*[\/&–—-]\s*(?:ecosystem initiatives|projects|moat breakthroughs))?(?:\s{2,}.+)?$/i,"projects"],
  [/^(certifications|certificates|professional certifications)(?:\s{2,}.+|\s+specialized)?$/i,"certifications"],
  [/^(skills|technical skills|core competencies|skills and competencies|technical competencies|technical capabilities(?: & growth stack)?|capabilities|expertise)(?:\s{2,}.+)?$/i,"skills"],
  [/^(languages)(?:\s{2,}.+|\s+proficiency)?$/i,"languages"],
];
const date = "(?:19|20)\\d{2}";
const month = "(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?\\s+)?";
const period = month+date+"(?:\\s*[–—-]\\s*(?:"+month+date+"|present|current|now))?";
const trailingDate = new RegExp("(?:\\s*[|•·,]\\s*|\\s{2,}|\\s*\\()("+period+")\\)?$","i");
const leadingDate = new RegExp("^("+period+")(?:\\s*[|•·,:–—-]\\s*|\\s+)","i");
const onlyDate = new RegExp("^"+period+"$","i");
const bullet = /^(?:[•●▪◦‣⁃*\u0007]|[-–—]\s|\d{1,2}[.)]\s)\s*/;
const clean = (s:string) => s.trim().replace(/\s+/g," ");
const tags = (s:string)=>s.split(/\s*[,;•·|]\s*/).map(clean).filter(Boolean);
export function candidateKey(row:Pick<Candidate,"title"|"section"|"sub"|"year">) {
  return [row.section,row.title,row.sub??"",row.year].map(s=>clean(s).toLowerCase()).join("\u0000");
}

/** Preserve explicit groupings and descriptions; ambiguous headings need manual category selection. */
export function extractRows(text:string): Candidate[] {
  const rows:Candidate[]=[];
  let section:SectionKey|""|undefined;
  let sourceHeading:string|undefined;
  let current:Candidate|undefined;
  let pendingBullet=false;
  let afterBlank=true;
  const add=(title:string,extra:Partial<Candidate>={})=>{
    current={title,year:"",section:section??"",sourceHeading,selected:false,...extra};
    rows.push(current);
    return current;
  };
  const append=(line:string, newBullet=false)=>{
    if(!current)return;
    const prefix=newBullet?"• ":"";
    current.detail=current.detail?(current.detail+(newBullet?"\n":current.detail.endsWith(".")?" ":" ")+prefix+line):prefix+line;
  };
  for(const raw of text.slice(0,30000).split(/\r?\n/)) {
    const original=raw.trim();
    if(!original){afterBlank=true;continue;}
    const noMark=original.replace(/^#{1,6}\s+/,"").replace(/:$/,"").trim();
    const heading=headings.find(([re])=>re.test(noMark));
    if(heading){section=heading[1];sourceHeading=clean(noMark);current=undefined;pendingBullet=false;afterBlank=false;continue;}
    if(/^(references|contact(?: details)?|personal details|interests|hobbies|declaration)(?:\s{2,}.+)?$/i.test(noMark)){section=undefined;sourceHeading=undefined;current=undefined;pendingBullet=false;continue;}
    const explicitUnknown=/^#{1,6}\s+/.test(original) || original.endsWith(":") && original.length<65 && !/[.!?]/.test(original);
    const headCore=noMark.split(/\s{2,}/)[0];
    const headingLetters=headCore.match(/[A-Za-z]/g)?.join("")??"";
    const explicitLabel=/\b(?:EXECUTION|CAPABILITIES|JOURNEY|TIMELINE|OPERATIONS|LEADERSHIP|INITIATIVES|ACHIEVEMENTS|EXPERIENCE|PROJECTS)\b/.test(headCore)&&headingLetters===headingLetters.toUpperCase()&&headingLetters.length>6;
    const upperHeading=(afterBlank||explicitLabel) && headCore.length>=5 && headCore.length<=82 && headingLetters===headingLetters.toUpperCase() && headCore.split(/\s+/).length>=2;
    if((/^#{1,6}\s+/.test(original)||((explicitUnknown||upperHeading) && section!=="skills" && section!=="languages" && (section!=="summary"||explicitLabel||explicitUnknown))) && !pendingBullet){
      section="";sourceHeading=clean(noMark);current=undefined;afterBlank=false;continue;
    }
    const mark=bullet.exec(original);
    if(mark && !original.slice(mark[0].length).trim()){pendingBullet=true;continue;}
    const isBullet=!!mark||pendingBullet;
    const rawLine=mark?original.slice(mark[0].length):original;
    const line=clean(rawLine);
    pendingBullet=false;
    if(section===undefined||line.length<2||line.includes("@")){afterBlank=false;continue;}
    if(section==="summary"){
      if(!current) add("Professional summary",{detail:line});
      else append(line,isBullet);
      afterBlank=false;continue;
    }
    if(section==="skills"){
      const [group,...rest]=rawLine.split(/\s*[:：]\s*|(?<=[A-Z])\s{2,}(?=[^\s])/);
      if(rest.length){add(clean(group),{tags:tags(rest.join(": "))});}
      else if(!isBullet && /^[A-Z][A-Z &/–—-]+$/.test(line)&&line.length<72){add(line,{tags:[]});}
      else if(current?.tags){current.tags=[...current.tags,...tags(line)];}
      else add("Skills",{tags:tags(line)});
      afterBlank=false;continue;
    }
    if(section==="languages"){
      const languageParts=rawLine.split(/\s{2,}(?=[A-Za-z][^:]{0,30}:)|\s*[|;•]\s*/).map(clean).filter(Boolean);
      if(languageParts.length>1&&languageParts.every(part=>/^[^:]{1,35}:\s*[^:]{1,60}$/.test(part))){for(const part of languageParts){const [name,...level]=part.split(":");add(clean(name),{sub:clean(level.join(":"))});}afterBlank=false;continue;}
      if(isBullet||line.length>63||line.split(/\s+/).length>9){section="";sourceHeading="Unplaced text after languages";current=undefined;add(line);afterBlank=false;continue;}
      const m=line.match(/^([^:–—|]+?)\s*[:–—|]\s*(.+)$/);
      if(m) add(clean(m[1]),{sub:clean(m[2])});
      else add(line);
      afterBlank=false;continue;
    }
    if(isBullet && current){append(line,true);afterBlank=false;continue;}
    if(current && onlyDate.test(line) && !current.year){current.year=line;afterBlank=false;continue;}
    const end=trailingDate.exec(rawLine);
    const start=leadingDate.exec(rawLine);
    const splitDate=end?.[1]??start?.[1]??"";
    const withoutDate=clean(end?rawLine.slice(0,end.index):start?rawLine.slice(start[0].length):rawLine);
    const pieces=withoutDate.split(/\s+\|\s+|\s+•\s+|\s+—\s+/).map(clean).filter(Boolean);
    if(splitDate && current&&!current.year&&!current.detail&&pieces.length===1&&current.title.length<90&&!afterBlank){
      current.sub=[current.sub,withoutDate].filter(Boolean).join(" • ");current.year=splitDate;afterBlank=false;continue;
    }
    if(splitDate||pieces.length>1||!current||afterBlank){
      add(pieces[0]??line,{sub:pieces.slice(1).join(" • ")||undefined,year:splitDate});
    }else if(current.detail || line.length>95 || /^[a-z]/.test(line) || /[.!?]$/.test(line)){
      append(line);
    }else{
      // A short undated standalone line could be another item. Retain it for human review.
      add(line);
    }
    afterBlank=false;
  }
  return rows.filter(r=>r.title.trim() || r.detail?.trim());
}

/** Source documents are untrusted text: render literal words and explicit bullets, not HTML. */
export function importTextToRich(text:string):string {
  const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const out:string[]=[];
  let list:string[]=[];
  const flush=()=>{if(list.length){out.push("<ul>"+list.map(x=>"<li><p>"+esc(x)+"</p></li>").join("")+"</ul>");list=[];}};
  for(const line of text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
    if(/^•\s*/.test(line))list.push(line.replace(/^•\s*/,""));
    else {flush();out.push("<p>"+esc(line)+"</p>");}
  }
  flush();return out.join("");
}

// PDF.js text streams sometimes place list markers after their paragraphs,
// and print heading labels separately from the text on the same line.
// Restore only clear spatial relationships; keep original reading order otherwise.
export type CvPdfSpan = {str:string;transform:number[];width:number;hasEOL:boolean};
export function formatCvPdfLines(spans: CvPdfSpan[]):string {
  const items=spans.filter(t=>typeof t.str==="string");
  const moved=new Set<number>(), prefix=new Map<number,string>();
  const baselines=new Map<number,number[]>();
  items.forEach((t,i)=>{const y=Math.round(t.transform[5]);const group=baselines.get(y)??[];group.push(i);baselines.set(y,group)});
  for(let i=0;i<items.length;i++){
    const marker=items[i].str.trim();
    if(!/^[•●▪◦‣⁃]$/.test(marker))continue;
    const [x,y]=items[i].transform.slice(4,6);
    let nearest=-1,distance=Infinity;
    const center=Math.round(y);
    const near=Array.from({length:7},(_,n)=>baselines.get(center+n-3)??[]).flat();
    for(const j of near){
      const other=items[j],otherText=other.str.trim();
      if(!otherText||/^[•●▪◦‣⁃]$/.test(otherText))continue;
      const [ox,oy]=other.transform.slice(4,6), dx=ox-x;
      if(dx>=0&&dx<50&&Math.abs(oy-y)<2.5&&dx<distance){distance=dx;nearest=j;}
    }
    if(nearest>=0){prefix.set(nearest,"• ");moved.add(i);}
  }
  let output="";
  const isHeading=(s:string)=>headings.some(([re])=>re.test(s.trim().replace(/:$/,"")));
  for(let i=0;i<items.length;i++){
    if(moved.has(i))continue;
    const t=items[i],text=t.str;
    const mark=prefix.get(i);
    if(mark)output+="\n"+mark;
    if(isHeading(text)){
      output+="\n"+text.trim();
      // Adjacent small labels on the same baseline are still preserved as
      // heading qualifiers; separate recognised headings start a new line.
      let j=i+1;
      while(j<items.length&&!isHeading(items[j].str)&&Math.abs(items[j].transform[5]-t.transform[5])<2){
        const label=items[j].str.trim();
        if(label)output+="  "+label;
        j++;
      }
      output+="\n";i=j-1;continue;
    }
    output+=text+(t.hasEOL?"\n":" ");
  }
  return output;
}
