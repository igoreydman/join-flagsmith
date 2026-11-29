// One owned review, exposed by capability; native authority remains in the existing agent.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {artifactHTML,portableReview} from './artifact.mjs';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../agent.mjs',import.meta.url));
export function publicStatus(room,accepted){
 const stage=room.archived?'archived':room.agentError?'error':room.status==='verified'?'verified':room.status==='applying'?'applying':['prepared','received'].includes(room.status)?(room.source?'prepared':'local_result'):accepted&&room.revision===accepted.revision?(room.waitingActors?.length?'waiting_contributors':'received'):accepted?'review_changed':'review';
 return {room:room.id,revision:room.revision,status:room.status,stage,native:!!room.source,waitingActors:room.waitingActors?.length??0,unresolved:room.result?.unresolved??0,submitted:!!accepted&&accepted.revision===room.revision,verification:room.verification?{at:room.verification.at,sha256:room.verification.sha256,sdk:room.verification.sdk,sdkStatus:room.verification.sdkStatus}:null};
}
function browserBridge(initial){
 const listeners=new Set();let accepted=!!initial.submitted,current=null,lastGood=null,timer=null,busy=false,etag=null;
 const messages={waiting_contributors:'Decision received. Waiting for the remaining contributors.',received:'Decision received. Waiting for the working agent.',prepared:'The reviewed result is prepared. Native publication is not verified.',local_result:'The local JSON result is ready. No native configuration was changed.',applying:'Native execution is in progress. Verification is pending.',verified:'Native read-back matched the reviewed result at the recorded time.',error:'The agent could not complete this step. It must inspect the current review before retrying.',archived:'This review is archived. Ask the agent to restore it before continuing.',review_changed:'The review changed. Inspect the fresh values before continuing.'};
 const states={waiting_contributors:'waiting',received:'waiting',prepared:'native-prepared',local_result:'local-result',applying:'waiting',verified:'native-verified',error:'error',archived:'error',review_changed:'review-changed'};
 function emit(value){current=value;for(const listener of listeners){try{listener(value);}catch(error){console.error('Join review state listener failed.');}}}
 function fromStatus(status){return {state:states[status.stage]??'review-changed',message:messages[status.stage]??'Inspect the current review before continuing.',submitted:!!status.submitted,revision:status.revision,room:status.room,native:status.native,receipt:status.review?.receipt,review:status.review,recoverable:status.stage==='review_changed',stage:status.stage};}
 function keepPolling(){if(!timer)timer=setInterval(poll,1000);}
 async function poll(refreshReview=false){if(busy)return current;busy=true;try{const response=await fetch(location.pathname+'/status',{cache:'no-store',headers:etag?{'If-None-Match':etag}:{},signal:AbortSignal.timeout(15000)});if(response.status===304){if(current?.recoverable&&lastGood)emit(lastGood);return current;}const status=await response.json();if(!response.ok){if(response.status===410){clearInterval(timer);timer=null;emit({state:'expired',message:status.error,submitted:accepted,recoverable:false});return current;}throw Error(status.error||'Status is unavailable.');}etag=response.headers.get('etag');if(status.stage==='review'&&!accepted&&!refreshReview){current=null;return current;}if(status.stage==='review'&&refreshReview)status.stage='review_changed';accepted=!!status.submitted;lastGood=fromStatus(status);emit(lastGood);if(['verified','archived','review_changed'].includes(status.stage)||status.stage==='local_result'&&status.status==='received'){clearInterval(timer);timer=null;}return current;}catch(error){emit({state:'error',message:accepted?'Connection interrupted. Your accepted decision is retained; reconnecting automatically.':'Cannot reach the review. Your local choices are retained.',submitted:accepted,recoverable:true});return current;}finally{busy=false;}}
 window.joinReviewTransport={
  label:'Continue with agent',
  async continue({decision}){if(accepted)throw Error('This decision was already received. Inspect its current result.');const response=await fetch(location.pathname+'/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(decision),signal:AbortSignal.timeout(25000)}),reply=await response.json();if(!response.ok){const error=Error(reply.error||'The decision was refused.');error.status=response.status;error.code=reply.code??'decision_refused';if(response.status===410)emit({state:'expired',message:error.message,submitted:false,recoverable:false});throw error;}accepted=true;const state={state:'accepted',message:messages.received,submitted:true,revision:reply.revision,room:decision.room};lastGood=state;emit(state);keepPolling();setTimeout(poll,0);return state;},
  subscribe(listener){if(typeof listener!=='function')throw Error('Provide a state listener.');listeners.add(listener);if(current)queueMicrotask(()=>{if(listeners.has(listener))listener(current);});return ()=>listeners.delete(listener);},
  status(){return current;},
  refresh(){etag=null;return poll(true);}
 };
 if(initial.stage!=='review'){lastGood=fromStatus(initial);current=lastGood;if(['received','waiting_contributors','prepared','applying','error'].includes(initial.stage)||initial.stage==='local_result'&&initial.status==='prepared')keepPolling();}
}
export async function startRemoteReview({roomId,base='http://localhost:4331',port=4389,cap=randomBytes(24).toString('hex'),stateFile=path.join(os.tmpdir(),'join-anywhere-state.json'),allowNative=false,key=process.env.JOIN_KEY??'',ttlMs=3600000}={}){
 if(!/^[a-f0-9-]{36}$/.test(roomId??'')||!['localhost','127.0.0.1'].includes(new URL(base).hostname)||!/^https?:$/.test(new URL(base).protocol))throw Error('Use an owned local review.');
 if(!/^[a-f0-9]{48}$/.test(cap))throw Error('A review capability must contain 24 random bytes encoded as lowercase hex.');
 if(!Number.isSafeInteger(ttlMs)||ttlMs<1)throw Error('Provide a positive expiry in milliseconds.');
 const headers=key?{Authorization:'Bearer '+key}:{},route='/review/'+cap,expiresAt=Date.now()+ttlMs;let inflight=false,accepted=null,events=[];
 try{const previous=JSON.parse(await fs.readFile(stateFile+'.events.json','utf8'));if(Array.isArray(previous))events=previous.filter(e=>e.room===roomId);accepted=events.at(-1)??null;}catch(error){if(error.code!=='ENOENT')throw error;}
 async function readRoom(){const r=await fetch(base+'/api/rooms/'+roomId,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('The private workspace cannot provide this review.');const room=await r.json();if(room.id!==roomId||(room.source&&!allowNative))throw Error('Native sharing requires explicit --allow-native.');return room;}
 await readRoom();
 async function persistEvents(){const temporary=stateFile+'.events.json.tmp';await fs.writeFile(temporary,JSON.stringify(events,null,2)+'\n',{mode:0o600});await fs.rename(temporary,stateFile+'.events.json');}
 function statusSnapshot(room,includeReview=false){const status=publicStatus(room,accepted);return {...status,...(status.stage==='review'&&!includeReview?{}:{review:portableReview(room)})};}
 async function render(room){const html=await artifactHTML(room),initial=JSON.stringify(statusSnapshot(room)).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');return '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Join · shared review</title></head><body style="margin:0"><script>('+browserBridge.toString()+')('+initial+');</script>'+html+'</body></html>';}
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
  const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  try{
   if(![route,route+'/status',route+'/decision'].includes(req.url)){res.writeHead(404);res.end('Not found');return;}
   if(Date.now()>=expiresAt){json(410,{error:'This temporary review link expired. Ask your agent for a new link.'});return;}
   if(req.method==='GET'&&req.url===route){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await render(await readRoom()));return;}
   if(req.method==='GET'&&req.url===route+'/status'){const snapshot=statusSnapshot(await readRoom(),true),etag='\"'+createHash('sha256').update(JSON.stringify({...snapshot,review:undefined})).digest('hex')+'\"';res.setHeader('ETag',etag);if(req.headers['if-none-match']===etag){res.writeHead(304);res.end();return;}json(200,snapshot);return;}
   if(req.method!=='POST'||req.url!==route+'/decision'){json(405,{error:'Method not allowed.'});return;}
   if(!req.headers['content-type']?.startsWith('application/json')){json(415,{error:'Send a JSON decision.'});return;}
   if(inflight){json(409,{error:'A decision is already being checked. Wait for its result.'});return;}
   inflight=true;
   try{const chunks=[];let bytes=0;req.setTimeout(15000,()=>req.destroy());for await(const part of req){bytes+=part.length;if(bytes>1000000)throw Error('Decision too large.');chunks.push(part);}const decision=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(decision.room!==roomId||decision.schema!=='join.review-decision/v1')throw Error('This decision belongs to another review.');const digest=createHash('sha256').update(JSON.stringify(decision)).digest('hex');
    if(accepted?.digest===digest){const fresh=await readRoom();if(fresh.revision!==accepted.revision||!['review','prepared','received','applying','verified'].includes(fresh.status)||fresh.archived)throw Error('This review changed after the accepted decision. Refresh the review.');await persistEvents();json(200,{status:'returned',revision:accepted.revision,nativeWrites:0,repeated:true});return;}
    const file=path.join(os.tmpdir(),'join-remote-decision-'+randomBytes(12).toString('hex')+'.json');let result;try{await fs.writeFile(file,JSON.stringify(decision),{mode:0o600,flag:'wx'});const output=await exec(process.execPath,[cli,'resume',file],{env:{...process.env,JOIN_URL:base,JOIN_KEY:key},encoding:'utf8',timeout:20000,maxBuffer:3000000});result=JSON.parse(output.stdout);}catch(error){throw Error('The current review refused this decision. Refresh it before retrying.');}finally{await fs.rm(file,{force:true});}
    accepted={id:randomBytes(12).toString('hex'),at:new Date().toISOString(),room:roomId,resultHash:decision.resultHash,revision:result.revision,status:result.status,nativeWrites:0,digest};events.push(accepted);await persistEvents();json(200,{status:'returned',revision:result.revision,nativeWrites:0});
   }finally{inflight=false;}
  }catch(error){if(!res.headersSent)json(409,{error:error.message});else res.end();}
 });
 server.requestTimeout=20000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 const actualPort=server.address().port,state={room:roomId,port:actualPort,cap,path:route,localURL:'http://127.0.0.1:'+actualPort+route,expiresAt:new Date(expiresAt).toISOString(),scope:'Temporary single-review capability. Holders can inspect exported values and return choices. Native credentials and other reviews are not exposed. An authorized agent must continue native execution.'};
 await fs.writeFile(stateFile,JSON.stringify(state,null,2)+'\n',{mode:0o600});
 return {server,state,close:()=>new Promise(resolve=>server.close(resolve))};
}
