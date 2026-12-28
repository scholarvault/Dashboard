import React from "react";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRoute, createRouter, createMemoryHistory, Outlet, RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { ScreeningQueue } from "@/app/conference/ScreeningQueue";
import { useScreeningDecision } from "@/app/real/screening";
import { authorOf, toScreenItem, type ProdSub, type Extras } from "@/app/real/abstracts";
import { Decision, type Desk } from "@/app/organizer/abstracts/ReviewDesk";
import { DuplicatePaperDesk } from "@/app/organizer/abstracts/DuplicatePaperDesk";
import { setDemo } from "@/app/demo";
import "@/index.css";

const slug = "fixture-only";
const fetchJson = async <T,>(path: string): Promise<T> => (await fetch(path)).json();
function LiveQueue() {
  const q = useQuery({queryKey:["org-submissions",slug], queryFn:()=>fetchJson<{submissions:ProdSub[]}>("/api/conferences/organizer/fixture-only/submissions")});
  const x = useQuery({queryKey:["org-abstracts-extra",slug], queryFn:()=>fetchJson<{submissions:Extras}>("/api/real/organizer/fixture-only/abstracts")});
  const mutation = useScreeningDecision(slug);
  const qc = useQueryClient();
  const subs=q.data?.submissions??[], extras=x.data?.submissions??{};
  return <><button className="text-sm underline" onClick={()=>void qc.invalidateQueries({queryKey:["org-submissions",slug]})}>Refresh fixture</button>
    <ScreeningQueue real={{loading:q.isLoading,waiting:subs.filter(s=>s.screening_status==="pending").map(s=>toScreenItem(s,extras[s.id])),done:subs.filter(s=>s.screening_status!=="pending").map(s=>toScreenItem(s,extras[s.id])),decide:mutation.decide,saving:mutation.saving,openFile:()=>{}}}/>
  </>;
}
function DecisionFixture() {
  const [desk,setDesk]=React.useState<Desk>({reviewers:[]});
  return <Decision live desk={desk} onChange={setDesk} onSend={()=>{}}/>;
}
const base={screening_status:"passed",decision_status:"accepted",email_verification_status:"verified",title:"Fixture accepted research",authors:[{id:"author-a",name:"Fixture presenter",email:"presenter@example.test",is_corresponding:true,author_order:1}],abstract:"Synthetic QA content",track:{name:"Applied AI"}};
const dup={...base,id:"duplicate",submission_number:"TEST-DUPLICATE",screening_status:"pending",decision_status:"pending",email_verification_status:"pending",title:"Fixture duplicate research",authors:[{id:"author-b",name:"Fixture co-author",email:"coauthor@example.test",is_corresponding:true,author_order:1}]};
const canonical={...base,id:"canonical",submission_number:"TEST-CANONICAL"};
function Fixture() {
  const [view,setView]=React.useState("screen");
  const [dark,setDark]=React.useState(false);
  const choose=(view:string)=>{setDemo(view==="demo");setView(view);};
  React.useEffect(()=>{document.documentElement.classList.toggle("dark",dark);document.documentElement.classList.toggle("sv-oled",dark);},[dark]);
  React.useEffect(()=>{setDemo(false)},[]);
  return <div className="h-app overflow-y-auto bg-paper text-ink px-3 py-3 sm:px-8">
    <div className="flex flex-wrap gap-2 mb-4">
      {["screen","away","decision","duplicate","demo"].map(v=><button className="rounded border border-line bg-surface p-2 text-xs" key={v} onClick={()=>choose(v)}>{v}</button>)}
      <button className="rounded border border-line bg-surface p-2 text-xs" onClick={()=>setDark(!dark)}>Toggle OLED</button>
    </div>
    {view==="screen"?<LiveQueue/>:view==="decision"?<DecisionFixture/>:view==="duplicate"?<DuplicatePaperDesk slug={slug} subs={[canonical,dup]}/>:view==="demo"?<ScreeningQueue/>:<p>Away from screening</p>}
  </div>;
}
void authorOf(canonical);
const rootRoute=createRootRoute({component:Outlet});
const indexRoute=createRoute({getParentRoute:()=>rootRoute,path:"/",component:Fixture});
const paperRoute=createRoute({getParentRoute:()=>rootRoute,path:"/p/$reference",component:()=> <p>Fixture paper</p>});
const router=createRouter({routeTree:rootRoute.addChildren([indexRoute,paperRoute]), history:createMemoryHistory({initialEntries:["/"]})});
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById("root")!).render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);
