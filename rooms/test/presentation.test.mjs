import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {start} from '../server.mjs';

test('normal Join has no development configuration; optional adapter changes presentation without changing review authority',async()=>{
  const directory=await fs.mkdtemp(path.join(tmpdir(),'join-presentation-'));
  const normal=await start({port:4791,directory:path.join(directory,'normal'),password:false,host:'127.0.0.1',publicURL:'http://localhost:4791'});
  let adapted;const events=[];let setting={guidance:'inline',secret:'must-never-be-exposed'};
  try{
    const create=async service=>(await fetch(service.url+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Own application settings',base:{guidance:'old',logging:false}})})).json();
    const room=await create(normal);
    assert.equal(Object.hasOwn(await(await fetch(normal.url+'/api/rooms/'+room.id)).json(),'presentation'),false);
    adapted=await start({port:4792,directory:path.join(directory,'adapted'),password:false,host:'127.0.0.1',publicURL:'http://localhost:4792',reviewPresentation:async()=>{if(setting instanceof Error)throw setting;return setting;},onReviewEvent:event=>{events.push(event);throw Error('observer failure must not block a review');}});
    const own=await create(adapted);
    const read=async()=>{const response=await fetch(adapted.url+'/api/rooms/'+own.id);assert.equal(response.status,200);return response.json();};
    let view=await read();assert.deepEqual(view.presentation,{guidance:'inline'});assert.equal(JSON.stringify(view).includes('must-never-be-exposed'),false);
    setting={guidance:'on_demand'};assert.deepEqual((await read()).presentation,setting);
    setting={guidance:'invalid'};assert.equal(Object.hasOwn(await read(),'presentation'),false);
    setting=Error('provider is down');assert.equal(Object.hasOwn(await read(),'presentation'),false);
    const submit=await fetch(adapted.url+'/api/rooms/'+own.id+'/proposals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({actor:{id:'developer',name:'Developer'},document:{guidance:'new',logging:false}})});
    assert.equal(submit.status,200);view=await submit.json();
    const prepared=await fetch(adapted.url+'/api/rooms/'+own.id+'/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:view.revision})});assert.equal(prepared.status,200);
    const receipt=await(await fetch(adapted.url+'/api/rooms/'+own.id+'/result')).json();assert.equal(receipt.document.guidance,'new');assert.equal(receipt.document.logging,false);
    assert.ok(events.some(x=>x.event==='review_prepared'));assert.ok(events.some(x=>x.event==='result_received'));
    assert.equal(events.some(x=>JSON.stringify(x).includes('secret')),false);
  }finally{await Promise.all([normal,adapted].filter(Boolean).map(s=>new Promise(r=>s.server.close(r))));await fs.rm(directory,{recursive:true,force:true});}
});
