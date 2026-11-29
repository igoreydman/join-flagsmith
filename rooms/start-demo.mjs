import {stock} from '../scripts/stock.mjs';
import {start} from './server.mjs';
import fs from 'node:fs/promises';import {fileURLToPath} from 'node:url';import path from 'node:path';import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),port=Number(process.env.PORT??4331);
try{
  try{const response=await fetch('http://localhost:'+port+'/api/status',{signal:AbortSignal.timeout(1000)});const status=await response.json();if(status.product==='join'){console.log('JOIN is already running: http://localhost:'+port);process.exit(0);}}catch{}
  let hasFixture=true;try{await fs.access(path.join(root,'.env.stock-demo.json'));}catch{hasFixture=false;}
  if(!hasFixture){
    let existing=false;try{existing=(await fetch('http://localhost:8004/health/liveness/',{signal:AbortSignal.timeout(1000)})).ok;}catch{}
    const volume=spawnSync('docker',['volume','inspect','flaggrid-stock_database'],{stdio:'ignore'});
    if(existing||volume.status===0)throw Error('An existing local fixture was found without this checkout’s private credentials. Use its original checkout, or connect it through a private JOIN_PROFILE. No Docker resources were changed.');
  }
  await stock();const result=await start({port,allowDemo:true});console.log('JOIN local preview: '+result.url);for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>result.server.close(()=>process.exit(0)));
}catch(error){console.error('Could not start the live sample. '+error.message);process.exitCode=1;}
