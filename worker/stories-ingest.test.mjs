import test from "node:test";
import assert from "node:assert/strict";
import {discoverStories, STORY_SOURCES} from "./stories-ingest.ts";
const recent=new Date(Date.now()-3600_000).toUTCString();
const future=new Date(Date.now()+86400_000).toUTCString();
const stale=new Date(Date.now()-60*86400_000).toUTCString();
const item=(title,url,date=recent)=>`<item><title>${title}</title><link>${url}</link><pubDate>${date}</pubDate><description>DO NOT COPY THIS FULL TEXT</description></item>`;
const rss=(...items)=>new Response("<rss><channel>"+items.join("")+"</channel></rss>",{headers:{"content-type":"application/rss+xml"}});
test("only fixed sources, no arbitrary URL or redirect; metadata-only canonical dedup",async()=>{
  const seen=[];
  const mock=async(url,init)=>{
    seen.push(url);assert.equal(init.redirect,"manual");
    return rss(item("AI &amp; research","https://news.mit.edu/2026/ai-research?utm_source=feed#x"),item("bad","https://news.mit.edu.evil.test/x"),item("future","https://news.mit.edu/2026/future",future),item("old","https://news.mit.edu/2026/old",stale));
  };
  const {candidates,health}=await discoverStories(["mit-research","mit-ai","http://127.0.0.1","not-real"],mock);
  assert.equal(seen.length,2);assert.equal(candidates.length,1);assert.equal(health.length,2);
  assert.equal(candidates[0].url,"https://news.mit.edu/2026/ai-research");
  assert.equal(candidates[0].title,"AI & research");assert.equal(candidates[0].region,"United States");
  assert.ok(!JSON.stringify(candidates).includes("DO NOT COPY"));
  assert.ok(STORY_SOURCES.every(s=>s.url.startsWith("https://")));
});
test("Europe PMC requests bounded date query and rejects future or malformed records",async()=>{
  const day=new Date(Date.now()-86400_000).toISOString().slice(0,10);
  const {candidates,health}=await discoverStories(["epmc-india"],async url=>{
    const u=new URL(url);assert.equal(u.hostname,"www.ebi.ac.uk");assert.match(u.searchParams.get("query"),/AFF:India.*FIRST_PDATE:\[/);
    return Response.json({resultList:{result:[
      {title:"<i>Study</i> in regional research",doi:"10.1000/EXAMPLE",firstPublicationDate:day},
      {title:"A preprint",source:"PPR",id:"PPR123",firstPublicationDate:day},
      {title:"Future",doi:"10.1000/FUTURE",firstPublicationDate:"2999-01-01"},
      {title:"Invalid URL",doi:"https://evil.test/a",firstPublicationDate:day}
    ]}});
  });
  assert.equal(health[0].status,"ok");assert.equal(candidates.length,2);
  assert.equal(candidates[0].url,"https://doi.org/10.1000/example");
  assert.equal(candidates[0].title,"Study in regional research");
  assert.ok(candidates[1].intro.includes("preprint"));
});
test("arXiv preprint labels and version canonicalization",async()=>{
  const {candidates}=await discoverStories(["arxiv-ai"],async()=>rss(item("One","https://arxiv.org/abs/2612.12345v1"),item("Two","https://arxiv.org/abs/2612.12345v2")));
  assert.equal(candidates.length,1);assert.equal(candidates[0].url,"https://arxiv.org/abs/2612.12345");assert.match(candidates[0].intro,/not confirmation of peer review/);
});
test("blocked, malformed, oversized, redirect and regional filtering reported safely",async()=>{
  const {candidates,health}=await discoverStories(["mit-research","mit-ai","arxiv-ai","openai-news","ugm-news"],async url=>{
    if(url.includes("mit.edu/rss/research"))return new Response(null,{status:302,headers:{location:"http://127.0.0.1"}});
    if(url.includes("mit.edu/rss/topic"))return new Response("<html>error</html>",{headers:{"content-type":"text/html"}});
    if(url.includes("arxiv.org"))return new Response("a",{headers:{"content-type":"application/rss+xml","content-length":"3000000"}});
    if(url.includes("openai.com"))return new Response("<rss><!DOCTYPE malicious></rss>",{headers:{"content-type":"text/xml"}});
    return rss(item("Music club reunion","https://ugm.ac.id/en/news/music/"),item("Research in climate science","https://ugm.ac.id/en/news/research/"));
  });
  assert.equal(health.filter(x=>x.status==="error").length,4);
  assert.equal(candidates.length,1);assert.equal(candidates[0].region,"Indonesia");
});
test("grants.gov is fixed read-only search and does not invent dates or expose raw response",async()=>{
  const day=new Date(Date.now()-86400_000).toISOString().slice(0,10).split("-");
  const opened=[day[1],day[2],day[0]].join("/");
  const {candidates,health}=await discoverStories(["grants-gov"],async(url,init)=>{
    assert.equal(url,"https://api.grants.gov/v1/api/search2");assert.equal(init.method,"POST");
    assert.deepEqual(JSON.parse(init.body),{keyword:"research",oppStatuses:"posted",rows:24,sortBy:"openDate|desc"});
    return Response.json({errorcode:0,token:"do-not-retain",data:{oppHits:[
      {id:"12345",title:"Research opportunity",oppStatus:"posted",openDate:opened,closeDate:"12/31/2099",agencyCode:"NSF"},
      {id:"333",title:"Closed opportunity",oppStatus:"closed",openDate:opened},
      {id:"456",title:"Unknown date",oppStatus:"posted"},
      {id:"https://attacker.example",title:"Bad record",oppStatus:"posted",openDate:opened}
    ]}});
  });
  assert.equal(health[0].status,"ok");assert.equal(candidates.length,1);
  assert.equal(candidates[0].category,"Funding");
  assert.equal(candidates[0].url,"https://www.grants.gov/search-results-detail/12345");
  assert.match(candidates[0].evidence,/Agency: NSF/);assert.ok(!JSON.stringify(candidates).includes("do-not-retain"));
});
test("only permitted NSF government feed summaries enter transient evidence",async()=>{
  const {candidates}=await discoverStories(["nsf-news","mit-ai"],async url=>{
    const nsf=url.includes("nsf.gov");
    return new Response("<rss><channel><item><title>Research news</title><link>"+(nsf?"https://www.nsf.gov/news/article":"https://news.mit.edu/2026/news")+"</link><pubDate>"+recent+"</pubDate><description>Source summary about research.</description></item></channel></rss>",{headers:{"content-type":"application/rss+xml"}});
  });
  assert.match(candidates.find(x=>x.sourceId==="nsf-news").evidence,/Source summary/);
  assert.equal(candidates.find(x=>x.sourceId==="mit-ai").evidence,undefined);
  assert.ok(candidates.every(x=>!x.intro.includes("Source summary")));
});
test("Crossref integrity candidates require explicit dated retraction metadata, no allegation text",async()=>{
  const dt=new Date(Date.now()-86400_000),parts=[dt.getUTCFullYear(),dt.getUTCMonth()+1,dt.getUTCDate()],date={"date-parts":[parts]};
  const valid={DOI:"10.1234/notice",published:date,"container-title":["Example Journal"],"update-to":[{DOI:"10.1234/article",type:"retraction",source:"retraction-watch",updated:date}],title:["Do not copy unverified allegations"],author:["Do not copy author"]};
  const {candidates,health}=await discoverStories(["crossref-retractions"],async(url,init)=>{
    assert.equal(init.redirect,"manual");const u=new URL(url);
    assert.equal(u.hostname,"api.crossref.org");assert.match(u.searchParams.get("filter"),/update-type:retraction,from-pub-date:.*until-pub-date:/);
    return Response.json({status:"ok",message:{items:[valid,{...valid,DOI:"10.5555/sample"},{...valid,DOI:"10.1234/erratum","update-to":[{DOI:"10.1234/article",type:"erratum",updated:date}]},{...valid,DOI:"10.1234/bad-date",published:{"date-parts":[[2026,12]]}}]}});
  });
  assert.equal(health[0].status,"ok");assert.equal(candidates.length,1);
  assert.equal(candidates[0].source,"Crossref / Retraction Watch");assert.equal(candidates[0].url,"https://doi.org/10.1234/notice");
  assert.match(candidates[0].evidence,/Linked DOI: 10.1234\/article/);assert.ok(!JSON.stringify(candidates).includes("Do not copy"));
});
test("multidisciplinary research tags derive from high-confidence title signals, not provider subject assumptions",async()=>{
  const day=new Date(Date.now()-86400_000).toISOString().slice(0,10);
  const {candidates}=await discoverStories(["epmc-indonesia"],async()=>Response.json({resultList:{result:[
    {title:"Coordination polymers for CO2 capture and selective sensors",doi:"10.1000/MATERIALS",firstPublicationDate:day},
    {title:"Clinical outcomes for patients with diabetes",doi:"10.1000/CLINICAL",firstPublicationDate:day},
    {title:"An analysis of a new approach",doi:"10.1000/UNSURE",firstPublicationDate:day}
  ]}}));
  const materials=candidates.find(c=>c.url.endsWith("/materials"));
  assert.ok(materials.topics.includes("Materials science"));assert.ok(materials.topics.includes("Chemistry"));assert.ok(materials.topics.includes("Engineering"));
  assert.ok(!materials.topics.includes("Medicine"));assert.ok(!materials.topics.includes("Biology"));assert.ok(!materials.topics.includes("Life sciences"));
  assert.ok(candidates.find(c=>c.url.endsWith("/clinical")).topics.includes("Medicine"));
  assert.deepEqual(candidates.find(c=>c.url.endsWith("/unsure")).topics,["Research"]);
});

test("oversized math feeds accept complete entries only within the byte cap",async()=>{
  const data="<rss><channel>"+item("Complete","https://arxiv.org/abs/2612.12345")+"<item><title>"+"x".repeat(2100000);
  const result=await discoverStories(["arxiv-math"],async()=>new Response(data,{headers:{"content-type":"application/rss+xml","content-length":String(data.length)}}));
  assert.equal(result.health[0].status,"ok");
  assert.deepEqual(result.candidates.map(x=>x.title),["Complete"]);
});
