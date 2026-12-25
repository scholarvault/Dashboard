/**
 * The CV as pieces for A4 pages. The original four layouts:
 *
 *   classic   centred name, years in a left column, ruled small-caps headings
 *   modern    name on the left, an accent bar on each heading, years on the right
 *   compact   dense and scannable for industry: one line per entry, skills first
 *   cas       the UGC Career Advancement Scheme's categories, numbered rows
 *
 * Paper is white and text near-black in both app themes; the accent is the
 * version's own. Every size is in document px (96 dpi).
 */
import type { CSSProperties, ReactNode } from "react";
import type { DocBlock, PageSetup } from "@/components/doc/paged";
import type { Profile } from "@/app/profile/profile";
import { parseRich, richPlain, type RichRun } from "@/lib/rich";
import { citation, sectionTitle, sectionContent, isCustomSection, cvMarginMm, safeCvLink, type SectionStyle, type Item, type Master, type Version } from "./cv";

export const FONT = { sans: '"Inter Variable", Inter, Arial, sans-serif', serif: '"Source Serif 4", Georgia, "Times New Roman", serif', arial:"Arial, sans-serif", georgia:"Georgia, serif", times:"Times New Roman, serif" };
const MUTED = "#5f594f";
const FAINT = "#8a8378";
const RULE = "#e7e1d4";

export const checkHref = (n: string) => `${typeof location !== "undefined" ? location.origin : "https://scholarvault.in"}/v/${encodeURIComponent(n)}`;
export const doiHref = (d: string) => `https://doi.org/${d}`;

/** Private CV contact overrides never update the research profile. Undefined means use the profile;
 * an explicitly blank personal field stays blank. Callers must opt in to passing private data. */
export function cvIdentity(profile: Profile, email: string, personal?: Master["personal"]) {
  const name = (personal ? personal.name : profile.printName) ?? "";
  const title = (personal ? personal.title : profile.title) ?? "";
  const department = (personal ? personal.department : profile.department) ?? "";
  const institution = (personal ? personal.institution : profile.institution) ?? "";
  const role = [[title, department].filter(Boolean).join(", "), institution].filter(Boolean).join(" · ");
  const contactParts = [(personal ? personal.email : email), (personal ? personal.phone : profile.phone), personal?.website, personal?.linkedin, personal?.location || personal?.country, ((personal ? personal.orcid : profile.orcid)) && `ORCID ${(personal ? personal.orcid : profile.orcid)}`].filter((value): value is string => !!value);
  return {name:name.trim() || "Your name", role, contactParts, contact:contactParts.join(" · ")};
}

export function cvSetup(v: Version, personal?: Master["personal"]): PageSetup {
  return { margin: Math.round(cvMarginMm(v)*3.7795), font: FONT[v.look.font], size: v.look.size, lineHeight:v.look.lineHeight, letterSpacing:v.look.letterSpacing, wordSpacing:v.look.wordSpacing, numbers: v.look.numbers, footer: v.look.checks ? "Lines marked “check” open a live record at ScholarVault" : (v.look.numbers && personal?.name ? personal.name + (personal.title ? " · " + personal.title : "") : undefined) };
}

export function visibleItems(v: Version, items: Item[]) {
  return items.filter((i) => !v.off.includes(i.id));
}

