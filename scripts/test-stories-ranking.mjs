import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";

// Test the actual TypeScript ranking implementation with Node's built-in
// type stripping; only resolve its Vite-style extensionless country import.
const url=new URL("../src/widgets/story-ranking.ts",import.meta.url);
const countryUrl=new URL("../src/app/countries.ts",import.meta.url).href;
const code=stripTypeScriptTypes(readFileSync(url,"utf8")).replace('from "../app/countries"','from '+JSON.stringify(countryUrl));
const {rankStories,regionAffinity,editionCountry,dailyStories,topicMatch,mergeStoryCollections,storyScore}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const now=Date.parse("2026-12-25T00:00:00Z");
const piece=(id,region,category="Research",topics=["Machine learning"],publishedAt="2026-12-24T00:00:00Z")=>({id,region,category,topics,publishedAt,title:id,source:"Sample",url:"https://example.test/",cover:"research",intro:"Sample only",points:["Sample"],action:"Read"});
const base={country:"Indonesia",fields:["Computer science"],followed:[],interests:[],read:[],hidden:[],now};

test("profile country accepts code aliases and broad groups",()=>{
  assert.equal(editionCountry("Profile","ID"),"Indonesia");
  assert.equal(editionCountry("Profile","US"),"United States");
  assert.equal(editionCountry("Profile","unknown"),"Global");
  assert.equal(regionAffinity("India","Indonesia"),"regional");
  assert.equal(regionAffinity("Asia","Indonesia"),"regional");
  assert.equal(regionAffinity("Global","Indonesia"),"global");
  assert.equal(regionAffinity("United States","Indonesia"),"other");
});
test("regional selection mixes local, broader, and global while preserving other countries",()=>{
  const stories=[piece("us","United States"),piece("global","Global"),piece("in","India"),piece("id","Indonesia")];
  const ids=rankStories(stories,base).map(x=>x.id);
  assert.deepEqual(ids.slice(0,3),["id","in","global"]);
  assert.ok(ids.includes("us"));
});
test("recent research field and followed topics rank above unrelated old stories within the same region",()=>{
  const old=piece("old","Indonesia","Research",["Medicine"],"2025-01-01T00:00:00Z");
  const fresh=piece("fresh","Indonesia","AI",["Machine learning"]);
  const customized={...base,fields:["Machine learning researcher"],followed:["Machine learning"],interests:["AI"]};
  assert.ok(storyScore(fresh,customized)>storyScore(old,customized));
  assert.equal(topicMatch(fresh,["MACHINE LEARNING for climate"]),"Machine learning");
  assert.equal(topicMatch(piece("ai","Global","AI",["AI"]),["retail"]),undefined);
  assert.equal(rankStories([old,fresh],customized)[0].id,"fresh");
});
test("age bonus is not invented for undated guides and hidden stories are excluded",()=>{
  const fresh=piece("fresh","India"),guide={...piece("guide","India"),publishedAt:undefined};
  assert.ok(storyScore(fresh,base)>storyScore(guide,base));
  const ranked=rankStories([guide,fresh],{...base,hidden:["fresh"]});
  assert.deepEqual(ranked.map(x=>x.id),["guide"]);
});
test("daily cap counts unique completions and never includes already-read stories",()=>{
  const stories=["a","b","c","d","e"].map(id=>piece(id,"Global"));
  assert.equal(dailyStories(stories,[],[]).length,3);
  assert.deepEqual(dailyStories(stories,["a","b"],["a","a"]).map(s=>s.id),["c","d"]);
  assert.equal(dailyStories(stories,[],["a","b","c"]).length,0);
});
test("published records take precedence over legacy curated IDs without duplicate cards",()=>{
  const fresh=piece("same","India"),curated={...fresh,title:"Curated"};
  assert.deepEqual(mergeStoryCollections([fresh],[curated,piece("legacy","Global")]).map(s=>s.title),["same","legacy"]);
});

test('biologist sees biology and applied AI biology ahead of unrelated local AI news',()=>{const options={...base,fields:['Biologist'],interests:[],followed:[]};const stories=[piece('local-ai','Indonesia','AI',['AI']),piece('bio','Global','Research',['Biology']),piece('applied-bio','India','AI',['AI','Life sciences']),piece('bio-2','United States','Research',['Biotechnology'])];assert.deepEqual(rankStories(stories,options).slice(0,3).map(s=>s.id).sort(),['applied-bio','bio','bio-2']);});
test('daily digest avoids repeated long headlines and balances sources',()=>{
 const a={...piece('a','Global'),title:'A detailed analysis of coastal changes over thirty years'};
 const b={...a,id:'b',title:a.title+'!'};
 const c=piece('c','India'),d=piece('d','India'),e={...piece('e','India'),source:'Another journal'};
 assert.deepEqual(dailyStories([a,b,c,d,e],[],[]).map(x=>x.id),['a','c','e']);
 assert.deepEqual(dailyStories([a,b,c,d],[],[]).map(x=>x.id),['a','c','d']);
});
