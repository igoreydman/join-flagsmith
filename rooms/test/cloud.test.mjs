import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {spawn,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cloud} from '../lib/cloud.mjs';

const owner='97f9cf38-9f86-492f-b056-a7b29675c433';
const publishableKey='sb_publishable_controlled_cloud_test';
const password='controlled-password-not-for-output';
const access='controlled-access-initial',refresh='controlled-refresh-initial';
const rotatedAccess='controlled-access-rotated',rotatedRefresh='controlled-refresh-rotated';
const external='controlled-environment-access';
const cli=fileURLToPath(new URL('../agent.mjs',import.meta.url));
async function fixture(fn){
 const cwd=await fs.mkdtemp(path.join(tmpdir(),'join-cloud-session-'));
 const previous=process.env.JOIN_SUPABASE_ACCESS_TOKEN;delete process.env.JOIN_SUPABASE_ACCESS_TOKEN;
 const state={requests:[],expired:false,unavailable:false};
 const server=http.createServer(async(req,res)=>{
  if(state.unavailable){req.socket.destroy();return;}
  let body='';for await(const chunk of req)body+=chunk;
  const data=body?JSON.parse(body):null;
  state.requests.push({method:req.method,path:req.url,authorization:req.headers.authorization,body:data});
  assert.equal(req.headers.apikey,publishableKey);
  const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(req.url==='/auth/v1/token?grant_type=password'){
   assert.equal(req.method,'POST');assert.deepEqual(data,{email:'owner@example.test',password});
   json(200,{access_token:access,refresh_token:refresh});
  }else if(req.url==='/auth/v1/token?grant_type=refresh_token'){
   assert.equal(req.method,'POST');assert.deepEqual(data,{refresh_token:refresh});
   json(200,{access_token:rotatedAccess,refresh_token:rotatedRefresh});
  }else if(req.url==='/auth/v1/user'){
   assert.equal(req.method,'GET');const token=req.headers.authorization;
   if(token==='Bearer '+access&&state.expired)json(401,{message:'expired'});
   else if([access,rotatedAccess,external].some(value=>token==='Bearer '+value))json(200,{id:owner,email:'owner@example.test'});
   else json(401,{message:'rejected'});
  }else if(req.url==='/auth/v1/logout'){
   assert.equal(req.method,'POST');res.writeHead(204);res.end();
  }else json(404,{message:'not found'});
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 const storage=await cloud({cwd});
 const sessionFile=path.join(cwd,'.join/cloud-session.json');
 const configure=()=>storage.configure({url,publishableKey});
 const login=()=>storage.login({email:'owner@example.test',password});
 const command=args=>new Promise((resolve,reject)=>{
  const env={...process.env};delete env.JOIN_SUPABASE_ACCESS_TOKEN;
  const child=spawn(process.execPath,[cli,'cloud',...args],{cwd,env,stdio:['ignore','pipe','pipe']});let stdout='',stderr='';
  child.stdout.on('data',value=>stdout+=value);child.stderr.on('data',value=>stderr+=value);child.on('error',reject);child.on('close',code=>resolve({code,stdout,stderr}));
 });
 try{await fn({cwd,state,storage,url,sessionFile,configure,login,command});}
 finally{if(previous===undefined)delete process.env.JOIN_SUPABASE_ACCESS_TOKEN;else process.env.JOIN_SUPABASE_ACCESS_TOKEN=previous;await new Promise(resolve=>server.close(resolve));await fs.rm(cwd,{recursive:true,force:true});}
}

test('consumer cloud configure/login emit no credentials and persist only private gitignored configuration/session',()=>fixture(async({cwd,url,sessionFile,command})=>{
 execFileSync('git',['init','-q'],{cwd});
 await fs.writeFile(path.join(cwd,'cloud-input.json'),JSON.stringify({url,publishableKey}));
 const configured=await command(['configure','cloud-input.json']);assert.equal(configured.code,0);assert.equal(JSON.parse(configured.stdout).status,'configured');
 await fs.writeFile(path.join(cwd,'account-input.json'),JSON.stringify({email:'owner@example.test',password}));
 const signedIn=await command(['login','account-input.json']);assert.equal(signedIn.code,0);assert.equal(JSON.parse(signedIn.stdout).owner,owner);
 const output=configured.stdout+configured.stderr+signedIn.stdout+signedIn.stderr;
 for(const secret of [publishableKey,password,access,refresh])assert.equal(output.includes(secret),false);
 const configFile=path.join(cwd,'.join/cloud.json');
 assert.deepEqual(JSON.parse(await fs.readFile(configFile,'utf8')),{url,publishableKey});
 assert.deepEqual(JSON.parse(await fs.readFile(sessionFile,'utf8')),{accessToken:access,refreshToken:refresh});
 for(const file of [configFile,sessionFile])assert.equal((await fs.stat(file)).mode&0o777,0o600);
 const ignored=execFileSync('git',['check-ignore','.join/cloud.json','.join/cloud-session.json'],{cwd,encoding:'utf8'}).trim().split('\n');
 assert.deepEqual(ignored,['.join/cloud.json','.join/cloud-session.json']);
 assert.equal((await fs.readFile(sessionFile,'utf8')).includes(password),false);
}));

test('expired identity refreshes once, rotates both tokens and a fresh client reuses the persisted session',()=>fixture(async({state,storage,cwd,sessionFile,configure,login})=>{
 await configure();await login();state.expired=true;
 const vault=await storage.client();assert.equal(vault.accessToken,rotatedAccess);assert.equal(vault.refreshToken,rotatedRefresh);assert.equal(vault.user.id,owner);
 assert.deepEqual(JSON.parse(await fs.readFile(sessionFile,'utf8')),{accessToken:rotatedAccess,refreshToken:rotatedRefresh});
 const restarted=await cloud({cwd}),next=await restarted.client();assert.equal(next.user.id,owner);assert.equal(next.accessToken,rotatedAccess);
 assert.equal(state.requests.filter(request=>request.path.includes('grant_type=refresh_token')).length,1);
 assert.ok(state.requests.some(request=>request.path==='/auth/v1/user'&&request.authorization==='Bearer '+rotatedAccess));
 assert.equal((await fs.stat(sessionFile)).mode&0o777,0o600);
}));

test('explicit environment access token is used without persisting or overwriting a saved session',()=>fixture(async({storage,sessionFile,configure,login,state})=>{
 await configure();process.env.JOIN_SUPABASE_ACCESS_TOKEN=external;
 assert.equal((await storage.client()).user.id,owner);
 await assert.rejects(fs.stat(sessionFile),error=>error.code==='ENOENT');
 delete process.env.JOIN_SUPABASE_ACCESS_TOKEN;await login();const saved=await fs.readFile(sessionFile,'utf8');
 process.env.JOIN_SUPABASE_ACCESS_TOKEN=external;const vault=await storage.client();assert.equal(vault.accessToken,external);
 assert.equal(await fs.readFile(sessionFile,'utf8'),saved);
 assert.equal(state.requests.filter(request=>request.path.includes('grant_type=refresh_token')).length,0);
}));

test('successful logout revokes remote session and removes local credentials',()=>fixture(async({state,storage,sessionFile,configure,login})=>{
 await configure();await login();assert.deepEqual(await storage.logout(),{status:'signed_out'});
 await assert.rejects(fs.stat(sessionFile),error=>error.code==='ENOENT');
 const requests=state.requests.filter(request=>request.path==='/auth/v1/logout');assert.equal(requests.length,1);assert.equal(requests[0].authorization,'Bearer '+access);
}));

test('logout removes local credentials even when the Auth provider is unreachable and reports the remote failure',()=>fixture(async({state,storage,sessionFile,configure,login})=>{
 await configure();await login();state.unavailable=true;
 await assert.rejects(storage.logout(),error=>error.code==='unreachable');
 await assert.rejects(fs.stat(sessionFile),error=>error.code==='ENOENT');
}));