export function cvBlocks(v: Version, items: Item[], profile: Profile, email: string, portrait?: import("./Studio").Portrait, personal?: Master["personal"]): DocBlock[] {
  const t = v.look.ats ? "compact" : v.template;
  if(v.look.ats) portrait=undefined;
  const a = v.look.accent;
  const k = v.look.density === "airy" ? 1.3 : v.look.density === "tight" ? 0.7 : 1;
  const s = v.look.size;
  const {name, role, contact, contactParts} = cvIdentity(profile,email,personal);
  const on = visibleItems(v, items);
  const sections = v.order.filter((key) => !v.hidden.includes(key) && (key === "summary" ? richPlain(v.summary).trim() : isCustomSection(key) ? richPlain(sectionContent(v,key)).trim() : on.some((i) => i.section === key)));
  const blocks: DocBlock[] = [];

  /* Header */
  const titleStyle = {fontWeight:700, fontSize:s*2.35, lineHeight:1.12, letterSpacing:"-0.035em"};
  const subtitle = <div style={{marginTop:5,color:MUTED,fontSize:s*.92}}>{role}<div>{contact}</div></div>;
  const header: ReactNode =
    t === "folio" ? <div style={{padding:"16px 20px",borderLeft:"6px solid "+a,background:"#f6f5f2"}}>
      <div style={{...titleStyle, fontFamily:FONT.serif,color:a}}>{name}</div>{subtitle}</div> :
    t === "ledger" ? <div style={{borderBlock:"3px double "+a,paddingBlock:12,textAlign:"center"}}>
      <div style={{...titleStyle,fontSize:s*1.8,letterSpacing:".12em",textTransform:"uppercase"}}>{name}</div>{subtitle}</div> :
    t === "column" ? <div style={{display:"grid",gridTemplateColumns:"2fr 3fr",gap:18,alignItems:"center",paddingBottom:14,borderBottom:"1px solid "+a}}>
      <div style={{...titleStyle,color:a}}>{name}</div><div style={{borderLeft:"1px solid "+RULE,paddingLeft:18}}>{subtitle}</div></div> :
    t === "journal" ? <div style={{borderTop:"5px solid "+a,paddingTop:10}}>
      <div style={{...titleStyle,fontFamily:FONT.serif,fontSize:s*2.9,fontWeight:500}}>{name}</div>{subtitle}</div> :
    t === "studio" ? <div style={{display:"flex",alignItems:"center",gap:14,paddingBottom:8}}>
      <div style={{border:"2px solid "+a,padding:10,color:a,fontSize:s*1.6,fontWeight:700}}>{name.split(/\s+/).slice(0,2).map(n=>n[0]).join("")}</div>
      <div><div style={titleStyle}>{name}</div>{subtitle}</div></div> :
    t === "minimal" ? <div style={{paddingBottom:12,textAlign:"right"}}><div style={{...titleStyle,fontWeight:450}}>{name}</div>{subtitle}</div> :
    t === "classic" ? (
      <div style={{ textAlign: "center", paddingBottom: 18 * k }}>
        <div style={{ fontSize: s * 2.1, fontWeight: 650, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{name}</div>
        <div style={{ marginTop: 6, fontSize: s * 0.95, color: MUTED }}>{role}</div>
        <div style={{ marginTop: 2, fontSize: s * 0.88, color: MUTED }}>{contact}</div>
      </div>
    ) : t === "modern" ? (
      <div style={{ minWidth:0, paddingBottom: 3 * k }}>
        <div style={{ fontSize: s * 2.42, fontWeight: 760, letterSpacing: "-0.042em", lineHeight: 1.08 }}>{name}</div>
        {role && <div style={{ marginTop: 6, fontSize: s * 1.12, color: a, fontWeight: 650 }}>{role}</div>}
        <div style={{ marginTop: 7, display:"flex", flexWrap:"wrap", columnGap:10, rowGap:3, fontSize: s * 0.84, color: MUTED, lineHeight:1.4 }}>{contactParts.map((part,n)=><span key={n} style={{overflowWrap:"anywhere"}}>{part}</span>)}</div>
      </div>
    ) : t === "compact" ? (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, paddingBottom: 10 * k, borderBottom: `1.5px solid ${a}` }}>
        <div>
          <div style={{ fontSize: s * 1.9, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.05 }}>{name}</div>
          <div style={{ marginTop: 4, fontSize: s * 0.95, color: a, fontWeight: 600 }}>{role}</div>
        </div>
        <div style={{ fontSize: s * 0.82, color: MUTED, textAlign: "right", lineHeight: 1.5 }}>
          {contactParts.map((x) => (
            <div key={String(x)}>{x}</div>
          ))}
        </div>
      </div>
    ) : (
      <div style={{ paddingBottom: 14 * k }}>
        <div style={{ textAlign: "center", fontSize: s * 0.8, letterSpacing: "0.16em", textTransform: "uppercase", color: FAINT }}>Curriculum vitae</div>
        <div style={{ textAlign: "center", marginTop: 6, fontSize: s * 1.9, fontWeight: 650 }}>{name}</div>
        <div style={{ textAlign: "center", marginTop: 4, fontSize: s * 0.92, color: MUTED }}>{role}</div>
        <div style={{ textAlign: "center", marginTop: 2, fontSize: s * 0.86, color: MUTED }}>{contact}</div>
        <div style={{ marginTop: 10, background: "#f3efe6", borderRadius: 3, padding: "5px 10px", textAlign: "center", fontSize: s * 0.82, color: MUTED }}>Arranged for the UGC Career Advancement Scheme: teaching, research, service</div>
      </div>
    );
  blocks.push({ id: "header", node: <div style={{paddingBottom:t==="modern"?12*k:0,borderBottom:t==="modern"?"1.5px solid "+a:undefined}}>
    {portrait ? <div style={{display:"grid",gridTemplateColumns:"82px minmax(0,1fr)",alignItems:"center",gap:15,overflowWrap:"anywhere"}}>
    <img alt="" width={82} height={82} style={{width:82,height:82,objectFit:"cover",borderRadius:portrait.radius+"%",border:"1px solid "+RULE}} src={portrait.image}/>{header}
  </div> : header}</div> });
  const highlights = (v.highlights ?? []).filter(h=>h.value.trim() && h.label.trim()).slice(0,8);
  if(highlights.length && !v.look.ats) blocks.push({id:"highlights", node:<div style={{display:"grid",gridTemplateColumns:`repeat(${Math.min(highlights.length,4)}, minmax(0,1fr))`, gap:7, marginTop:10*k, marginBottom:5*k}}>
    {highlights.map((h,n)=><div key={h.id||n} style={{border:"1px solid "+RULE,borderRadius:5,background:"#f6f7f8",padding:"8px 9px",minWidth:0,overflowWrap:"anywhere"}}>
      <div style={{fontSize:s*1.35,fontWeight:740,color:a,fontVariantNumeric:"tabular-nums",lineHeight:1.15}}>{h.value}</div>
      <div style={{marginTop:4,fontSize:s*.7,textTransform:"uppercase",letterSpacing:".04em",lineHeight:1.35,color:MUTED}}>{h.label}</div>
    </div>)}
  </div>});

  if(highlights.length && v.look.ats) blocks.push({id:"highlights",node:<div style={{paddingBottom:4}}>{highlights.map(h=>h.value+" "+h.label).join(" · ")}</div>});
  /* Sections */
  sections.forEach((key) => {
    const title = sectionTitle(v,key);
    const sectionK = v.look.sectionSpacing ?? k;
    blocks.push({ id: `h-${key}`, keepNext: true, breakBefore: v.pageBreaks?.includes(key) && key !== sections[0], node: <Heading t={t} a={v.look.ats?"#1f1d1a":a} s={s} k={sectionK} text={title} custom={v.look.ats?undefined:v.sectionStyles?.[key]} /> });
    if (key === "summary" || isCustomSection(key)) {
      blocks.push({ id: key, node: <RichDoc paragraphSpacing={v.look.paragraphSpacing} value={key==="summary"?v.summary:sectionContent(v,key)} style={{ paddingBottom: 6 * k, fontSize: s, lineHeight: v.look.lineHeight ?? 1.5, textAlign: t === "classic" ? "justify" : "left" }} /> });
      return;
    }
    const list = on.filter((i) => i.section === key);
    if (key === "skills") {
      list.forEach((i) =>
        blocks.push({
          id: `i-${i.id}`,
          node: (
            <div style={{ fontSize: s * 0.95, paddingBottom: 3 * k, lineHeight: v.look.lineHeight ?? 1.45 }}>
              <span style={{ fontWeight: 600 }}>{i.title}: </span>
              {t === "modern" ? <span style={{display:"inline-flex",flexWrap:"wrap",gap:4,verticalAlign:"middle",maxWidth:"100%"}}>{(i.tags ?? []).map((tag,n)=><span key={n} style={{fontSize:s*.83,color:MUTED,background:"#f6f7f8",padding:"2px 5px",borderRadius:3,border:"1px solid "+RULE}}>{tag}</span>)}</span> : <span style={{ color: MUTED }}>{(i.tags ?? []).join(", ")}</span>}
            </div>
          ),
        }),
      );
      if (v.extra.length)
        blocks.push({
          id: "i-extra",
          node: (
            <div style={{ fontSize: s * 0.95, paddingBottom: 3 * k }}>
              <span style={{ fontWeight: 600 }}>Also: </span>
              <span style={{ color: MUTED }}>{v.extra.join(", ")}</span>
            </div>
          ),
        });
      return;
    }
    if (key === "languages") {
      blocks.push({ id: "i-languages", node: <div style={{ fontSize: s * 0.95, paddingBottom: 3 * k, color: MUTED }}>{list.map((i) => `${i.title} (${i.sub?.toLowerCase()})`).join(" · ")}</div> });
      return;
    }
    list.forEach((i, n) => blocks.push({ id: `i-${i.id}`, node: <Line t={t} v={v} i={i} n={n + 1} k={k} s={s} name={name} /> }));
  });
  return blocks;
}

