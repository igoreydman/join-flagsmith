import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {fileURLToPath} from 'node:url';import {start} from '../server.mjs';import {startRemoteReview,publicStatus} from '../lib/remote-review.mjs';import {portableReview} from '../lib/artifact.mjs';import {hash,mergeDocuments} from '../lib/merge.mjs';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../agent.mjs',import.meta.url));
test('capability review returns real decisions once, wakes agent and reflects actual local continuation without native writes',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'join-remote-test-')),stateFile=path.join(directory,'capability.json'),service=await start({port:4497,host:'127.0.0.1',publicURL:'http://localhost:4497',password:false,directory:path.join(directory,'workspace')});let remote;
 const run=(args)=>exec(process.execPath,[cli,...args],{env:{...process.env,JOIN_URL:service.url,JOIN_KEY:'',JOIN_ACTOR:'test-reliability'},encoding:'utf8'});
 try{
  const opened=await service.rooms.create({title:'Controlled remote continuation',base:{worker:{concurrency:4,retries:2},logging:{structured:false}}});
  await service.rooms.propose(opened.id,{actor:{id:'a',name:'Capacity'},document:{worker:{concurrency:6,retries:2},logging:{structured:true}}});
  const room=await service.rooms.propose(opened.id,{actor:{id:'b',name:'Reliability'},document:{worker:{concurrency:8,retries:3},logging:{structured:false}}});
  remote=await startRemoteReview({roomId:room.id,base:service.url,port:0,stateFile});const url=remote.state.localURL;
  assert.equal((await fetch(url.replace(/.$/,'x'))).status,404);assert.equal((await fetch(url+'/status')).status,200);
  assert.equal((await fetch(url)).status,200);
  const portable=portableReview(room),conflict=room.result.conflicts[0],selected=conflict.choices.find(c=>c.actors.includes('b')).id,resolutions={[conflict.path]:selected},merged=mergeDocuments(room.base,portable.variants,resolutions);
  const decision={schema:'join.review-decision/v1',room:room.id,revision:room.revision,sourceHash:hash(room.current),baselineHash:hash(room.base),resolutions,resultHash:hash(merged.document),document:merged.document};
  const post=value=>fetch(url+'/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
  assert.equal((await post({...decision,resultHash:'wrong'})).status,409);assert.equal(service.rooms.get(room.id).revision,room.revision);
  const watcher=exec(process.execPath,[fileURLToPath(new URL('../scripts/watch-remote-review.mjs',import.meta.url)),stateFile],{env:{...process.env,JOIN_REMOTE_WAIT_MS:'10000'},encoding:'utf8'});await new Promise(r=>setTimeout(r,200));
  const returned=await post(decision);assert.equal(returned.status,200);const accepted=await returned.json();assert.equal(accepted.revision,room.revision+1);assert.equal(accepted.nativeWrites,0);
  const event=JSON.parse((await watcher).stdout);assert.equal(event.room,room.id);assert.equal(event.status,'decision_received');
  const acceptedStatusResponse=await fetch(url+'/status'),acceptedStatus=await acceptedStatusResponse.json();assert.equal(acceptedStatus.stage,'received');assert.equal(acceptedStatus.submitted,true);assert.equal(acceptedStatus.review.schema,'join.portable-review/v1');assert.equal(acceptedStatus.review.receipt.review.id,room.id);assert.equal((await fetch(url+'/status',{headers:{'If-None-Match':acceptedStatusResponse.headers.get('etag')}})).status,304);
  assert.equal((await(await post(decision)).json()).repeated,true);assert.equal(service.rooms.get(room.id).revision,accepted.revision);
  const revisionFile=path.join(directory,'revision.json');await fs.writeFile(revisionFile,JSON.stringify({revision:accepted.revision}));const prepared=JSON.parse((await run(['prepare',room.id,revisionFile])).stdout);assert.equal(prepared.status,'prepared');
  const localStatus=await(await fetch(url+'/status')).json();assert.equal(localStatus.stage,'local_result');assert.equal(localStatus.review.receipt.review.status,'prepared');assert.deepEqual(localStatus.review.receipt.result.document,{worker:{concurrency:8,retries:3},logging:{structured:true}});const received=JSON.parse((await run(['await',room.id])).stdout);assert.equal(received.target.provider,'local-json');assert.deepEqual(received.document,{worker:{concurrency:8,retries:3},logging:{structured:true}});
  assert.equal(service.workspace.connections.length,0);assert.equal(service.access.keys.length,0);
  await remote.close();remote=await startRemoteReview({roomId:room.id,base:service.url,port:0,stateFile});assert.equal((await(await fetch(remote.state.localURL+'/status')).json()).stage,'local_result');
  assert.equal((await fetch(remote.state.localURL+'/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(decision)})).status,200);
  assert.equal((await fs.stat(stateFile)).mode&0o777,0o600);assert.equal((await fs.stat(stateFile+'.events.json')).mode&0o777,0o600);
  assert.equal(publicStatus({...prepared,source:{},verification:null},null).stage,'prepared');assert.equal(publicStatus({...prepared,status:'verified',source:{},verification:{at:'now',sha256:'x',sdk:true}},null).stage,'verified');
  const expiring=await startRemoteReview({roomId:room.id,base:service.url,port:0,stateFile:path.join(directory,'expires.json'),ttlMs:5});await new Promise(r=>setTimeout(r,10));assert.equal((await fetch(expiring.state.localURL)).status,410);await expiring.close();
 }finally{if(remote)await remote.close();await new Promise(resolve=>service.server.close(resolve));await fs.rm(directory,{recursive:true,force:true});}
});
test('authenticated single-room export never exposes workspace keys and rejects cross-room, changed, archived and malformed requests',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'join-remote-auth-')),service=await start({port:4496,host:'127.0.0.1',publicURL:'http://localhost:4496',password:'owned-disposable-test-password',directory:path.join(directory,'workspace')});let remote;
 try{const access=await service.access.create({name:'Owned remote test',role:'editor',actorId:'owner'}),room=await service.rooms.create({title:'Owned private room',base:{limit:4}});await service.rooms.propose(room.id,{actor:{id:'owner',name:'Owner'},document:{limit:8}});const current=service.rooms.view(service.rooms.get(room.id));
  await assert.rejects(startRemoteReview({roomId:room.id,base:service.url,port:0,stateFile:path.join(directory,'no-key.json')}));
  await assert.rejects(startRemoteReview({roomId:room.id,base:service.url,port:0,stateFile:path.join(directory,'bad-cap.json'),key:access.token,cap:'weak'}));
  remote=await startRemoteReview({roomId:room.id,base:service.url,port:0,stateFile:path.join(directory,'auth.json'),key:access.token});const url=remote.state.localURL,html=await(await fetch(url)).text();assert(!html.includes(access.token));assert(!html.includes('owned-disposable-test-password'));assert.equal((await fetch(url+'/api/rooms')).status,404);assert.equal((await fetch(url+'/decision',{method:'POST',body:'{}'})).status,415);
  const decision={schema:'join.review-decision/v1',room:current.id,revision:current.revision,sourceHash:hash(current.current),baselineHash:hash(current.base),resolutions:{},resultHash:current.result.sha256,document:current.result.document};const post=d=>fetch(url+'/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});assert.equal((await post({...decision,room:'00000000-0000-0000-0000-000000000000'})).status,409);
  await service.rooms.propose(room.id,{actor:{id:'owner',name:'Owner'},document:{limit:9},replace:true,revision:1});assert.equal((await post(decision)).status,409);assert.equal(service.rooms.get(room.id).revision,2);
  await service.rooms.archive(room.id,{revision:2});assert.equal((await(await fetch(url+'/status')).json()).stage,'archived');assert.equal((await post({...decision,revision:2})).status,409);assert.equal(service.rooms.get(room.id).verification,undefined);
 }finally{if(remote)await remote.close();await new Promise(resolve=>service.server.close(resolve));await fs.rm(directory,{recursive:true,force:true});}
});
