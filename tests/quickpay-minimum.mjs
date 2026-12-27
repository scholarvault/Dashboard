import assert from 'node:assert/strict';
import {createQuickPayLink,updateQuickPayLink} from '../worker/quickpay.ts';
const db={from(){throw new Error('reached database')}};
for (const amount of [0,1,9.99,-1,"nan",10,10.01]) {
 for (const call of [()=>createQuickPayLink(db,{title:'Testing',amount},'qa'),()=>updateQuickPayLink(db,'qa',{amount})]) {
   if (amount >= 10) await assert.rejects(call,/reached database/);
   else assert.match((await call()).error,/₹10/);
 }
}
console.log('QuickPay minimum enforced on create and update');
