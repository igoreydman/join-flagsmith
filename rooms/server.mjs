import {parseJSONExact,JSONPrecisionError} from './web/json.js';
import {buildReceipt,receiptHTML} from './lib/receipt.mjs';
import {artifactHTML} from './lib/artifact.mjs';
import {practicePreview,openPractice} from './lib/practice.mjs';
import {Workspace} from './lib/workspace.mjs';import {Access} from './lib/access.mjs';
import {ProjectCaptures} from './lib/project-captures.mjs';
import http from 'node:http';import fs from 'node:fs/promises';import {unlinkSync} from 'node:fs';import path from 'node:path';
import {fileURLToPath} from 'node:url';import {Rooms,RoomError} from './lib/store.mjs';import {Native,stockFixture,resolveProfile} from './lib/native.mjs';import {hash} from './lib/merge.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const fields={
  '/checkout/daily_limit':{label:'Daily order limit',description:'Maximum orders per customer, each day.',unit:'orders / day'},
  '/checkout/express':{label:'Express checkout',description:'Allow the shorter checkout flow.'},
  '/support/chat':{label:'Support chat',description:'Make live support available.'},
  '/receipt/enabled':{label:'Email receipts',description:'Send a receipt after checkout.'},
};
const list=x=>Array.isArray(x)?x:x.results??[];
const ownedDirectories=new Set();
export async function start({port=4331,directory=path.join(here,'../.flaggrid/rooms'),profile,allowDemo=false,password=process.env.JOIN_PASSWORD,host=process.env.JOIN_HOST??'127.0.0.1',publicURL=process.env.JOIN_PUBLIC_URL,reviewPresentation,onReviewEvent}={}){
  // Optional embedding hooks. Normal installs have no provider dependency or
  // telemetry. Our development adapter lives outside the distributed package.
  if(reviewPresentation!==undefined&&typeof reviewPresentation!=='function')throw Error('reviewPresentation must be a function.');
  if(onReviewEvent!==undefined&&typeof onReviewEvent!=='function')throw Error('onReviewEvent must be a function.');
  const remote=!['127.0.0.1','localhost'].includes(host);
  const localPublicURL=publicURL&&['localhost','127.0.0.1'].includes(new URL(publicURL).hostname);
  if(remote&&(!password||!publicURL||(!publicURL.startsWith('https://')&&!localPublicURL)))throw Error('Shared hosting requires JOIN_PASSWORD and an HTTPS JOIN_PUBLIC_URL. A loopback public URL may use HTTP for local containers.');
  const publicOrigin=publicURL?new URL(publicURL).origin:'http://localhost:'+port;
  const allowedOrigins=new Set([publicOrigin,...(remote?[]:['http://localhost:'+port,'http://127.0.0.1:'+port])]);
  const allowedHosts=new Set([...allowedOrigins].map(origin=>new URL(origin).host));
  await fs.mkdir(directory,{recursive:true,mode:0o700});
  directory=await fs.realpath(directory);
  if(ownedDirectories.has(directory))throw Error('Another change-room server owns this data directory. Reuse its URL or choose a different directory.');
  ownedDirectories.add(directory);
  const lockPath=path.join(directory,'server.lock');
  let acquired=false,reserved=true;
  const releaseLock=()=>{if(!reserved)return;reserved=false;if(acquired){try{unlinkSync(lockPath);}catch{}}ownedDirectories.delete(directory);};
  const claimLock=async()=>{const lock=await fs.open(lockPath,'wx',0o600);acquired=true;try{await lock.writeFile(String(process.pid));}finally{await lock.close();}};
  try{
    try{await claimLock();}catch(error){
      if(error.code!=='EEXIST')throw error;
      const pid=Number(await fs.readFile(lockPath,'utf8'));
      if(!Number.isInteger(pid)||pid<=0)throw Error('The workspace lock is incomplete. Retry after any other startup finishes.');
      let alive=false;
      // A restarted container commonly reuses PID1. The process-local path
      // reservation above distinguishes that stale self-PID from our live server.
      if(pid!==process.pid){try{process.kill(pid,0);alive=true;}catch(check){if(check.code==='EPERM')alive=true;else if(check.code!=='ESRCH')throw check;}}
      if(alive)throw Error('Another change-room server owns this data directory. Reuse its URL or choose a different directory.');
      await fs.unlink(lockPath).catch(error=>{if(error.code!=='ENOENT')throw error;});await claimLock();
    }
  }catch(error){releaseLock();throw error;}
  try{
  const configured=profile?new Native(await resolveProfile(profile)):null;
  let fixture;
  const workspace=await new Workspace(directory).init(),access=await new Access(directory,{password,secure:publicOrigin.startsWith('https:')}).init();
  const nativeFor=async source=>source.demo?(fixture??=await stockFixture()).native:source.connection?workspace.client(source.connection):configured;
  const rooms=await new Rooms(directory,{verificationScope:async source=>source.connection?workspace.verificationScope(source):{status:'expected'},readSDK:async source=>(await nativeFor(source)).sdk(source),readSource:async source=>{const client=await nativeFor(source);if(!client)throw Error('Reconnect this Flagsmith instance before continuing.');return client.read(source);},applySource:async(source,document,{alreadyApplied})=>{
    const client=await nativeFor(source);let nativeApplied=alreadyApplied;
    if(!alreadyApplied){try{await client.apply(source,document);nativeApplied=true;}catch(error){if(error.code==='change_requests_enabled')throw error;try{if(hash(await client.read(source))!==hash(document))throw error;nativeApplied=true;}catch{throw error;}}}
    try{const current=await client.read(source);const scope=source.connection?await workspace.verificationScope(source):{status:'expected'};if(scope.status==='not_applicable')return {document:current,sdk:false,sdkScope:scope};const sdk=await client.sdk(source);if(hash(sdk)!==hash(document))throw new RoomError('The native value was updated, but SDK read-back does not match yet. Retry verification before writing again.',409,'sdk_pending');return {document:current,sdk:true,sdkScope:scope};}catch(error){error.nativeApplied=nativeApplied;throw error;}
  }}).init();
  const captures=await new ProjectCaptures(directory).init(rooms);
  const running=new Set();
  async function finishSample(id){
    if(rooms.get(id).status==='verified')return;
    if(running.has(id))return;running.add(id);
    try{
      const room=rooms.get(id),prepared=await rooms.receive(id),native=await nativeFor(room.source);
      delete room.agentError;await rooms.save(room);
      const before=await native.read(room.source);
      if(hash(before)!==prepared.expectedSourceHash&&hash(before)!==prepared.sha256)throw Error('The sample source changed after handoff. Open a new review before applying the proposal.');
      // This is an explicit disposable sample agent, not a publisher in the
      // coordination engine. Real agents keep their existing approval workflow.
      if(hash(before)!==prepared.sha256)await native.call(`environments/${room.source.environment}/featurestates/${room.source.state}/`,'PUT',{feature:room.source.feature,feature_state_value:JSON.stringify(prepared.document)});
      const sdk=await native.sdk(room.source);if(hash(sdk)!==prepared.sha256)throw Error('SDK result does not match.');
      await rooms.verify(id);
      room.verification.sdk=true;await rooms.save(room);
    }catch(error){const room=rooms.get(id);rooms.event(room,'error',error.message);room.agentError=error.message;await rooms.save(room);}finally{running.delete(id);}
  }
  async function createSample(){
    if(!allowDemo)throw new RoomError('Samples are disabled.',403);
    fixture??=await stockFixture();const {native,cfg}=fixture;
    const feature=await native.call(`projects/${cfg.project}/features/`,'POST',{name:'join_sample_'+Date.now(),description:'Disposable shared-change-room example.',type:'STANDARD',default_enabled:true});
    let source;
    try{
      const states=list(await native.call(`environments/${cfg.environment}/featurestates/?feature=${feature.id}`));
      source={demo:true,name:'Checkout experience',origin:new URL(cfg.base).origin,environment:cfg.environment,state:states[0].id,feature:feature.id,featureName:feature.name,project:cfg.project};
      const base={checkout:{daily_limit:5,express:false},support:{chat:false},receipt:{enabled:true}};
      await native.call(`environments/${source.environment}/featurestates/${source.state}/`,'PUT',{feature:feature.id,enabled:true,feature_state_value:JSON.stringify(base)});
      let room=await rooms.create({title:'Checkout refresh',base:await native.read(source),source,fields,demo:true,expectedActors:['checkout','support']});
      await Promise.all([
        rooms.propose(room.id,{actor:{id:'checkout',name:'Checkout agent'},summary:'Keep a smaller pilot while express checkout is introduced.',changes:[{op:'replace',path:'/checkout/express',value:true},{op:'replace',path:'/checkout/daily_limit',value:8,reason:'Smaller pilot'}],idempotencyKey:'checkout-v1'}),
        rooms.propose(room.id,{actor:{id:'support',name:'Support agent'},summary:'Allow a wider customer trial alongside live support.',changes:[{op:'replace',path:'/support/chat',value:true},{op:'replace',path:'/checkout/daily_limit',value:12,reason:'Wider customer trial'}],idempotencyKey:'support-v1'}),
      ]);
      return rooms.view(rooms.get(room.id));
    }catch(error){await native.call(`projects/${cfg.project}/features/${feature.id}/`,'DELETE').catch(()=>{});throw error;}
  }
  async function body(req){const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>1048576)throw new RoomError('Keep requests below 1 MB.',413);chunks.push(chunk);}const text=Buffer.concat(chunks).toString('utf8');try{return text?parseJSONExact(text):{};}catch(error){if(error instanceof JSONPrecisionError)throw new RoomError(error.message,400,error.code);throw new RoomError('Send valid JSON.');}}
  const server=http.createServer(async(req,res)=>{
    let url,presentation;
    const reply=(status,data)=>{if(res.destroyed||res.writableEnded)return;
      if(presentation&&data?.id&&data?.result)data={...data,presentation};
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(captures.attach(data)));
      const match=url?.pathname.match(/^\/api\/rooms\/([a-f0-9-]{36})(?:\/(resolve|prepare|result))?$/);
      const event=match&&(req.method==='GET'&&!match[2]?'review_delivered':req.method==='POST'&&match[2]==='resolve'?'choice_saved':req.method==='POST'&&match[2]==='prepare'?'review_prepared':req.method==='GET'&&match[2]==='result'?'result_received':null);
      if(onReviewEvent&&event&&status>=200&&status<300){try{Promise.resolve(onReviewEvent({event,room:match[1],revision:data.revision??null,status:data.status??null,guidance:presentation?.guidance??'responsive'})).catch(()=>{});}catch{}}
    };
    try{
      url=new URL(req.url,'http://127.0.0.1:'+port);
      if(!allowedHosts.has(req.headers.host))throw new RoomError('Use the server’s printed local URL.',403);
      if(req.headers.origin&&!allowedOrigins.has(req.headers.origin))throw new RoomError('Open this room from its local URL.',403);
      if(url.pathname==='/api/practice-preview'&&req.method==='GET')return reply(200,practicePreview(url.searchParams.get('choice')??undefined));
      if(url.pathname==='/api/status')return reply(200,{product:'join',connected:!!configured||workspace.connections.length>0,sampleAvailable:allowDemo,signInRequired:!!access.password,agentAPI:'/api/rooms',guide:'/agent-guide',version:2});
      if(url.pathname==='/api/login'&&req.method==='POST'){const input=await body(req);res.setHeader('Set-Cookie',access.login(input.password,req.socket.remoteAddress));return reply(200,{ok:true});}
      let principal;if(url.pathname.startsWith('/api/')){principal=access.authenticate(req);if(principal.kind==='session'&&!['GET','HEAD'].includes(req.method)&&!req.headers.origin)throw new RoomError('Send this request from the workspace origin, or use an agent key.',403);}
      if(reviewPresentation&&/^\/api\/rooms\/[a-f0-9-]{36}(?:\/|$)/.test(url.pathname)){
        try{const candidate=await reviewPresentation();if(['inline','on_demand'].includes(candidate?.guidance))presentation={guidance:candidate.guidance};}catch{/* Presentation failure must not prevent review or execution. */}
      }
      if(url.pathname==='/api/me')return reply(200,{id:principal.id,name:principal.name,role:principal.role,actorId:principal.actorId,authenticated:!!access.password,warnings:rooms.warnings.length});
      if(url.pathname==='/api/logout'&&req.method==='POST'){access.logout(req);res.setHeader('Set-Cookie','join_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return reply(200,{ok:true});}
      if(url.pathname==='/api/keys'){access.require(principal,'admin');if(req.method==='GET')return reply(200,access.list());if(req.method==='POST')return reply(201,await access.create(await body(req)));}
      if(url.pathname.startsWith('/api/keys/')&&req.method==='DELETE'){access.require(principal,'admin');await access.revoke(url.pathname.split('/').at(-1));return reply(200,{ok:true});}
      if(url.pathname==='/api/connections'){if(req.method==='GET')return reply(200,workspace.list());access.require(principal,'admin');if(req.method==='POST')return reply(201,await workspace.connect(await body(req)));}
      const connectionID=url.pathname.match(/^\/api\/connections\/([a-f0-9-]{36})$/)?.[1];if(connectionID&&req.method==='DELETE'){access.require(principal,'admin');return reply(200,await workspace.disconnect(connectionID));}
      const catalog=url.pathname.match(/^\/api\/connections\/([a-f0-9-]{36})\/(projects|environments|flags)$/);
      if(catalog&&req.method==='GET'){const [,id,kind]=catalog;return reply(200,await workspace[kind](id,url.searchParams.get('project'),url.searchParams.get('environment')));}

      if(url.pathname==='/agent-guide'){res.writeHead(200,{'Content-Type':'text/markdown; charset=utf-8','Cache-Control':'no-store'});return res.end(await fs.readFile(path.join(here,'README.md'),'utf8'));}
      if(url.pathname==='/api/practice'&&req.method==='POST'){access.require(principal,'editor');return reply(201,await openPractice(rooms,(await body(req)).choice));}
      if(url.pathname==='/api/rooms'&&req.method==='GET')return reply(200,[...rooms.rooms.values()].filter(r=>!r.archived).map(r=>({id:r.id,title:r.title,status:r.status,createdAt:r.createdAt,demo:r.demo,practice:!!r.practice,delivery:r.delivery??'agent',source:rooms.publicSource(r.source)})));
      if(url.pathname==='/api/demo'&&req.method==='POST'){access.require(principal,'admin');return reply(201,await createSample());}
      if(url.pathname==='/api/rooms'&&req.method==='POST'){
        access.require(principal,'editor');const input=await body(req);let source,base=input.base,fields=input.fields??{};if(input.target){const selected=await workspace.select(input.target);source=selected.source;base=selected.base;fields={...selected.fields,...fields};}else if(configured){source=configured.source();base=await configured.read(source);}
        if(base===undefined)throw new RoomError('Provide a JSON base document or start with a Flagsmith profile.');
        return reply(201,await rooms.create({title:input.title,base,source,fields,expectedActors:input.expectedActors??[],delivery:input.delivery??'agent'}));
      }
      const match=url.pathname.match(/^\/api\/rooms\/([a-f0-9-]{36})(?:\/(proposals|resolve|resume|prepare|result|refresh|verify|source-change|retry|apply|archive|restore|receipt|artifact|visuals))?$/);
      if(match){const [,id,action]=match;const room=rooms.get(id);
        if(!action&&req.method==='GET')return reply(200,rooms.view(room));
        if(action==='artifact'&&req.method==='GET'){const fragment=await artifactHTML(captures.attach(rooms.view(room)));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="join-review-'+id+'-interactive.html"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Join · Portable review</title><body style="margin:0">'+fragment+'</body></html>');}
        if(action==='visuals'&&req.method==='GET')return reply(200,{room:id,visualContext:captures.forRoom(room)});
        if(action==='receipt'&&req.method==='GET'){const receipt=buildReceipt(rooms.view(room),{origin:publicOrigin});if(url.searchParams.get('format')==='html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="join-review-'+id+'.html"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});return res.end(receiptHTML(receipt));}return reply(200,receipt);}
        if(action==='result'&&req.method==='GET'){access.require(principal,'editor');return reply(200,await rooms.receive(id));}
        if(req.method!=='POST')throw new RoomError('Method not supported.',405);
        access.require(principal,'editor');const input=await body(req);
        if(action==='visuals'){await rooms.lock(id,async()=>{const current=rooms.get(id);rooms.checkRevision(current,input.revision);rooms.checkOpen(current);try{await captures.save(current,input);}catch(error){throw new RoomError(error.message,400,'invalid_captures');}});return reply(200,rooms.view(rooms.get(id)));}
        if(action==='proposals'&&principal.kind==='agent'&&principal.role!=='admin'&&input.actor?.id!==principal.actorId)throw new RoomError('Use the contributor ID assigned to this key: '+principal.actorId,403,'actor_mismatch');
        if(action==='apply'){access.require(principal,'publisher');rooms.checkRevision(room,input.revision);const existing=rooms.view(room);if(input.sha256!==existing.result.sha256)throw new RoomError('The merged result changed. Review it again.',409,'result_changed');if(room.status==='review')await rooms.prepare(id,input);return reply(200,await rooms.apply(id,{revision:room.revision,sha256:input.sha256}));}
        if(action==='archive'||action==='restore'){access.require(principal,'admin');rooms.checkRevision(room,input.revision);return reply(200,await rooms.archive(id,action==='archive'));}
        if(action==='proposals'&&principal.kind==='agent'&&principal.role!=='admin'){input.actor.name=principal.name;input.actor.kind='agent';}
        if(action==='proposals')return reply(200,await rooms.propose(id,input));
        if(action==='resolve')return reply(200,await rooms.resolve(id,input));
        if(action==='resume')return reply(200,await rooms.resume(id,input));
        if(action==='refresh')return reply(200,await rooms.refresh(id));
        if(action==='verify')return reply(200,await rooms.verify(id));
        if(action==='prepare'){let view=await rooms.prepare(id,input);if(room.practice){await rooms.receive(id);view=rooms.view(room);}reply(200,view);if(room.demo&&view.status!=='verified')void finishSample(id);return;}
        if(action==='retry'){if(!room.demo||!room.prepared||room.status==='verified')throw new RoomError('Only an incomplete sample handoff can be retried.',409);reply(202,rooms.view(room));void finishSample(id);return;}
        if(action==='source-change'){access.require(principal,'admin');
          if(!room.demo||room.status!=='review')throw new RoomError('Only an open disposable sample supports this action.');
          const native=await nativeFor(room.source),current=await native.read(room.source);
          current.receipt.enabled=!current.receipt.enabled;
          await native.call(`environments/${room.source.environment}/featurestates/${room.source.state}/`,'PUT',{feature:room.source.feature,enabled:true,feature_state_value:JSON.stringify(current)});
          return reply(200,await rooms.refresh(id));
        }
      }
      if(url.pathname.startsWith('/api/'))throw new RoomError('Endpoint not found.',404);
      let file=url.pathname==='/hero'||url.pathname==='/welcome'||url.pathname==='/'&&!url.searchParams.has('workspace')?'hero.html':url.pathname==='/'||url.pathname.startsWith('/room/')?'index.html':url.pathname.slice(1);
      if(file.startsWith('fonts/')){const name=path.basename(file);if(!/^[a-z0-9.-]+\.woff2$/.test(name))throw new RoomError('Not found.',404);const bytes=await fs.readFile(path.join(here,'../src/web/fonts',name));res.writeHead(200,{'Content-Type':'font/woff2','Cache-Control':'public,max-age=86400'});return res.end(bytes);}
      if(!['hero.html','hero.js','index.html','app.js','style.css','workspace.js','experience.js','experience.css','change-review.js','change-review.css','review-scene.js','artifact.css','review-shell.css','receipt.js','json.js'].includes(file))throw new RoomError('Not found.',404);
      const bytes=await fs.readFile(file==='receipt.js'?path.join(here,'lib/receipt.mjs'):path.join(here,'web',file));res.writeHead(200,{'Content-Type':file.endsWith('html')?'text/html':file.endsWith('css')?'text/css':'text/javascript','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'"});res.end(bytes);
    }catch(error){reply(error.status??502,{error:error.message,code:error.code??'source_unavailable'});}
  });
  server.once('close',releaseLock);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve);});
  return {server,rooms,workspace,access,url:publicOrigin,finishSample};
  }catch(error){releaseLock();throw error;}
}
if(process.argv[1]&&await fs.realpath(process.argv[1]).catch(()=>null)===fileURLToPath(import.meta.url)){
  try{let profile;
  if(process.env.JOIN_PROFILE){try{profile=parseJSONExact(await fs.readFile(process.env.JOIN_PROFILE,'utf8'));}catch{throw Error('Could not read a valid JSON profile. Check the private file and restart.');}}
  const result=await start({port:Number(process.env.PORT??4331),directory:process.env.JOIN_DATA_DIR,profile,allowDemo:process.env.JOIN_DEMO==='1'});console.log('JOIN workspace: '+result.url);
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{result.server.close(()=>process.exit(0));});
  }catch(error){console.error('Join could not start: '+error.message);process.exitCode=1;}
}
