import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';import {tmpdir} from 'node:os';import http from 'node:http';
import {start} from '../server.mjs';import {Native} from '../lib/native.mjs';
const listen=(s,p)=>new Promise(resolve=>s.listen(p,'127.0.0.1',resolve));const close=s=>new Promise(resolve=>s.close(resolve));
test('dynamic project discovery, human/agent execution, access and restart operate beyond the sample',async()=>{
 const directory=await fs.mkdtemp(path.join(tmpdir(),'join-workspace-'));let value={retrieval:{top_k:6},citation:false},enabled=false,writes=0,minimumApprovals=null,serverOnly=false,projectHide=false,environmentHide=null,sdkCalls=0,sdkMismatch=false;
 const token='private-native-token-for-tests';const environment='private-environment-key';let foreignRequests=0;
 const native=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost:4341');const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  if(url.pathname==='/foreign'){foreignRequests++;return send(200,[]);}
  if(url.pathname==='/api/v1/flags/'){sdkCalls++;if(serverOnly||(environmentHide??projectHide))return send(404,{});assert.equal(req.headers['x-environment-key'],environment);return send(200,{feature_state_value:JSON.stringify(sdkMismatch?{stale:true}:value)});}
  if(req.headers.authorization!=='Token '+token)return send(403,{detail:'Denied'});
  if(url.pathname==='/api/v1/projects/')return send(200,url.searchParams.has('page')?{results:[{id:2,name:'Second project'}],next:null}:{results:[{id:1,name:'Research engine',hide_disabled_flags:projectHide}],next:'http://localhost:4341/api/v1/projects/?page=2'});
  if(url.pathname==='/api/v1/environments/')return send(200,[{id:4,name:'Preview',api_key:environment,minimum_change_request_approvals:minimumApprovals,use_v2_feature_versioning:false,hide_disabled_flags:environmentHide}]);
  if(url.pathname==='/api/v1/projects/1/features/')return send(200,[{id:7,name:'retrieval_settings',is_server_key_only:serverOnly}]);
  if(url.pathname.includes('/featurestates/'))return send(200,[{id:11,feature:7,feature_state_value:JSON.stringify(value),enabled}]);
  if(url.pathname.startsWith('/api/__future__/')){
   if(req.method==='PATCH'&&minimumApprovals!==null)return send(409,{code:'change_requests_enabled'});
   if(req.method==='PATCH'){let text='';for await(const chunk of req)text+=chunk;const body=JSON.parse(text);assert.deepEqual(Object.keys(body),['environment_default']);assert.deepEqual(Object.keys(body.environment_default),['value']);value=JSON.parse(body.environment_default.value.value);writes++;}
   return send(200,{environment_default:{enabled,value:{type:'string',value:JSON.stringify(value)},variants:[]},segment_overrides:[]});
  }
  return send(404,{});
 });
 await listen(native,4341);let service=await start({port:4342,directory,host:'127.0.0.1',publicURL:'http://localhost:4342',password:'a-long-workspace-password'});let cookie;
 async function api(route,method='GET',body,key){const r=await fetch('http://localhost:4342'+route,{method,headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:cookie?{Cookie:cookie,Origin:'http://localhost:4342'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')};}
 try{
  assert.equal((await api('/api/rooms')).status,401);
  const login=await api('/api/login','POST',{password:'a-long-workspace-password'});assert.equal(login.status,200);cookie=login.cookie.split(';')[0];
  const connected=await api('/api/connections','POST',{base:'http://localhost:4341',name:'Research instance',token,authScheme:'Token'});assert.equal(connected.status,201);assert.equal(connected.data.projects.length,2);const id=connected.data.connection.id;
  assert(!JSON.stringify((await api('/api/connections')).data).includes(token));
  const environments=await api('/api/connections/'+id+'/environments?project=1');assert.equal(environments.data[0].name,'Preview');assert(!JSON.stringify(environments.data).includes(environment));
  const flags=await api('/api/connections/'+id+'/flags?project=1&environment=4');assert.equal(flags.data[0].name,'retrieval_settings');assert.equal(flags.data[0].supported,true);assert.deepEqual(flags.data[0].target,{connection:id,project:1,environment:4,flag:7});
  const key=(await api('/api/keys','POST',{name:'Indexer',role:'editor',actorId:'indexer'})).data;
  const viewer=(await api('/api/keys','POST',{name:'Observer',role:'viewer'})).data;
  assert.equal((await api('/api/connections','POST',{name:'Blocked'},key.token)).status,403);
  assert.equal((await api('/api/rooms','POST',{title:'Forbidden',base:{}},viewer.token)).status,403);
  let room=(await api('/api/rooms','POST',{title:'Tune retrieval',target:{connection:id,project:1,environment:4,flag:'retrieval_settings'},delivery:'native'})).data;
  assert.equal(room.source.environmentName,'Preview');assert.equal(room.fields['/retrieval/top_k'].label,'Top k');assert(!JSON.stringify(room).includes(environment));
  assert.equal((await api('/api/rooms/'+room.id+'/proposals','POST',{actor:{id:'impostor',name:'Other'},document:{retrieval:{top_k:8},citation:false}},key.token)).status,403);
  room=(await api('/api/rooms/'+room.id+'/proposals','POST',{actor:{id:'indexer',name:'Indexer'},document:{retrieval:{top_k:8},citation:false}},key.token)).data;
  room=(await api('/api/rooms/'+room.id+'/proposals','POST',{actor:{id:'human',name:'Researcher',kind:'human'},document:{retrieval:{top_k:6},citation:true}})).data;
  assert.equal((await api('/api/rooms/'+room.id+'/apply','POST',{revision:room.revision,sha256:room.result.sha256},key.token)).status,403);
  const pendingId=room.id;await close(service.server);service=await start({port:4342,directory,host:'127.0.0.1',publicURL:'http://localhost:4342',password:'a-long-workspace-password'});cookie=undefined;
  assert.equal((await api('/api/me',undefined,undefined,key.token)).status,200);
  cookie=(await api('/api/login','POST',{password:'a-long-workspace-password'})).cookie.split(';')[0];room=(await api('/api/rooms/'+pendingId)).data;
  const result=await api('/api/rooms/'+room.id+'/apply','POST',{revision:room.revision,sha256:room.result.sha256});assert.equal(result.status,200);assert.equal(result.data.status,'verified');assert.equal(result.data.verification.sdk,true);assert.deepEqual(value,{retrieval:{top_k:8},citation:true});assert.equal(enabled,false);assert.equal(writes,1);
  await api('/api/rooms/'+room.id+'/apply','POST',{revision:room.revision,sha256:room.result.sha256});assert.equal(writes,1);
  minimumApprovals=0;
  let protectedRoom=(await api('/api/rooms','POST',{title:'Protected review',target:{connection:id,project:1,environment:4,feature:7},delivery:'native'})).data;
  assert.equal(protectedRoom.source.requiresApproval,true);
  protectedRoom=(await api('/api/rooms/'+protectedRoom.id+'/proposals','POST',{actor:{id:'human',name:'Owner'},document:{retrieval:{top_k:10},citation:true}})).data;
  const protectedResult=await api('/api/rooms/'+protectedRoom.id+'/apply','POST',{revision:protectedRoom.revision,sha256:protectedRoom.result.sha256});
  assert.equal(protectedResult.status,200);assert.equal(protectedResult.data.nativeRequired,true);assert.equal(protectedResult.data.status,'prepared');assert.equal(writes,1);assert.equal(value.retrieval.top_k,8);
  minimumApprovals=null;
  for(const mode of ['server-only','hidden-by-project','environment-override']){
   serverOnly=mode==='server-only';projectHide=mode!=='server-only';environmentHide=mode==='environment-override'?false:null;
   const catalog=await api('/api/connections/'+id+'/flags?project=1&environment=4');const expectedSDK=mode==='environment-override';
   assert.equal(catalog.data[0].sdkVerification.status,expectedSDK?'expected':'not_applicable');
   let scoped=(await api('/api/rooms','POST',{title:'SDK visibility '+mode,target:catalog.data[0].target,delivery:'native'})).data;
   const intended=structuredClone(value);intended.retrieval.top_k++;
   scoped=(await api('/api/rooms/'+scoped.id+'/proposals','POST',{actor:{id:'human',name:'Owner'},document:intended})).data;
   const sdkBefore=sdkCalls;const applied=await api('/api/rooms/'+scoped.id+'/apply','POST',{revision:scoped.revision,sha256:scoped.result.sha256});
   assert.equal(applied.status,200);assert.equal(applied.data.status,'verified');assert.equal(applied.data.verification.sdk,expectedSDK);assert.equal(applied.data.verification.sdkStatus,expectedSDK?'verified':'not_applicable');assert.equal(sdkCalls-sdkBefore,expectedSDK?1:0);
   const verifiedAgain=await api('/api/rooms/'+scoped.id+'/verify','POST',{});assert.equal(verifiedAgain.data.verification.sdk,expectedSDK);
  }
  sdkMismatch=true;
  let pending=(await api('/api/rooms','POST',{title:'Expected SDK mismatch',target:{connection:id,project:1,environment:4,flag:7},delivery:'native'})).data;
  const next=structuredClone(value);next.retrieval.top_k++;
  pending=(await api('/api/rooms/'+pending.id+'/proposals','POST',{actor:{id:'human',name:'Owner'},document:next})).data;
  const mismatch=await api('/api/rooms/'+pending.id+'/apply','POST',{revision:pending.revision,sha256:pending.result.sha256});assert.equal(mismatch.status,409);assert.equal(mismatch.data.code,'sdk_pending');
  const writesAfterMismatch=writes;assert.equal((await api('/api/rooms/'+pending.id+'/verify','POST',{})).status,409);assert.equal(writes,writesAfterMismatch);
  sdkMismatch=false;assert.equal((await api('/api/rooms/'+pending.id+'/verify','POST',{})).data.status,'verified');assert.equal(writes,writesAfterMismatch);
  assert.equal((await api('/api/connections/'+id,'DELETE')).status,200);
  assert.equal((await api('/api/connections/'+id+'/flags?project=1&environment=4')).status,409);
  const restored=await api('/api/connections','POST',{id,name:'Restored instance',base:'http://localhost:4341',token,authScheme:'Token'});assert.equal(restored.data.connection.id,id);
  assert.equal((await api('/api/connections/'+id+'/flags?project=1&environment=4')).status,200);
  assert.equal((await api('/api/connections','POST',{id,name:'Wrong target',base:'https://different.invalid',token})).status,400);
  await api('/api/keys/'+key.id,'DELETE');assert.equal((await api('/api/me','GET',undefined,key.token)).status,401);
  const oldCookie=cookie;await api('/api/logout','POST',{});cookie=oldCookie;assert.equal((await api('/api/me')).status,401);
  assert.equal(foreignRequests,0);
 }finally{await close(service.server);await close(native);await fs.rm(directory,{recursive:true,force:true});}
});
test('pagination refuses external origins and embedded credentials',async()=>{
 assert.throws(()=>new Native({base:'http://user:secret@localhost',token:'x'}),/embedded credentials/);
 const client=new Native({base:'http://localhost:4341',token:'x'});client.request=async()=>({results:[],next:'https://other.invalid/api/v1/projects/'});await assert.rejects(client.pages('projects/'),/pagination target/);
});

test('split UTF8 request chunks retain non-ASCII configuration values',async()=>{const directory=await fs.mkdtemp(path.join(tmpdir(),'join-unicode-'));const service=await start({port:4348,directory,host:'127.0.0.1',publicURL:'http://localhost:4348',password:false});try{const text='🚀 café 東京';const bytes=Buffer.from(JSON.stringify({title:'Unicode review',base:{message:text}}));const at=bytes.indexOf(Buffer.from('🚀'))+2;const response=await new Promise((resolve,reject)=>{const req=http.request('http://localhost:4348/api/rooms',{method:'POST',headers:{'Content-Type':'application/json','Content-Length':bytes.length}},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(body)}));});req.on('error',reject);req.write(bytes.subarray(0,at));setTimeout(()=>req.end(bytes.subarray(at)),10);});assert.equal(response.status,201);assert.equal(response.body.base.message,text);}finally{await close(service.server);await fs.rm(directory,{recursive:true,force:true});}});
