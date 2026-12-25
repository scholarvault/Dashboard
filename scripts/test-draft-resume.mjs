import assert from "node:assert/strict";
import {saveAbstractDraft,readAbstractDraft,clearAbstractDraft,listAbstractDrafts,chooseReviewDraft,reviewDraftKey} from "../src/app/convenience/drafts.ts";
class Storage{
 constructor(){this.data=new Map()}
 get length(){return this.data.size}
 getItem(k){return this.data.get(k)??null}
 setItem(k,v){this.data.set(k,String(v))}
 removeItem(k){this.data.delete(k)}
 key(i){return [...this.data.keys()][i]??null}
}
Object.defineProperty(globalThis,"localStorage",{value:new Storage(),configurable:true});
Object.defineProperty(globalThis,"sessionStorage",{value:new Storage(),configurable:true});
const draft={title:"Synthetic private title",abstract:"Synthetic private body",keywords:["x"],track:"t",type:"abstract"};
localStorage.setItem("sv:draft:legacy",JSON.stringify(draft));
saveAbstractDraft({user:"a"},"conference",draft);
assert.equal(readAbstractDraft({user:"a"},"conference").title,draft.title);
assert.equal(readAbstractDraft({user:"b"},"conference").title,undefined);
assert.deepEqual(listAbstractDrafts("b"),[]);
assert.deepEqual(listAbstractDrafts("a"),["conference"]);
assert.equal(readAbstractDraft({user:"a"},"legacy").title,undefined);
saveAbstractDraft({user:null},"conference",{...draft,title:"Guest"});
assert.equal(readAbstractDraft({user:null},"conference").title,"Guest");
assert.equal(readAbstractDraft({user:"a"},"conference").title,draft.title);
assert.equal(readAbstractDraft({user:"b"},"conference").title,undefined);
clearAbstractDraft({user:"a"},"conference");
assert.deepEqual(listAbstractDrafts("a"),[]);
assert(localStorage.getItem("sv:draft:legacy"));
assert.notEqual(reviewDraftKey("a","assignment"),reviewDraftKey("b","assignment"));
const server={notes:["synthetic server"]},local={notes:["synthetic local edit"]};
assert.deepEqual(chooseReviewDraft({revision:"v1",draft:local},server,"v1"),{draft:local,conflict:false});
assert.deepEqual(chooseReviewDraft({revision:"v1",draft:local},server,"v2"),{draft:server,conflict:true});
assert.deepEqual(chooseReviewDraft({revision:null,draft:local},server,null),{draft:local,conflict:false});
assert.deepEqual(chooseReviewDraft({revision:null,draft:local},server,undefined),{draft:server,conflict:true});
assert.deepEqual(chooseReviewDraft(null,server,"v1"),{draft:server,conflict:false});
console.log("PASS account-scoped abstract save/restore/clear, guest isolation, legacy retention, matching review revision resume and conflicting server priority");