function Heading({ t, a, s, k, text,custom }: { t: Version["template"]; a: string; s: number; k: number; text: string; custom?:SectionStyle }) {
  const base: CSSProperties = { marginTop: 14 * k, marginBottom: 7 * k };
  if(custom && (custom.color || custom.background || custom.rule!==undefined || custom.size!==undefined)) return <div style={{...base,color:custom.color??a,background:custom.background,padding:custom.background?"5px 8px":"0 0 3px",borderBottom:custom.rule===false?"none":"1px solid "+RULE,fontWeight:700,fontSize:s*(custom.size??1),overflowWrap:"anywhere"}}>{text}</div>;
  if (t==="journal" || t==="folio") return <div style={{...base,fontFamily:FONT.serif,fontSize:s*1.34,color:a,fontStyle:t==="journal"?"italic":"normal",borderBottom:"1px solid "+RULE}}>{text}</div>;
  if (t==="ledger") return <div style={{...base,textAlign:"center",textTransform:"uppercase",letterSpacing:2,fontSize:s*.88,color:a}}>{text}</div>;
  if (t==="studio" || t==="column" || t==="minimal") return <div style={{...base,display:"flex",alignItems:"center",gap:10,color:a,fontSize:s,fontWeight:650}}>
    {t==="minimal" && <span style={{flex:1,borderTop:"1px solid "+RULE}}/>}{text}
    {t!=="minimal" && <span style={{flex:1,borderTop:"1px solid "+RULE}}/>}</div>;
  if (t === "modern")
    return (
      <div style={{ ...base, display: "flex", alignItems: "center", gap: 7, paddingBottom:4,borderBottom:"1px solid "+RULE }}>
        <span style={{ width: 3.5, height: s * 1.04, background: a, borderRadius: 1 }} />
        <span style={{ fontSize: s * .91, fontWeight: 750, letterSpacing: ".065em", textTransform:"uppercase" }}>{text}</span>
      </div>
    );
  if (t === "cas") return <div style={{ ...base, background: "#f3efe6", borderLeft: `3px solid ${a}`, padding: "4px 8px", fontSize: s * 0.92, fontWeight: 650 }}>{text}</div>;
  return <div style={{ ...base, marginTop: (t === "compact" ? 10 : 15) * k, paddingBottom: 3, borderBottom: `1px solid ${RULE}`, fontSize: s * (t === "compact" ? 0.82 : 0.86), fontWeight: 650, letterSpacing: "0.12em", textTransform: "uppercase", color: a }}>{text}</div>;
}

