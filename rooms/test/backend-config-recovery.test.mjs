import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Access} from '../lib/access.mjs';
import {Workspace} from '../lib/workspace.mjs';
import {Native} from '../lib/native.mjs';

async function fixture(fn){
  const directory=await fs.mkdtemp(path.join(tmpdir(),'join-owned-config-recovery-'));
  try{await fn(directory);}finally{await fs.rm(directory,{recursive:true,force:true});}
}
async function failFirstRename(file,fn){
  const original=fs.rename;let failed=false;
  fs.rename=async(from,to)=>{if(to===file&&!failed){failed=true;throw Object.assign(Error('Injected owned storage failure'),{code:'ENOSPC'});}return original(from,to);};
  try{await fn();}finally{fs.rename=original;}
  assert.equal(failed,true);
}
async function mockCatalog(fn){
  const original=Native.prototype.pages;
  Native.prototype.pages=async()=>[{id:1,name:'Owned mock project'}];
  try{await fn();}finally{Native.prototype.pages=original;}
}

test('a failed revocation preserves the committed capability until a successful retry',()=>fixture(async directory=>{
  const access=await new Access(directory).init();
  const key=await access.create({name:'Owned mock key',role:'viewer',actorId:'owned-reader'});
  await failFirstRename(access.file,async()=>{
    await assert.rejects(access.revoke(key.id),e=>e.code==='ENOSPC');
    assert.equal(access.list().length,1);
    assert.equal(access.authenticate({headers:{authorization:'Bearer '+key.token}}).actorId,'owned-reader');
  });
  assert.equal((await new Access(directory).init()).list().length,1);
  await access.revoke(key.id);
  assert.throws(()=>access.authenticate({headers:{authorization:'Bearer '+key.token}}),e=>e.code==='unauthorized');
  assert.equal((await new Access(directory).init()).list().length,0);
}));

test('concurrent capability creation does not persist a failed predecessor or lose the successful caller',()=>fixture(async directory=>{
  const access=await new Access(directory).init();let results;
  await failFirstRename(access.file,async()=>{
    results=await Promise.allSettled([
      access.create({name:'Must not be granted',role:'editor',actorId:'failed-editor'}),
      access.create({name:'Committed reader',role:'viewer',actorId:'committed-reader'}),
    ]);
  });
  assert.equal(results[0].status,'rejected');assert.equal(results[1].status,'fulfilled');
  assert.deepEqual(access.list().map(k=>k.actorId),['committed-reader']);
  const restored=await new Access(directory).init();
  assert.deepEqual(restored.list().map(k=>k.actorId),['committed-reader']);
  assert.equal(restored.authenticate({headers:{authorization:'Bearer '+results[1].value.token}}).role,'viewer');
}));

test('failed credential rotation leaves the previous committed connection active',()=>fixture(directory=>mockCatalog(async()=>{
  const workspace=await new Workspace(directory).init();
  const old=await workspace.connect({name:'Owned connection',base:'http://localhost:9',token:'owned-test-credential'});
  await failFirstRename(workspace.file,async()=>{
    await assert.rejects(workspace.connect({id:old.connection.id,name:'Uncommitted rotation',base:'http://localhost:9',token:'different-owned-test-credential'}),e=>e.code==='ENOSPC');
    assert.equal(workspace.get(old.connection.id).name,'Owned connection');
    assert.equal(workspace.get(old.connection.id).token,'owned-test-credential');
  });
  const restored=await new Workspace(directory).init();
  assert.equal(restored.get(old.connection.id).token,'owned-test-credential');
})));

test('concurrent connections persist only successful operations after a storage failure',()=>fixture(directory=>mockCatalog(async()=>{
  const workspace=await new Workspace(directory).init();let results;
  await failFirstRename(workspace.file,async()=>{
    results=await Promise.allSettled([
      workspace.connect({name:'Failed connection',base:'http://localhost:9',token:'owned-test-a'}),
      workspace.connect({name:'Committed connection',base:'http://localhost:10',token:'owned-test-b'}),
    ]);
  });
  assert.equal(results[0].status,'rejected');assert.equal(results[1].status,'fulfilled');
  assert.deepEqual(workspace.list().map(c=>c.name),['Committed connection']);
  assert.deepEqual((await new Workspace(directory).init()).list().map(c=>c.name),['Committed connection']);
})));

test('malformed saved access fails closed during startup and preserves its recovery file',()=>fixture(async directory=>{
  const file=path.join(directory,'access.json');
  for(const invalid of [{keys:[]},[{id:'broken',name:'Broken',role:'unknown',actorId:'broken',hash:'not-a-hash'}]]){
    const serialized=JSON.stringify(invalid);await fs.writeFile(file,serialized);
    await assert.rejects(new Access(directory).init(),/saved agent access/);
    assert.equal(await fs.readFile(file,'utf8'),serialized);
  }
}));

test('malformed saved connections fail during startup without losing the private recovery file',()=>fixture(async directory=>{
  const file=path.join(directory,'connections.json');
  for(const invalid of [{connections:[]},[{id:'broken',name:'Broken',base:'not-a-url',token:null}]]){
    const serialized=JSON.stringify(invalid);await fs.writeFile(file,serialized);
    await assert.rejects(new Workspace(directory).init(),/saved connections/);
    assert.equal(await fs.readFile(file,'utf8'),serialized);
  }
}));
