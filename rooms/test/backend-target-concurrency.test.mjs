import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Rooms} from '../lib/store.mjs';

test('connection aliases for one native target serialize execution and re-review the losing source',async()=>{
  const directory=await fs.mkdtemp(path.join(tmpdir(),'join-owned-target-concurrency-'));
  try{
    let current={left:1,right:1},writes=0,active=0,maxActive=0;
    const rooms=await new Rooms(directory,{
      readSource:async()=>structuredClone(current),
      applySource:async(source,document)=>{
        active++;maxActive=Math.max(maxActive,active);
        await new Promise(resolve=>setTimeout(resolve,20));
        current=structuredClone(document);writes++;active--;
        return {document:structuredClone(current),sdk:true};
      },
    }).init();
    const prepared=[];
    for(const [connection,base,intention] of [
      ['owned-a','http://LOCALHOST:80/flagsmith/',{left:2,right:1}],
      ['owned-b','http://localhost/flagsmith',{left:1,right:2}],
    ]){
      let room=await rooms.create({title:connection,base:current,source:{connection,base,environment:'owned-mock-environment',feature:1},delivery:'native'});
      room=await rooms.propose(room.id,{actor:{id:connection,name:connection},document:intention});
      prepared.push(await rooms.prepare(room.id,{revision:room.revision}));
    }
    const results=await Promise.allSettled(prepared.map(room=>rooms.apply(room.id,{revision:room.revision,sha256:room.prepared.sha256})));
    assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
    assert.equal(results.filter(result=>result.status==='rejected'&&result.reason.code==='source_changed').length,1);
    assert.equal(maxActive,1);
    assert.equal(writes,1);
    const reopened=[...rooms.rooms.values()].find(room=>room.status==='review');
    assert(reopened);
    assert.deepEqual(rooms.view(reopened).result.document,{left:2,right:2});
    assert.equal(reopened.prepared,null);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