function Line({ t, v, i, n, k, s, name }: { t: Version["template"]; v: Version; i: Item; n: number; k: number; s: number; name: string }) {
  const paper = i.section === "journals" || i.section === "conferences";
  const main = paper && !i.title.endsWith("(accepted)") ? citation(i, v.look.pubStyle, name) : i.title;
  const external = safeCvLink(v.entryLinks?.[i.id]);
  const links = (
    <>
      {external && <a href={external} style={{color:v.look.ats?"#1f1d1a":v.look.accent,textDecoration:"underline",marginRight:8}}>{i.section==="certifications"?"View certificate":i.section==="projects"?"View project":"View source"}</a>}
      {v.look.dois && i.doi && (
        <a href={doiHref(i.doi)} style={{ color: MUTED, textDecoration: "none", marginRight: 8 }}>
          doi:{i.doi}
        </a>
      )}
      {v.look.checks && i.check && (
        <a href={checkHref(i.check)} style={{ color: "#2f6b3a", textDecoration: "none" }}>
          ✓ check {i.check}
        </a>
      )}
    </>
  );
  const hasLinks = external || (v.look.dois && i.doi) || (v.look.checks && i.check);
  const sub = !paper && i.sub;
  const details = richPlain(v.details?.[i.id] ?? "").trim() ? v.details![i.id] : "";

  if (t === "compact")
    return (
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: s * 0.95, lineHeight: v.look.lineHeight ?? 1.4, paddingBottom: 3 * k }}>
        <div>
          <span style={{ fontWeight: paper ? 400 : 600 }}>{main}</span>
          {sub && <span style={{ color: MUTED }}> · {sub}</span>}
          {hasLinks && <span style={{ fontSize: s * 0.78, marginLeft: 6 }}>{links}</span>}
          {details && <RichDoc paragraphSpacing={v.look.paragraphSpacing} value={details} style={{ fontSize: s * 0.9, color: MUTED, marginTop: 1 }} />}
        </div>
        <span style={{ color: FAINT, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{i.year}</span>
      </div>
    );

  if (t === "modern")
    return <div style={{fontSize:s,lineHeight:v.look.lineHeight??1.42,paddingBottom:7*k,overflowWrap:"anywhere",...(i.section==="projects"?{background:"#f6f7f8",border:"1px solid "+RULE,borderRadius:5,padding:"9px 11px",marginBottom:6*k}:{})}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:10,flexWrap:"wrap"}}>
        <div style={{fontWeight:paper?400:680,flex:"1 1 55%",minWidth:0}}>{main}{sub && <span style={{fontSize:s*.94,color:v.look.accent,fontWeight:560}}> · {sub}</span>}</div>
        {i.year && <span style={{fontSize:s*.79,color:MUTED,whiteSpace:"normal",textAlign:"right",fontVariantNumeric:"tabular-nums"}}>{i.year}</span>}
      </div>
      {hasLinks && <div style={{fontSize:s*.78,marginTop:2}}>{links}</div>}
      {details && <RichDoc paragraphSpacing={v.look.paragraphSpacing} value={details} style={{fontSize:s*.94,color:"#3d3a34",lineHeight:v.look.lineHeight??1.44,marginTop:4}}/>}
    </div>;

  const body = (
    <div>
      <div style={{ fontWeight: !paper ? 560 : 400 }}>{main}</div>
      {sub && <div style={{ fontSize: s * 0.88, color: MUTED }}>{sub}</div>}
      {hasLinks && <div style={{ fontSize: s * 0.78, marginTop: 1 }}>{links}</div>}
      {details && <RichDoc paragraphSpacing={v.look.paragraphSpacing} value={details} style={{ fontSize: s * 0.9, color: "#3d3a34", marginTop: 2 }} />}
    </div>
  );
  if (t === "studio" || t === "folio" || t === "minimal")
    return (
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 14, fontSize: s, lineHeight: v.look.lineHeight ?? 1.42, paddingBottom: 7 * k }}>
        {body}
        <span style={{ color: FAINT, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{i.year}</span>
      </div>
    );
  if (t === "cas")
    return (
      <div style={{ display: "grid", gridTemplateColumns: "26px 1fr 64px", gap: 8, fontSize: s * 0.96, lineHeight: v.look.lineHeight ?? 1.42, padding: `${3 * k}px 0`, borderBottom: `1px solid ${RULE}` }}>
        <span style={{ color: FAINT, fontVariantNumeric: "tabular-nums" }}>{n}.</span>
        {body}
        <span style={{ color: FAINT, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{i.year}</span>
      </div>
    );
  return (
    <div style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 10, fontSize: s, lineHeight: v.look.lineHeight ?? 1.42, paddingBottom: 6 * k }}>
      <span style={{ color: FAINT, fontVariantNumeric: "tabular-nums" }}>{i.year}</span>
      {body}
    </div>
  );
}

