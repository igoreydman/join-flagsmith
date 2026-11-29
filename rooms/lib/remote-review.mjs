// One owned review, exposed by capability; native authority remains in the existing agent.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {artifactHTML} from './artifact.mjs';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../agent.mjs',import.meta.url));
const continuation="if(window.openai?.sendFollowUpMessage){await window.openai.sendFollowUpMessage({prompt,title:'Continue the reviewed changes'});notice='Sent to your agent. Native changes have not been made by this view.';}else{await navigator.clipboard.writeText(prompt);notice='Agent task copied. Give it to the agent already working on your project.';}";
const fallback="catch{download(decision,'join-'+r.review.id+'-decision.json');notice='Exported the decision for your agent; direct continuation is unavailable here.';}";
export function publicStatus(room,accepted){
 const stage=room.archived?'archived':room.agentError?'error':room.status==='verified'?'verified':room.status==='applying'?'applying':['prepared','received'].includes(room.status)?(room.source?'prepared':'local_result'):accepted&&room.revision===accepted.revision?(room.waitingActors?.length?'waiting_contributors':'received'):accepted?'review_changed':'review';
 return {room:room.id,revision:room.revision,status:room.status,stage,native:!!room.source,waitingActors:room.waitingActors?.length??0,unresolved:room.result?.unresolved??0,verification:room.verification?{at:room.verification.at,sha256:room.verification.sha256,sdk:room.verification.sdk,sdkStatus:room.verification.sdkStatus}:null};
}
function browserBridge(){
 const key='join-remote:'+location.pathname;let accepted;try{accepted=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
 let timer,busy=false;
 const messages={waiting_contributors:'Decision received. Waiting for the remaining declared contributors before your agent can prepare it.',received:'Decision received. Waiting for your agent to continue.',prepared:'Your agent prepared the result. Native publication is not verified.',local_result:'Your agent prepared the local JSON result. No native configuration was changed.',applying:'Your authorized agent is applying the result. Verification is pending.',verified:'Native read-back recorded. This is not continuous monitoring.',error:'Your agent could not complete this step. It must inspect the current review before retrying.',archived:'This review was archived. Your agent must restore it before continuing.',review_changed:'The review changed. Review the fresh choices before continuing.'};
 function banner(message){let el=document.getElementById('join-remote-status');if(!el){el=document.createElement('div');el.id='join-remote-status';el.setAttribute('role','status');el.setAttribute('aria-live','polite');el.style.cssText='position:sticky;top:0;z-index:1000;background:#20142c;color:#efe8fb;padding:14px 20px;font:500 14px/1.45 system-ui;border-bottom:1px solid #ab78f7';document.body.prepend(el);}el.textContent=message;}
 function lock(){if(!accepted)return;if(document.querySelector('[data-action="continue"]')){const title=document.querySelector('.jp-summary strong'),detail=document.querySelector('.jp-summary small');if(title&&title.textContent!=='Decision received')title.textContent='Decision received';if(detail&&detail.textContent!=='Waiting for your agent. Native changes are not yet verified.')detail.textContent='Waiting for your agent. Native changes are not yet verified.';}document.querySelectorAll('[data-choice],[data-action="continue"]').forEach(el=>{el.disabled=true;});}
 async function poll(){if(!accepted||busy)return;busy=true;try{const r=await fetch(location.pathname+'/status',{cache:'no-store',signal:AbortSignal.timeout(15000)}),s=await r.json();if(!r.ok){if(r.status===410){banner(s.error);clearInterval(timer);accepted=null;return;}throw Error(s.error||'Status is unavailable');}banner(messages[s.stage]||'Waiting for your agent.');lock();const fingerprint=JSON.stringify([s.revision,s.status,s.stage,s.verification]);if(s.stage==='review_changed'){sessionStorage.removeItem(key);accepted=null;location.reload();return;}if(accepted.fingerprint&&accepted.fingerprint!==fingerprint){accepted.fingerprint=fingerprint;sessionStorage.setItem(key,JSON.stringify(accepted));location.reload();return;}accepted.fingerprint=fingerprint;sessionStorage.setItem(key,JSON.stringify(accepted));}catch(error){banner('Connection interrupted. Your submitted decision is retained; reconnecting automatically.');}finally{busy=false;}}
 window.joinReturnDecision=async decision=>{if(accepted)throw Error('Your decision was already returned. Waiting for your agent.');const r=await fetch(location.pathname+'/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(decision)});const j=await r.json();if(!r.ok)throw Error(j.error||'Decision was refused');accepted={revision:j.revision};sessionStorage.setItem(key,JSON.stringify(accepted));banner(messages.received);lock();poll();if(!timer)timer=setInterval(poll,1000);return j;};
 document.addEventListener('click',event=>{if(accepted&&event.target.closest('[data-choice],[data-action="continue"]')){event.preventDefault();event.stopImmediatePropagation();}},true);
 new MutationObserver(lock).observe(document.documentElement,{childList:true,subtree:true});
 if(accepted){poll();timer=setInterval(poll,1000);}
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
 async function render(room){let html=await artifactHTML(room);if(!html.includes(continuation)||!html.includes(fallback))throw Error('The artifact continuation contract changed.');html=html.replace(continuation,"await window.joinReturnDecision(decision);notice='Decision received. Your agent will continue; native changes are not yet verified.';").replace("${window.openai?.sendFollowUpMessage?'Continue with agent':'Copy agent task'}",'Continue with agent').replace(fallback,"catch(error){notice=error.message||'The decision was not returned. Check the connection and try again.';}");return '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Join · shared review</title></head><body style="margin:0"><script>('+browserBridge.toString()+')();</script>'+html+'</body></html>';}
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
  const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  try{
   if(![route,route+'/status',route+'/decision'].includes(req.url)){res.writeHead(404);res.end('Not found');return;}
   if(Date.now()>=expiresAt){json(410,{error:'This temporary review link expired. Ask your agent for a new link.'});return;}
   if(req.method==='GET'&&req.url===route){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await render(await readRoom()));return;}
   if(req.method==='GET'&&req.url===route+'/status'){json(200,publicStatus(await readRoom(),accepted));return;}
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
