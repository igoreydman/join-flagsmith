import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {practiceSpec,practicePreview,openPractice} from '../lib/practice.mjs';
import {hash} from '../lib/merge.mjs';
import {Rooms} from '../lib/store.mjs';

const baseline={worker:{concurrency:4,retries:2},logging:{level:'warn'}};

test('practice returns independent data and two bounded contributor intentions',()=>{
  const spec=practiceSpec();
  assert.deepEqual(spec.base,baseline);
  assert.deepEqual(spec.expectedActors,spec.proposals.map(p=>p.actor.id));
  assert.deepEqual(spec.proposals.map(p=>p.actor.name),['Build agent','Runtime agent']);
  assert.deepEqual(spec.proposals[0].document,{worker:{concurrency:6,retries:2},logging:{level:'info'}});
  assert.deepEqual(spec.proposals[1].document,{worker:{concurrency:8,retries:3},logging:{level:'warn'}});
  assert.deepEqual(spec.proposals[0].changes.map(c=>c.path).sort(),['/logging/level','/worker/concurrency']);
  assert.deepEqual(spec.proposals[1].changes.map(c=>c.path).sort(),['/worker/concurrency','/worker/retries']);
  spec.base.worker.concurrency=99;
  spec.proposals[0].document.logging.level='error';
  spec.fields['/worker/concurrency'].label='Changed';
  spec.expectedActors.push('extra');
  const next=practiceSpec();
  assert.deepEqual(next.base,baseline);
  assert.equal(next.proposals[0].document.logging.level,'info');
  assert.equal(next.expectedActors.length,2);
  assert.notEqual(next.fields['/worker/concurrency'].label,'Changed');
});

test('preview preserves two independent edits and exposes one real unresolved choice',()=>{
  const preview=practicePreview();
  assert.deepEqual(preview.result.document,{worker:{concurrency:4,retries:3},logging:{level:'info'}});
  assert.equal(preview.result.unresolved,1);
  assert.equal(preview.result.conflicts.length,1);
  assert.equal(preview.result.conflicts[0].path,'/worker/concurrency');
  assert.deepEqual(preview.result.conflicts[0].choices.map(c=>c.value).sort((a,b)=>a-b),[4,6,8]);
  assert.equal(preview.result.conflicts[0].selected,null);
  assert.deepEqual(preview.result.changes.map(c=>c.path).sort(),['/logging/level','/worker/retries']);
  assert.equal(preview.result.sha256,hash(preview.result.document));
  preview.result.document.worker.retries=999;
  preview.result.conflicts[0].choices[0].value=999;
  assert.equal(practicePreview().result.document.worker.retries,3);
  assert.deepEqual(practicePreview().result.conflicts[0].choices.map(c=>c.value).sort((a,b)=>a-b),[4,6,8]);
});

test('each available choice resolves only the disagreement and retains independent edits',()=>{
  for(const choice of practicePreview().result.conflicts[0].choices){
    const selected=practicePreview(choice.id);
    assert.equal(selected.result.unresolved,0);
    assert.equal(selected.result.conflicts[0].selected,choice.id);
    assert.equal(selected.result.document.worker.concurrency,choice.value);
    assert.equal(selected.result.document.worker.retries,3);
    assert.equal(selected.result.document.logging.level,'info');
    assert.equal(selected.result.changes.length,3);
    assert.equal(selected.result.sha256,hash(selected.result.document));
    assert.deepEqual(selected.resolutions,{'/worker/concurrency':choice.id});
    assert.deepEqual(selected.base,baseline);
  }
});

test('invalid practice choices fail before any room can be created',async()=>{
  for(const choice of [null,6,8,'practice-build','unknown',{},[]]){
    assert.throws(()=>practicePreview(choice),e=>e.code==='invalid_practice_choice'&&e.status===400);
  }
  let created=false;
  await assert.rejects(openPractice({create(){created=true;}},'unknown'),e=>e.code==='invalid_practice_choice');
  assert.equal(created,false);
});

test('opening practice uses real local rooms and remains unsealed without any native access',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'join-practice-'));
  try{
    let nativeCalls=0,createInput;
    const unexpected=async()=>{nativeCalls++;throw Error('Practice must not access native services');};
    const rooms=await new Rooms(directory,{readSource:unexpected,readSDK:unexpected,applySource:unexpected}).init();
    const create=rooms.create.bind(rooms);
    rooms.create=async input=>{createInput=structuredClone(input);return create(input);};
    const room=await openPractice(rooms);
    assert.equal(createInput.practice,true);
    assert.equal(createInput.delivery,'agent');
    assert.equal(createInput.source,undefined);
    assert.deepEqual(createInput.expectedActors,practiceSpec().expectedActors);
    assert.equal(room.source,null);
    assert.equal(room.delivery,'agent');
    assert.equal(room.status,'review');
    assert.equal(room.prepared,null);
    assert.equal(room.proposals.length,2);
    assert.deepEqual(room.waitingActors,[]);
    assert.deepEqual(room.result,practicePreview().result);
    assert.equal(nativeCalls,0);
    const another=await openPractice(rooms);
    assert.notEqual(another.id,room.id);
    assert.deepEqual(another.base,baseline);
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('selected practice creates the same resolved room result as preview and can hand off locally',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'join-practice-'));
  try{
    const rooms=await new Rooms(directory).init();
    const choice=practicePreview().result.conflicts[0].choices.find(c=>c.value===8);
    let room=await openPractice(rooms,choice.id);
    assert.equal(room.revision,3);
    assert.deepEqual(room.result,practicePreview(choice.id).result);
    room=await rooms.prepare(room.id,{revision:room.revision});
    const handoff=await rooms.receive(room.id);
    assert.equal(handoff.target.provider,'local-json');assert.match(handoff.nextAction,/local|practice/i);assert.doesNotMatch(handoff.nextAction,/Apply through/);rooms.get(room.id).prepared.nextAction='Apply through the connected native endpoint';assert.match(rooms.view(rooms.get(room.id)).prepared.nextAction,/local|practice/i);assert.doesNotMatch((await rooms.receive(room.id)).nextAction,/Apply through/);
    assert.deepEqual(handoff.document,{worker:{concurrency:8,retries:3},logging:{level:'info'}});
    assert.equal(handoff.sha256,hash(handoff.document));
  }finally{await rm(directory,{recursive:true,force:true});}
});
