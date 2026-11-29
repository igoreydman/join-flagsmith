import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {Rooms} from '../lib/store.mjs';import {buildReceipt,receiptHTML} from '../lib/receipt.mjs';import {openPractice} from '../lib/practice.mjs';import {hash} from '../lib/merge.mjs';
async function local(fn){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'join-receipt-'));try{await fn(await new Rooms(directory).init());}finally{await fs.rm(directory,{recursive:true,force:true});}}
test('portable receipt preserves exact competing intentions, independent edits and recorded verification scope without private records',async()=>local(async rooms=>{
 let room=await rooms.create({title:'Receipt contract',base:{workers:4,retries:2,logging:'warn'}});
 room=await rooms.propose(room.id,{actor:{id:'a',name:'Build',kind:'agent'},document:{workers:6,retries:2,logging:'info'},summary:'Build intent'});
 room=await rooms.propose(room.id,{actor:{id:'b',name:'Runtime',kind:'agent'},document:{workers:8,retries:3,logging:'warn'},summary:'Runtime intent'});
 const choice=room.result.conflicts[0].choices.find(c=>c.value===8);room=await rooms.resolve(room.id,{revision:room.revision,path:'/workers',choice:choice.id});
 const rich={...room,source:{projectName:'QA',featureName:'worker_configuration',token:'private-native-token',environment:'private-sdk-key'},receipts:{private:'private-agent-key'},verification:{at:'2026-11-29T01:02:03Z',sha256:room.result.sha256,sdk:false,sdkStatus:'not_applicable',sdkMessage:'Server-only flag',token:'private-native-token'}};
 const receipt=buildReceipt(rich,{exportedAt:'2026-11-29T02:00:00Z',origin:'http://localhost:4331'});
 assert.equal(receipt.schema,'join.review-receipt/v1');assert.deepEqual(receipt.result.document,{workers:8,retries:3,logging:'info'});assert.equal(receipt.result.sha256,hash(receipt.result.document));
 assert.equal(receipt.decisions[0].selected,choice.id);assert.deepEqual(receipt.decisions[0].choices.map(c=>c.value),[6,8,4]);assert.equal(receipt.contributors.length,2);assert.equal(receipt.changes.find(c=>c.path==='/retries').authors[0].name,'Runtime');assert.equal(receipt.verification.sdkStatus,'not_applicable');
 const json=JSON.stringify(receipt),html=receiptHTML(receipt);for(const secret of ['private-native-token','private-sdk-key','private-agent-key']){assert(!json.includes(secret));assert(!html.includes(secret));}assert(html.includes('Public SDK not applicable'));assert(html.includes('2026-11-29T01:02:03Z'));assert(html.includes('not continuous monitoring'));
}));
test('draft and practice exports never imply a native publication or resolved conflict',async()=>local(async rooms=>{
 const room=await openPractice(rooms);const receipt=buildReceipt(room);assert.equal(receipt.result.unresolved,1);assert.equal(receipt.review.practice,true);assert.equal(receipt.verification,null);
 const html=receiptHTML(receipt);assert(html.includes('Local practice'));assert(html.includes('Unresolved — baseline retained'));assert(html.includes('No native configuration was changed'));assert(!html.includes('Recorded native verification'));
}));
test('portable HTML escapes hostile authored text while its embedded JSON round-trips exactly',async()=>local(async rooms=>{
 const hostile='</script><img src=x onerror=alert(1)>&"';let room=await rooms.create({title:'Unsafe <title>',base:{text:'before'}});room=await rooms.propose(room.id,{actor:{id:'a',name:'<Contributor>'},document:{text:hostile},summary:hostile});
 const receipt=buildReceipt(room),html=receiptHTML(receipt);assert(!html.includes('<img src=x'));assert(html.includes('&lt;Contributor&gt;'));assert(html.includes("default-src 'none'"));assert.equal((html.match(/<script/g)||[]).length,1);
 const embedded=html.match(/<script type="application\/json" id="join-review-data">([\s\S]*?)<\/script>/)[1];assert.deepEqual(JSON.parse(embedded),receipt);assert.equal(JSON.parse(embedded).result.document.text,hostile);
}));