/** Rich text as it prints: paragraphs and lists with their marks, nothing else. */
export function RichDoc({ value, style, paragraphSpacing }: { value: string; style?: CSSProperties; paragraphSpacing?:number }) {
  const blocks = parseRich(value);
  return (
    <div style={style}>
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i} style={{ margin: 0, marginTop: i ? (paragraphSpacing ?? "0.35em") : 0, whiteSpace: "pre-wrap" }}>
            <Runs runs={b.runs} />
          </p>
        ) : b.kind === "ul" ? (
          <ul key={i} style={{ margin: i ? (paragraphSpacing!==undefined?`${paragraphSpacing}px 0 0`:"0.3em 0 0") : 0, paddingLeft: "1.15em", listStyle: "disc" }}>
            {b.items.map((r, j) => (
              <li key={j} style={{ paddingLeft: "0.15em" }}>
                <Runs runs={r} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i} style={{ margin: i ? (paragraphSpacing!==undefined?`${paragraphSpacing}px 0 0`:"0.3em 0 0") : 0, paddingLeft: "1.35em", listStyle: "decimal" }}>
            {b.items.map((r, j) => (
              <li key={j} style={{ paddingLeft: "0.1em" }}>
                <Runs runs={r} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}

function Runs({ runs }: { runs: RichRun[] }) {
  return (
    <>
      {runs.map((r, i) => {
        const st: CSSProperties = { fontWeight: r.bold ? 650 : undefined, fontStyle: r.italic ? "italic" : undefined, textDecoration: r.underline || r.link ? "underline" : undefined, textUnderlineOffset: 2 };
        return r.link ? (
          <a key={i} href={r.link} style={{ ...st, color: "inherit" }}>
            {r.text}
          </a>
        ) : (
          <span key={i} style={st}>
            {r.text}
          </span>
        );
      })}
    </>
  );
}
