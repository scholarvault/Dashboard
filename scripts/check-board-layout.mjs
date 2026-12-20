import assert from "node:assert/strict";
import {pack} from "../src/app/pack.ts";

const h={ai:106,stories:116,agenda:86,numbers:62};
function board(ids,auto){
  return pack(ids.map(id=>({id,h:h[id],w:["ai","stories"].includes(id)?1:2})),3,{lookahead:auto?10:0,maxStretch:6});
}
for(const items of [board(["ai","stories","agenda","numbers"],true),board(["ai","agenda","stories","numbers"],false)]){
  const byId=Object.fromEntries(items.map(p=>[p.id,p]));
  assert.equal(byId.ai.row,0);
  assert.equal(byId.agenda.row,0);
  assert.equal(byId.stories.row,h.ai);
  assert.equal(byId.numbers.row,h.agenda);
}
let seed=42;
const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
for(const cols of [1,2,3])for(const lookahead of [0,10])for(let test=0;test<300;test++){
  const list=Array.from({length:1+random(28)},(_,id)=>({id:String(id),w:random(3)+1,h:30+random(140)}));
  const result=pack(list,cols,{lookahead,maxStretch:6});
  assert.equal(new Set(result.map(x=>x.id)).size,list.length);
  assert.equal(result[0].id,"0");
  if(!lookahead||cols===1)assert.deepEqual(result.map(x=>x.id),list.map(x=>x.id));
  const sky=Array(cols).fill(0);
  for(const item of result){
    assert.ok(item.col>=0&&item.col+item.w<=cols);
    for(let i=item.col;i<item.col+item.w;i++){
      assert.ok(sky[i]<=item.row);
      sky[i]=item.row+item.h+item.ext;
    }
  }
}
console.log("Passed desktop gap regression and 1,800 board layouts");
