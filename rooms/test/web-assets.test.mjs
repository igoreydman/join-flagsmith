import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {start} from '../server.mjs';

test('hero and workspace entries serve every linked stylesheet and transitive browser module',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'join-web-assets-'));
 const probe=net.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
 const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const service=await start({port,directory,host:'127.0.0.1'});
 const origin=`http://localhost:${port}`,seen=new Set();
 async function asset(url,type){
  const absolute=new URL(url,origin);if(seen.has(absolute.href))return;seen.add(absolute.href);
  const response=await fetch(absolute);
  assert.equal(response.status,200,`Missing browser dependency ${absolute.pathname}`);
  assert.match(response.headers.get('content-type'),type);
  const content=await response.text();
  if(type.source==='javascript'){
   for(const match of content.matchAll(/(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/g)){
    if(match[1].startsWith('.'))await asset(new URL(match[1],absolute),/javascript/);
   }
  }
  return content;
 }
 try{
  for(const entry of ['/', '/?workspace=1']){
   const html=await asset(entry,/html/);
   for(const match of html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g))await asset(match[1],/css/);
   for(const match of html.matchAll(/<script[^>]+src="([^"]+)"/g))await asset(match[1],/javascript/);
  }
  assert(seen.has(origin+'/hero.js'),'Interactive introduction must be reachable from the default browser entry');
  assert(seen.has(origin+'/review-scene.js'),'Shared review must be reachable from actual browser entry');
  assert(seen.has(origin+'/artifact.css'));
  assert(seen.has(origin+'/review-shell.css'));
 }finally{await new Promise(resolve=>service.server.close(resolve));await fs.rm(directory,{recursive:true,force:true});}
});
