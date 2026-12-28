import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith(".")&&!/\.[tj]sx?$/.test(spec))return next(spec+".ts",ctx);throw e;}}});
const { generateAcceptanceLetterPdfSync, buildAcceptanceLetterData } = await import("../worker/prod/src/features/conferences/acceptanceLetterEngine.ts");
const settings={default_format:"single_page_compact",typography_scale:"compact",accent_color:"#4A7A00",session_duration:"Scheduled 20-Min Oral Track (15m talk + 5m Q&A)",custom_notes:"Please complete your registration and prepare your slides in 16:9 format (PPTX) before the deadline.",general_chair_name:"Shyam Sundar R",general_chair_title:"General Chair",general_chair_affiliation:"ScholarVault Conferences",tpc_chair_name:"Example Programme Chair",tpc_chair_affiliation:"Example University",non_remuneration_text:"The participant will receive no compensation.",financial_clause_text:"The participant is responsible for all costs.",consular_authority_text:"The participant must return after the event. Visa decisions are the authority's responsibility.",annexure_virtual_platform:"Zoom pre-check",conference_logo:""};
const online={id:"ed",slug:"svacs-2027",name:"International Conference on Applied AI & Cyber Security 2027",short_name:"SVACS 2027",starts_at:"2027-02-06",ends_at:"2027-02-06",delivery_mode:"virtual",stage_provider:"realtimekit",series:{acronym:"SVACS"},settings:{acceptance_letter:settings}};
const paper={id:"synthetic",submission_number:"SV-SVACS-261228-394172",decision_status:"accepted",title:"Comparing source labels in research assistants",created_at:"2026-12-28T10:00:00Z",updated_at:"2026-12-28T10:30:00Z",authors:[{name:"ScholarVault QA",email:"qa@example.invalid",is_corresponding:true,is_presenting:true,author_order:1,institution:"ScholarVault",country:"India"}],track:{name:"Research Integrity & AI-Generated Content"}};
const folder=process.env.QA_RENDER_DIR;
if(folder)mkdirSync(folder,{recursive:true});
function render(name,p,e,o,expected){const doc=generateAcceptanceLetterPdfSync(p,e,null,"https://app.scholarvault.in",o); assert.equal(doc.getNumberOfPages(),expected,name); if(folder)writeFileSync(join(folder,name+".pdf"),Buffer.from(doc.output("arraybuffer"))); return doc;}
render("online",paper,online,undefined,1);
render("long-title",{...paper,title:Array(8).fill("Comparing transparent and reliable source labels in research assistants").join(" ").slice(0,500)},online,undefined,1);
for(const [name,mode] of [["in-person","in_person"],["hybrid","hybrid"]]){
 const e={...online,delivery_mode:mode,city:"Chennai",country:"India",settings:{acceptance_letter:{...settings,default_format:"auto",venue_details:"Example Conference Centre, Chennai, India"}}};
 render(name,paper,e,undefined,2);
 const inherited={...e,settings:{acceptance_letter:{...e.settings.acceptance_letter,default_format:"single_page_compact"}}};
 render(name+"-inherited-compact",paper,inherited,undefined,2);render(name+"-compact",paper,e,"single_page_compact",1);
 const d=buildAcceptanceLetterData(paper,e);
 assert.equal(d.passport,true); assert.equal(d.specs.find(s=>s.id==="av").value.includes("Zoom"),false);
 assert.equal(d.nonRemunerationText,settings.non_remuneration_text);
}
render("online-dossier",paper,online,"two_page_dossier",2);
const fillTo=(sentence,n)=>Array(Math.ceil(n/sentence.length)+1).fill(sentence).join(" ").slice(0,n);
const longSettings={...settings,
 body_template:fillTo("The organizing committee welcomes your academic presentation and confirms the accepted contribution. ",828),
 financial_clause_text:fillTo("The participant is responsible for travel expenses and accommodation, unless a separate grant is issued. ",498),
 non_remuneration_text:fillTo("No payment or employment is associated with this visit. The purpose is academic participation only. ",330),
 consular_authority_text:fillTo("The competent visa authority independently determines admission, and the participant shall obey all applicable rules. ",376)};
for(const mode of ["in_person","hybrid"]){
 const e={...online,delivery_mode:mode,settings:{acceptance_letter:longSettings}};
 render(mode+"-full-length",paper,e,undefined,2);
}

console.log("PASS: online, 500-char title, in-person and hybrid dossier/compact and online dossier");
const coauthor={...paper,acceptance_letter_recipient_id:"coauthor",authors:[{...paper.authors[0],id:"presenter"},{id:"coauthor",name:"Meera Example",email:"meera@example.invalid",institution:"Example University",country:"India",is_presenting:false,is_corresponding:false,author_order:2}]};
const roleData=buildAcceptanceLetterData(coauthor,online);
assert.equal(roleData.authorName,"Meera Example");
assert.equal(roleData.coauthorOnly,true);
assert.equal(roleData.referenceId,paper.submission_number);
assert.equal(roleData.displayAuthors.length,2);
assert.ok(roleData.bodyParagraphs.join(" ").includes("co-author"));
assert.ok(roleData.bodyParagraphs.join(" ").includes("does not confirm your own presentation slot"));
assert.equal(roleData.notesText,"");
render("individual-coauthor",coauthor,{...online,delivery_mode:"in_person"},"two_page_dossier",1);
console.log("PASS individually addressed co-author acceptance: same canonical reference, both authors, one page, no visa dossier or own presenter claim.");
