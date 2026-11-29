#!/usr/bin/env node
import fs from 'node:fs/promises';
import {initializeProject,projectConfiguration} from './lib/bootstrap.mjs';
import {parseJSONExact} from './web/json.js';
import {hash} from './lib/merge.mjs';
import {artifactHTML,portableReview} from './lib/artifact.mjs';
import {cloud} from './lib/cloud.mjs';
const args=process.argv.slice(2),[command,subject,extra,fourth]=args;
let base=(process.env.JOIN_URL??'http://localhost:4331').replace(/\/$/,'');
const headers={'Content-Type':'application/json',...(process.env.JOIN_KEY?{Authorization:'Bearer '+process.env.JOIN_KEY}:{})};
const output=value=>console.log(JSON.stringify(value));
const file=async name=>{if(!name)throw Error('Provide the JSON input file named in --help.');return parseJSONExact(await fs.readFile(name,'utf8'));};
async function api(route,method='GET',data){
 let response;try{response=await fetch(base+route,{method,headers,...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(Number(process.env.JOIN_REQUEST_MS??15000))});}catch{throw Object.assign(Error('Cannot reach the workspace. Start join-room serve or check JOIN_URL.'),{code:'unreachable'});}
 const body=await response.json();if(!response.ok)throw Object.assign(Error(body.error),{code:body.code,status:response.status});return body;
}
try{
 if(!['init','serve','--help','help'].includes(command)&&!process.env.JOIN_URL){const project=await projectConfiguration();if(project)base=project.publicURL;}
 if(command==='--help'||command==='help')output({commands:['init [--shared]','serve','doctor','connect private-connection.json','connections','projects CONNECTION','environments CONNECTION PROJECT','flags CONNECTION PROJECT ENVIRONMENT','create room.json','snapshot ROOM','propose ROOM intended.json [ACTOR_ID]','submit ROOM proposal.json','status ROOM','inspect ROOM','receipt ROOM','artifact ROOM output.html [--visuals captures.json] [--look loom]','visuals ROOM captures.json','portable ROOM','resume decision.json','cloud setup --org ORG_ID [--free-plan-confirmed]','cloud configure project.json','cloud login account.json','cloud status','cloud list','cloud put review|decisions bundle.json','cloud get ID','cloud logout','resolve ROOM decision.json','prepare ROOM revision.json','apply ROOM approval.json','await ROOM','verify ROOM','archive ROOM revision.json','restore ROOM revision.json'],createExample:{title:'Review configuration',target:{connection:'CONNECTION_ID',project:1,environment:2,flag:'configuration_name'},delivery:'agent'},guide:base+'/agent-guide',access:'Set JOIN_URL and optional JOIN_KEY. Native credentials stay on the server. Apply requires publisher access and {revision,sha256} from an inspected result.',workflow:'Discover the target; create a shared room; submit intended edits; resolve only under authorized policy or request human review; apply through native Flagsmith or await the merged handoff. Native workflow gates remain enforced.'});
 else if(command==='init'){if(subject&&subject!=='--shared')throw Error('Use join-room init or join-room init --shared.');output(await initializeProject({shared:subject==='--shared'}));}
 else if(command==='serve'){
  const {start}=await import('./server.mjs');let profile;if(process.env.JOIN_PROFILE)profile=await file(process.env.JOIN_PROFILE);
  const project=await projectConfiguration();
  const service=await start({...project,...(process.env.PORT?{port:Number(process.env.PORT)}:{}),...(process.env.JOIN_DATA_DIR?{directory:process.env.JOIN_DATA_DIR}:{}),...(process.env.JOIN_HOST?{host:process.env.JOIN_HOST}:{}),...(process.env.JOIN_PUBLIC_URL?{publicURL:process.env.JOIN_PUBLIC_URL}:{}),...(process.env.JOIN_PASSWORD?{password:process.env.JOIN_PASSWORD}:{}),profile});output({status:'ready',url:service.url,guide:service.url+'/agent-guide',...(project?{project:'.join/config.json'}:{})});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>service.server.close(()=>process.exit(0)));
 }else if(command==='doctor'){const status=await api('/api/status');let me;try{me=await api('/api/me');}catch(e){if(e.code!=='unauthorized')throw e;output({status:'sign_in_required',...status,nextAction:'Provide JOIN_KEY for an authenticated workspace.'});process.exitCode=2;}
  if(me){const actorId=me.actorId??process.env.JOIN_ACTOR,identityReady=typeof actorId==='string'&&!!actorId.trim();output({status:'ready',role:me.role,actorId:identityReady?actorId:null,assignedActorId:me.actorId??null,identitySource:me.actorId?'assigned-key':identityReady?'JOIN_ACTOR':'missing',connections:(await api('/api/connections')).length,...status,identityNeeded:!identityReady,nextAction:identityReady?'Discover or join a shared review with this contributor identity.':'For proposals, choose a unique stable JOIN_ACTOR per agent, then discover or join a shared review.'});}
 }else if(command==='connect'){const input=await file(subject);output(await api('/api/connections','POST',{...input,name:input.name??'Flagsmith instance'}));}
 else if(command==='artifact'){
  if(!extra)throw Error('Use join-room artifact ROOM output.html [--visuals captures.json]');
  let variant='standard',visualFile;
  for(let i=3;i<args.length;i++){const key=args[i],value=args[++i];if(!value||value.startsWith('--'))throw Error('Provide a value for '+key);if(key==='--look'&&value==='loom'&&variant==='standard')variant='loom';else if(key==='--visuals'&&!visualFile)visualFile=value;else throw Error('Use artifact ROOM output.html [--visuals captures.json] [--look loom]');}
  if(variant==='loom'&&visualFile)throw Error('Project captures use the standard review surface.');
  const room=await api('/api/rooms/'+subject);let visualContext=room.visualContext??null;
  if(visualFile){const{loadVisualContext}=await import('./lib/visual-context.mjs');visualContext=await loadVisualContext(visualFile,room);}
  await fs.writeFile(extra,await artifactHTML(room,{variant,visualContext}),{flag:'wx'});
  output({status:'exported',room:subject,revision:room.revision,path:extra,format:'interactive-fragment',nativeWrites:0,projectCaptures:visualContext?1+visualContext.proposals.length+visualContext.results.length:0,nextAction:'Present the fragment in a compatible in-conversation surface, or use the local interactive HTML download. Choices remain local until an authorized agent resumes the decision.'});
 }
 else if(command==='visuals'){if(!subject||!extra)throw Error('Use join-room visuals ROOM captures.json');const room=await api('/api/rooms/'+subject),{loadVisualContext}=await import('./lib/visual-context.mjs'),context=await loadVisualContext(extra,room);const updated=await api('/api/rooms/'+subject+'/visuals','POST',{...context,revision:room.revision});output({status:'attached',room:subject,revision:updated.revision,projectCaptures:1+context.proposals.length+context.results.length,reviewURL:base+'/room/'+subject,nativeWrites:0});}
 else if(command==='portable')output(portableReview(await api('/api/rooms/'+subject)));
 else if(command==='resume'){const decision=await file(subject);output(await api('/api/rooms/'+decision.room+'/resume','POST',decision));}
 else if(command==='cloud'){
  const storage=await cloud();
  if(subject==='setup'){
   const options=args.slice(2),allowed=['--org','--name','--region','--free-plan-confirmed'],values={};
   for(let i=0;i<options.length;i++){const key=options[i];if(!allowed.includes(key))throw Error('Use cloud setup --org ORG_ID [--name NAME] [--region REGION] [--free-plan-confirmed].');if(key==='--free-plan-confirmed')values[key]=true;else{if(!options[i+1]||options[i+1].startsWith('--'))throw Error('Missing value for '+key);values[key]=options[++i];}}
   const {setupSupabase}=await import('./lib/supabase-setup.mjs');output(await setupSupabase({orgId:values['--org'],name:values['--name']??'Join',region:values['--region']??'us-east-1',freePlanConfirmed:!!values['--free-plan-confirmed'],onProgress:value=>console.error(JSON.stringify({stage:value.stage,message:value.message}))}));
  }
  else if(subject==='configure')output(await storage.configure(await file(extra)));
  else if(subject==='login')output(await storage.login(await file(extra)));
  else if(subject==='logout')output(await storage.logout());
  else{const vault=await storage.client();if(subject==='status')output({status:'signed_in',user:await vault.identity()});else if(subject==='list')output(await vault.list());else if(subject==='put'){if(!['review','decisions'].includes(extra))throw Error('Use cloud put review|decisions bundle.json');output(await vault.put(extra,await file(fourth)));}else if(subject==='get')output(await vault.get(extra));else throw Error('Use cloud configure, login, status, list, put, get or logout.');}
 }
 else if(command==='connections')output(await api('/api/connections'));
 else if(command==='projects')output(await api('/api/connections/'+subject+'/projects'));
 else if(command==='environments')output(await api('/api/connections/'+subject+'/environments?project='+encodeURIComponent(extra)));
 else if(command==='flags')output(await api('/api/connections/'+subject+'/flags?project='+encodeURIComponent(extra)+'&environment='+encodeURIComponent(fourth)));
 else if(command==='create'){const room=await api('/api/rooms','POST',await file(subject));output({room:room.id,reviewURL:base+'/room/'+room.id,revision:room.revision,target:room.source,nextAction:'Submit each contributor intention; inspect decisions or request human review.'});}
 else if(command==='snapshot'){const room=await api('/api/rooms/'+subject);output({room:room.id,revision:room.revision,target:room.source,base:room.base,sourceSnapshot:room.current,verifiedSnapshot:room.verification?{document:room.prepared.document,at:room.verification.at}:null,merged:room.result.document,fields:room.fields,sha256:room.result.sha256});}
 else if(command==='receipt')output(await api('/api/rooms/'+subject+'/receipt'));
 else if(command==='submit'||command==='propose'){
  let input=await file(extra);
  if(command==='propose'){
   const me=await api('/api/me'),room=await api('/api/rooms/'+subject);const actorId=me.actorId??fourth??process.env.JOIN_ACTOR;if(typeof actorId!=='string'||!actorId.trim())throw Object.assign(Error('Use a unique stable contributor ID: set JOIN_ACTOR or pass it after intended.json. Scoped keys provide their assigned actorId.'),{code:'identity_required'});
   const actor={id:actorId,name:me.actorId?me.name:process.env.JOIN_NAME??actorId,kind:'agent'};
   input={actor,document:input,summary:process.env.JOIN_REASON??'',revision:room.revision,replace:room.proposals.some(p=>p.actor.id===actorId)};input.idempotencyKey=hash({room:subject,actor,document:input.document,summary:input.summary});
  }
  const room=await api('/api/rooms/'+subject+'/proposals','POST',input);output({room:room.id,revision:room.revision,decisions:room.result.unresolved,sha256:room.result.sha256,reviewURL:base+'/room/'+room.id,nextAction:'Inspect unresolved decisions. Apply only with existing authorization or hand off the merged result.'});
 }else if(command==='status'||command==='inspect'){
  const room=await api('/api/rooms/'+subject);const result={room:room.id,revision:room.revision,status:room.status,archived:!!room.archived,delivery:room.delivery,target:room.source,waitingActors:room.waitingActors,decisions:room.result.unresolved,sha256:room.result.sha256,nativeRequired:room.nativeRequired,reviewURL:base+'/room/'+room.id};
  if(command==='inspect')Object.assign(result,{contributors:room.proposals.map(p=>({actor:p.actor,summary:p.summary,changes:p.changes.length,state:p.changes.length?'changes_proposed':'no_changes_proposed'})),conflicts:room.result.conflicts,changes:room.result.changes});output(result);
 }else if(['resolve','prepare','apply','archive','restore'].includes(command)){
  const room=await api('/api/rooms/'+subject+'/'+command,'POST',await file(extra));output({room:room.id,status:room.nativeRequired?'native_approval_required':room.status,archived:!!room.archived,revision:room.revision,decisions:room.result.unresolved,sha256:room.result.sha256,verification:room.verification,nextAction:room.nativeRequired?'Complete the native Flagsmith approval workflow with the exported merged JSON, then verify.':command==='resolve'?'Use the new revision for prepare/apply.':command==='prepare'?'Retrieve the merged result with await.':undefined,nativeURL:room.nativeRequired?room.source?.nativeURL:undefined});if(room.nativeRequired)process.exitCode=2;
 }else if(command==='await'){
  const end=Date.now()+Number(process.env.JOIN_WAIT_MS??600000);let result;
  while(Date.now()<end){try{result=await api('/api/rooms/'+subject+'/result');break;}catch(e){if(e.code!=='waiting')throw e;}await new Promise(resolve=>setTimeout(resolve,500));}
  if(!result){output({status:'waiting',room:subject,reviewURL:base+'/room/'+subject});process.exitCode=2;}else output({status:'prepared',...result});
 }else if(command==='verify'){const room=await api('/api/rooms/'+subject+'/verify','POST',{});output({room:room.id,status:room.status,verification:room.verification});}
 else throw Error('Unknown command. Run join-room --help for the JSON command map.');
}catch(error){console.error(JSON.stringify({error:error.message,code:error.code??'failed'}));process.exitCode=1;}
