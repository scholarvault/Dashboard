import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { GUIDES, GUIDE_GROUPS, guideFor, searchGuides } from '../src/app/help/guide-catalog.ts';
const researcher=readFileSync(new URL('../src/app/pages.tsx',import.meta.url),'utf8').split('researcher: {')[1].split('organizer: {')[0];
test('one guide per implemented researcher page',()=>{
 assert.equal(GUIDES.length,13);
 assert.equal(new Set(GUIDES.map(g=>g.page)).size,GUIDES.length);
 for(const g of GUIDES){assert.match(researcher,new RegExp('\\b'+g.page+': \\{ kind:'));assert.equal(g.steps.length,3);assert.ok(g.result&&g.caution);assert.ok(GUIDE_GROUPS.includes(g.group));assert.equal(guideFor(g.page),g)}
 assert.equal(guideFor('home'),undefined);assert.equal(guideFor('money'),undefined);
});
test('search finds relevant tasks, including limits and tool names',()=>{
 assert.ok(searchGuides('citation audit').some(g=>g.page==='cite'));
 assert.ok(searchGuides('ORCID').some(g=>g.page==='map'));
 assert.ok(searchGuides('conference shortlist').some(g=>g.page==='conferences'));
 assert.equal(searchGuides('not-an-actual-tool-123').length,0);assert.equal(searchGuides('').length,13);
});
test('further reading stays on canonical ScholarVault sites',()=>{
 for(const guide of GUIDES)for(const item of guide.related??[]){const u=new URL(item.href);assert.equal(u.protocol,'https:');assert.ok(['www.scholarvault.in','thescholarvault.com'].includes(u.hostname));assert.ok(['article','legal','conference-finder','conference-finder-india'].includes(u.pathname.split('/')[1]));}
});
