import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {start} from '../server.mjs';

async function fixture(fn){
  const directory=await fs.mkdtemp(path.join(tmpdir(),'join-owned-lock-recovery-'));
  try{await fn(directory);}finally{await fs.rm(directory,{recursive:true,force:true});}
}
const launch=directory=>start({port:0,host:'127.0.0.1',directory,password:false});
const close=server=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));

test('a retained lock containing this new process PID recovers without accepting a second live owner',()=>fixture(async directory=>{
  const lock=path.join(directory,'server.lock');
  await fs.writeFile(lock,String(process.pid));
  const first=await launch(directory);
  try{
    assert.equal(first.server.listening,true);
    await assert.rejects(launch(directory),/owns this data directory/);
    assert.equal(await fs.readFile(lock,'utf8'),String(process.pid));
  }finally{await close(first.server);}
  const restarted=await launch(directory);
  await close(restarted.server);
}));

test('a different live process remains the owner and its lock is not removed',()=>fixture(async directory=>{
  assert.notEqual(process.ppid,process.pid);process.kill(process.ppid,0);
  const lock=path.join(directory,'server.lock'),owner=String(process.ppid);
  await fs.writeFile(lock,owner);
  await assert.rejects(launch(directory),/owns this data directory/);
  assert.equal(await fs.readFile(lock,'utf8'),owner);
}));

test('simultaneous starts after a retained self-PID lock admit exactly one process-local owner',()=>fixture(async directory=>{
  await fs.writeFile(path.join(directory,'server.lock'),String(process.pid));
  const results=await Promise.allSettled([launch(directory),launch(directory)]);
  const opened=results.filter(result=>result.status==='fulfilled');
  try{
    assert.equal(opened.length,1);
    assert.equal(results.filter(result=>result.status==='rejected').length,1);
  }finally{await Promise.all(opened.map(result=>close(result.value.server)));}
}));
