import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Rooms} from '../lib/store.mjs';
import {hash} from '../lib/merge.mjs';

async function fixture(fn){
  const directory=await fs.mkdtemp(path.join(tmpdir(),'join-backend-recovery-'));
  try{await fn(directory);}finally{await fs.rm(directory,{recursive:true,force:true});}
}
async function preparedRoom(rooms,source){
  let room=await rooms.create({title:'Owned recovery test',base:{count:1},source});
  room=await rooms.propose(room.id,{actor:{id:'owner',name:'Owner'},document:{count:2},idempotencyKey:'owned-intention'});
  return rooms.prepare(room.id,{revision:room.revision});
}
async function failedRename(target,fn){
  const original=fs.rename;
  fs.rename=async(from,to)=>{if(to===target)throw Object.assign(Error('Injected storage failure'),{code:'ENOSPC'});return original(from,to);};
  try{await fn();}finally{fs.rename=original;}
}

test('archiving prevents a new handoff retrieval or prepare until restored',()=>fixture(async directory=>{
  const rooms=await new Rooms(directory).init();
  let room=await preparedRoom(rooms);
  await rooms.archive(room.id);
  await assert.rejects(rooms.receive(room.id),e=>e.code==='archived');
  await assert.rejects(rooms.prepare(room.id,{revision:room.revision}),e=>e.code==='archived');
  assert.equal(rooms.get(room.id).status,'prepared');
  await rooms.archive(room.id,false);
  assert.deepEqual((await rooms.receive(room.id)).document,{count:2});
  await rooms.archive(room.id);
  await assert.rejects(rooms.receive(room.id),e=>e.code==='archived');
}));

test('malformed proposal and prepared records are isolated without hiding healthy rooms',()=>fixture(async directory=>{
  const rooms=await new Rooms(directory).init();
  const healthy=await rooms.create({title:'Healthy',base:{count:1}});
  const malformed=await preparedRoom(rooms);
  const invalidProposal=structuredClone(rooms.get(malformed.id));invalidProposal.proposals=[{}];
  await fs.writeFile(path.join(directory,malformed.id+'.json'),JSON.stringify(invalidProposal));
  const other=await preparedRoom(rooms);
  const invalidPrepared=structuredClone(rooms.get(other.id));invalidPrepared.prepared.sha256='wrong';
  await fs.writeFile(path.join(directory,other.id+'.json'),JSON.stringify(invalidPrepared));
  const restored=await new Rooms(directory).init();
  assert.equal(restored.rooms.size,1);
  assert.equal(restored.view(restored.get(healthy.id)).title,'Healthy');
  assert.equal(restored.warnings.length,2);
  assert.equal(await fs.readFile(path.join(directory,malformed.id+'.json'),'utf8'),JSON.stringify(invalidProposal));
}));

test('failed proposal persistence restores the live room and permits a clean retry',()=>fixture(async directory=>{
  const rooms=await new Rooms(directory).init();
  const room=await rooms.create({title:'Persistence',base:{count:1}}),reference=rooms.get(room.id);
  const input={actor:{id:'owner',name:'Owner'},document:{count:2},idempotencyKey:'owned-intention'};
  await failedRename(path.join(directory,room.id+'.json'),async()=>{
    await assert.rejects(rooms.propose(room.id,input),e=>e.code==='ENOSPC');
  });
  assert.equal(rooms.get(room.id),reference);
  assert.equal(rooms.get(room.id).revision,0);
  assert.equal(rooms.get(room.id).proposals.length,0);
  assert.deepEqual(rooms.view(reference).result.document,{count:1});
  assert.equal((await new Rooms(directory).init()).get(room.id).proposals.length,0);
  assert.equal((await rooms.propose(room.id,input)).proposals.length,1);
}));

test('historical verified receipts without target metadata remain readable without rewriting their files',()=>fixture(async directory=>{
  let current={count:1};
  const rooms=await new Rooms(directory,{readSource:async()=>current}).init();
  let room=await preparedRoom(rooms,{name:'Historical mock'});
  current={count:2};room=await rooms.verify(room.id);
  const saved=structuredClone(rooms.get(room.id));delete saved.prepared.target;
  const serialized=JSON.stringify(saved),file=path.join(directory,room.id+'.json');
  await fs.writeFile(file,serialized);
  const restored=await new Rooms(directory).init();
  assert.equal(restored.warnings.length,0);
  assert.equal(restored.view(restored.get(room.id)).status,'verified');
  assert.equal(await fs.readFile(file,'utf8'),serialized);
}));

test('a receipt save failure retains the applying checkpoint and retry never repeats a native write',()=>fixture(async directory=>{
  let native={count:1},writes=0;
  const rooms=await new Rooms(directory,{
    readSource:async()=>structuredClone(native),
    applySource:async(source,document,{alreadyApplied})=>{
      if(!alreadyApplied){writes++;native=structuredClone(document);}
      return {document:structuredClone(native),sdk:true};
    },
  }).init();
  const room=await preparedRoom(rooms,{connection:'owned-mock',environment:'owned-mock',feature:1});
  const original=fs.rename;let saveCount=0;
  fs.rename=async(from,to)=>{
    if(to===path.join(directory,room.id+'.json')&&++saveCount===2)throw Object.assign(Error('Injected receipt save failure'),{code:'ENOSPC'});
    return original(from,to);
  };
  try{await assert.rejects(rooms.apply(room.id,{revision:room.revision,sha256:hash({count:2})}),e=>e.code==='ENOSPC');}finally{fs.rename=original;}
  assert.equal(writes,1);
  assert.equal(rooms.get(room.id).status,'applying');
  assert.equal((await new Rooms(directory).init()).get(room.id).status,'applying');
  const retried=await rooms.apply(room.id,{revision:room.revision,sha256:hash({count:2})});
  assert.equal(retried.status,'verified');
  assert.equal(retried.application.writeSkipped,true);
  assert.equal(writes,1);
}));
