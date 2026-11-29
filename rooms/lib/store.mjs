import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash,applyChanges,mergeDocuments,validateDocument} from './merge.mjs';
import {diffDocuments,describeFields,validateFields} from './document.mjs';
import {validateDecision} from './artifact.mjs';

export class RoomError extends Error {
  constructor(message,status=400,code='invalid_request'){super(message);this.status=status;this.code=code;}
}
const checkedInput=fn=>{try{return fn();}catch(error){throw error instanceof RoomError?error:new RoomError(error.message,400,'invalid_document');}};
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const handoffAction=room=>room.archived?'Archived review: inspect its record; restore it before continuing the handoff.':room.practice?'Local practice result. No Flagsmith configuration was changed.':!room.source?'Use the exact JSON and hash in the existing task. No connected Flagsmith target is configured; do not claim native publication.':room.status==='verified'?'This result has a recorded native verification. Use verify for fresh read-back; do not publish it again.':room.status==='applying'?'Native execution is in progress. Inspect status before retrying any operation.':room.application?.nativeApplied?'A native write was observed. Verify the result; do not publish it again.':room.nativeRequired||room.source.requiresApproval?'Continue the existing native Flagsmith approval workflow, then verify the actual result. Do not bypass native gates.':'Continue only under the existing task and publisher authorization. Re-read source before writing and verify the result; the hash is not a native atomic precondition.';
function validateSavedRoom(room){
  if(!record(room)||typeof room.title!=='string'||!Number.isInteger(room.revision)||room.revision<0||!['review','prepared','received','verified','applying'].includes(room.status))throw Error('Invalid room');
  validateDocument(room.base);validateDocument(room.current);validateFields(room.fields??{});
  if(!Array.isArray(room.proposals)||room.proposals.length>12||!Array.isArray(room.events)||!record(room.resolutions))throw Error('Invalid room records');
  const actors=new Set();
  for(const proposal of room.proposals){
    const actor=proposal?.actor;
    if(!record(actor)||typeof actor.id!=='string'||!actor.id.trim()||actor.id.length>80||['original','flagsmith'].includes(actor.id)||actors.has(actor.id)||typeof actor.name!=='string'||!actor.name.trim()||!Array.isArray(proposal.changes))throw Error('Invalid contributor');
    actors.add(actor.id);validateDocument(proposal.document);
    const intended=proposal.changes.length?applyChanges(room.base,proposal.changes):room.base;
    if(hash(intended)!==hash(proposal.document))throw Error('Invalid intention');
  }
  const expected=room.expectedActors??[];
  if(!Array.isArray(expected)||expected.length>12||new Set(expected).size!==expected.length||expected.some(id=>typeof id!=='string'||!id||id.length>80||['original','flagsmith'].includes(id))||expected.length&&[...actors].some(id=>!expected.includes(id)))throw Error('Invalid contributors');
  if(room.events.some(event=>!record(event)||typeof event.type!=='string'||typeof event.text!=='string'||typeof event.at!=='string'))throw Error('Invalid history');
  if(room.source!==null&&room.source!==undefined&&!record(room.source))throw Error('Invalid source');
  validateDocument(room.resolutions);
  const variants=room.proposals.map(proposal=>({id:proposal.actor.id,document:proposal.document}));
  if(room.source&&hash(room.current)!==hash(room.base))variants.push({id:'flagsmith',document:room.current});
  const merged=mergeDocuments(room.base,variants,room.resolutions);
  validateDocument(merged.document);
  if(Object.entries(room.resolutions).some(([field,choice])=>!merged.conflicts.some(conflict=>conflict.path===field&&conflict.choices.some(option=>option.id===choice))))throw Error('Invalid decisions');
  if(room.prepared){
    const prepared=room.prepared;
    // Early verified receipts predate target metadata. Preserve those historical
    // records without treating missing identity as a valid new/open handoff.
    const validTarget=prepared.target===undefined?room.status==='verified':record(prepared.target)&&['Flagsmith','local-json'].includes(prepared.target.provider);
    if(!record(prepared)||prepared.room!==room.id||!Number.isInteger(prepared.revision)||prepared.revision>room.revision||!validTarget)throw Error('Invalid handoff');
    validateDocument(prepared.document);
    if(merged.unresolved||prepared.sha256!==hash(prepared.document)||prepared.sha256!==hash(merged.document)||prepared.expectedSourceHash!==hash(room.current))throw Error('Invalid handoff result');
  }else if(room.status!=='review')throw Error('Missing handoff');
  if(room.verification&&(!room.prepared||!record(room.verification)||room.verification.sha256!==room.prepared.sha256||!Number.isFinite(Date.parse(room.verification.at))))throw Error('Invalid verification');
  if(room.status==='verified'&&!room.verification)throw Error('Missing verification');
}
export class Rooms {
  constructor(directory,{readSource,applySource,readSDK,verificationScope}={}){
    Object.assign(this,{directory,readSource,applySource,readSDK,verificationScope});this.rooms=new Map();this.committed=new Map();this.locks=new Map();this.warnings=[];
  }
  async init(){
    await fs.mkdir(this.directory,{recursive:true,mode:0o700});
    for(const file of await fs.readdir(this.directory)){
      if(!/^[a-f0-9-]+\.json$/.test(file))continue;
      try{
        const room=JSON.parse(await fs.readFile(path.join(this.directory,file),'utf8'));
        if(room.id+'.json'!==file)throw Error('Invalid room');
        validateSavedRoom(room);this.rooms.set(room.id,room);this.committed.set(room.id,JSON.stringify(room));
      }catch{this.warnings.push({file,code:'unreadable_room'});}
    }
    return this;
  }
  async save(room){
    const file=path.join(this.directory,room.id+'.json');
    try{
      checkedInput(()=>validateDocument(this.merge(room).document));
      const serialized=JSON.stringify(room);
      await fs.writeFile(file+'.tmp',serialized,{mode:0o600});await fs.rename(file+'.tmp',file);
      this.committed.set(room.id,serialized);
    }catch(error){
      const prior=this.committed.get(room.id);
      if(prior){const saved=JSON.parse(prior);for(const key of Object.keys(room))delete room[key];Object.assign(room,saved);this.rooms.set(room.id,room);}
      else this.rooms.delete(room.id);
      await fs.unlink(file+'.tmp').catch(()=>{});
      error.roomPersistence=true;throw error;
    }
  }
  get(id){const room=this.rooms.get(id);if(!room)throw new RoomError('Room not found.',404,'not_found');return room;}
  async lock(id,fn){const previous=this.locks.get(id)??Promise.resolve();const current=previous.catch(()=>{}).then(fn);this.locks.set(id,current);try{return await current;}finally{if(this.locks.get(id)===current)this.locks.delete(id);}}
  async create({title,base,source,fields={},demo=false,practice=false,expectedActors=[],delivery='agent'}){
    checkedInput(()=>{validateDocument(base);validateFields(fields);});
    if(typeof title!=='string'||!title.trim()||title.length>120)throw new RoomError('Give the room a title under 120 characters.');
    if(!['agent','native'].includes(delivery)||delivery==='native'&&!source)throw new RoomError('Choose an agent handoff or a connected native target.');
    if(!Array.isArray(expectedActors)||expectedActors.length>12||new Set(expectedActors).size!==expectedActors.length||expectedActors.some(id=>typeof id!=='string'||!id||id.length>80||['flagsmith','original'].includes(id)))throw new RoomError('Declare up to 12 distinct contributor IDs.');
    const room={id:randomUUID(),title:title.trim(),base,current:base,source:source??null,fields:{...describeFields(base),...fields},demo,practice:!!practice,delivery,expectedActors,revision:0,status:'review',proposals:[],resolutions:{},events:[],receipts:{},createdAt:new Date().toISOString()};
    checkedInput(()=>validateFields(room.fields));this.event(room,'created','Room opened');this.rooms.set(room.id,room);await this.save(room);return this.view(room);
  }
  event(room,type,text){room.events.push({id:randomUUID(),type,text,at:new Date().toISOString()});}
  preparedView(room){return room.prepared?{...room.prepared,nextAction:handoffAction(room)}:null;}
  variants(room){return [...room.proposals.map(p=>({id:p.actor.id,document:p.document})),...(!room.source||hash(room.current)===hash(room.base)?[]:[{id:'flagsmith',document:room.current}])];}
  merge(room){return mergeDocuments(room.base,this.variants(room),room.resolutions);}
  publicSource(source){if(!source)return null;const {name,origin,connection,project,projectName,environmentId,environmentName,feature,featureName,requiresApproval,sdkVerification}=source;return {name,origin,apiBase:source.base??origin,connection,project,projectName,environmentId,environmentName,feature,featureName,requiresApproval,sdkVerification,nativeURL:source.dashboardURL??source.base??origin};}
  view(room){
    const result=this.merge(room);result.sha256=hash(result.document);
    return {id:room.id,title:room.title,revision:room.revision,status:room.status,demo:room.demo,practice:!!room.practice,delivery:room.delivery??'agent',archived:!!room.archived,fields:{...Object.assign({},...room.proposals.map(p=>describeFields(p.document))),...describeFields(result.document),...room.fields},expectedActors:room.expectedActors??[],waitingActors:(room.expectedActors??[]).filter(id=>!room.proposals.some(p=>p.actor.id===id)),base:room.base,current:room.current,source:this.publicSource(room.source),sourceChanged:hash(room.current)!==hash(room.base),proposals:room.proposals.map(p=>({actor:p.actor,changes:p.changes,summary:p.summary})),result,events:room.events,prepared:this.preparedView(room),verification:room.verification??null,agentError:room.agentError??null,nativeRequired:room.nativeRequired??false,application:room.application??null};
  }
  checkRevision(room,revision){if(revision!==room.revision)throw new RoomError('This room changed. Review the latest version.',409,'room_changed');}
  checkOpen(room){if(room.archived)throw new RoomError('This review was archived. Open another review.',409,'archived');if(room.status!=='review')throw new RoomError('This handoff is sealed. Open a new room for further changes.',409,'sealed');}
  async propose(id,input){return this.lock(id,async()=>{
    const room=this.get(id);const {actor,summary='',idempotencyKey}=input;
    if(typeof actor?.id!=='string'||typeof actor?.name!=='string'||!actor.id.trim()||!actor.name.trim()||actor.id.length>80||actor.name.length>80||['original','flagsmith'].includes(actor.id))throw new RoomError('Provide a contributor ID and name under 80 characters.');
    if(typeof summary!=='string'||summary.length>240)throw new RoomError('Keep the summary under 240 characters.');
    if(idempotencyKey!==undefined&&(typeof idempotencyKey!=='string'||idempotencyKey.length>128))throw new RoomError('Use an idempotency key under 128 characters.');
    if(room.expectedActors?.length&&!room.expectedActors.includes(actor.id))throw new RoomError('This contributor was not declared when the room opened.',409,'unexpected_actor');
    const changes=input.document!==undefined?checkedInput(()=>diffDocuments(room.base,input.document)):input.changes;
    const existingIndex=room.proposals.findIndex(p=>p.actor.id===actor.id);
    const acknowledgment=input.document!==undefined&&(existingIndex>=0&&input.replace||room.expectedActors?.includes(actor.id));
    if(!Array.isArray(changes)||!changes.length&&!acknowledgment)throw new RoomError('Change at least one value before submitting.',400,'no_changes');
    const requestHash=hash({actor,changes,summary});
    const previous=room.receipts?.[idempotencyKey]??room.proposals.find(p=>p.idempotencyKey&&p.idempotencyKey===idempotencyKey);
    if(idempotencyKey&&previous){if(previous.requestHash!==requestHash)throw new RoomError('Idempotency key already used for another proposal.',409);return this.view(room);}
    this.checkOpen(room);const index=room.proposals.findIndex(p=>p.actor.id===actor.id);
    if(index>=0){if(!input.replace)throw new RoomError('This contributor already submitted. Amend with replace:true and the current revision.',409,'already_submitted');this.checkRevision(room,input.revision);}
    else if(room.proposals.length>=12)throw new RoomError('A room supports up to 12 contributors.');
    const document=changes.length?checkedInput(()=>applyChanges(room.base,changes)):structuredClone(room.base);
    const proposal={actor:{id:actor.id,name:actor.name,kind:actor.kind==='human'?'human':'agent'},summary,changes,document,idempotencyKey,requestHash};
    room.receipts??={};if(index>=0){const old=room.proposals[index];if(old.idempotencyKey)room.receipts[old.idempotencyKey]={requestHash:old.requestHash};room.proposals[index]=proposal;}else room.proposals.push(proposal);
    if(idempotencyKey)room.receipts[idempotencyKey]={requestHash};
    room.revision++;room.resolutions={};this.event(room,'proposal',changes.length?actor.name+(index>=0?' revised ':' submitted ')+changes.length+' edits':actor.name+' confirmed no changes'+(index>=0?'; previous edits retracted':''));await this.save(room);return this.view(room);
  });}
  async resolve(id,{revision,path:field,choice}){return this.lock(id,async()=>{
    const room=this.get(id);this.checkRevision(room,revision);this.checkOpen(room);const conflict=this.merge(room).conflicts.find(c=>c.path===field);
    if(!conflict||!conflict.choices.some(c=>c.id===choice))throw new RoomError('Choose an available value for this conflict.');
    room.resolutions[field]=choice;room.revision++;this.event(room,'decision','A value was selected for '+field);await this.save(room);return this.view(room);
  });}
  async resume(id,bundle){return this.lock(id,async()=>{
    const room=this.get(id);this.checkOpen(room);
    if(room.source&&this.readSource){const current=await this.readSource(room.source);validateDocument(current);if(hash(current)!==hash(room.current)){room.current=current;room.resolutions={};room.revision++;this.event(room,'source','Flagsmith changed before portable review returned. Review the updated source.');await this.save(room);throw new RoomError('Flagsmith changed. Export a fresh review before continuing.',409,'source_changed');}}
    // An exported choice is a stale-able intent, never native write authority.
    checkedInput(()=>validateDecision(this.view(room),bundle));
    room.resolutions=structuredClone(bundle.resolutions);room.revision++;
    this.event(room,'decision','Reviewed decisions returned from the portable review');
    await this.save(room);return this.view(room);
  });}
  async refresh(id){return this.lock(id,async()=>{
    const room=this.get(id);if(room.status!=='review'||!room.source||!this.readSource||room.archived)return this.view(room);
    const current=await this.readSource(room.source);validateDocument(current);
    if(hash(current)!==hash(room.current)){room.current=current;room.resolutions={};room.revision++;this.event(room,'source','Flagsmith changed. Decisions need a fresh review.');await this.save(room);}return this.view(room);
  });}
  async prepare(id,{revision}){return this.lock(id,async()=>{
    const room=this.get(id);this.checkRevision(room,revision);
    if(room.archived)throw new RoomError('Restore this archived review before preparing a handoff.',409,'archived');
    if(['prepared','received','verified','applying'].includes(room.status))return this.view(room);this.checkOpen(room);
    if(!room.proposals.length)throw new RoomError('Submit an edit first.');
    if(room.expectedActors?.some(id=>!room.proposals.some(p=>p.actor.id===id)))throw new RoomError('Wait for all declared contributors before handoff.',409,'waiting_actors');
    if(room.source&&this.readSource){const current=await this.readSource(room.source);if(hash(current)!==hash(room.current)){room.current=current;room.resolutions={};room.revision++;this.event(room,'source','Flagsmith changed before handoff. Review the updated room.');await this.save(room);throw new RoomError('Flagsmith changed. Review the updated values.',409,'source_changed');}}
    const result=this.merge(room);if(result.unresolved)throw new RoomError('Resolve the remaining decision.',409,'unresolved');
    const s=room.source;const target=s?{provider:'Flagsmith',connection:s.connection??null,apiBase:s.base??s.origin,nativeURL:s.dashboardURL??s.base??s.origin,requiresApproval:!!s.requiresApproval,sdkVerification:s.sdkVerification??{status:'expected'},origin:s.origin,feature:s.feature,featureState:s.state,name:s.name,project:s.project,projectName:s.projectName,environmentId:s.environmentId,environmentName:s.environmentName,featureName:s.featureName}:{provider:'local-json'};
    room.prepared={room:id,revision:room.revision,target,document:result.document,sha256:hash(result.document),expectedSourceHash:hash(room.current),changes:result.changes,preparedAt:new Date().toISOString(),nextAction:handoffAction(room)};
    room.status='prepared';if(room.delivery==='native'&&room.source?.requiresApproval)room.nativeRequired=true;this.event(room,'prepared','Merged configuration prepared');await this.save(room);return this.view(room);
  });}
  async receive(id){return this.lock(id,async()=>{const room=this.get(id);if(room.archived)throw new RoomError('Restore this archived review before retrieving its handoff.',409,'archived');if(!room.prepared)throw new RoomError('Waiting for the review to complete.',409,'waiting');if(room.status==='prepared'){room.status='received';this.event(room,'received',room.practice?'Local practice result opened':'Agent received the merged configuration');await this.save(room);}return this.preparedView(room);});}
  async verify(id){return this.lock(id,async()=>{
    const room=this.get(id);if(!room.prepared||!room.source||!this.readSource)throw new RoomError('No native source is available to verify.');const current=await this.readSource(room.source);
    if(hash(current)!==room.prepared.sha256)throw new RoomError('Flagsmith does not match the prepared configuration.',409,'not_applied');
    const scope=this.verificationScope?await this.verificationScope(room.source):{status:'expected'};let sdk=false;if(this.readSDK&&scope.status!=='not_applicable'){if(hash(await this.readSDK(room.source))!==room.prepared.sha256)throw new RoomError('Native API matches, but SDK read-back is pending.',409,'sdk_pending');sdk=true;}room.verification={sha256:hash(current),at:new Date().toISOString(),sdk,sdkStatus:sdk?'verified':scope.status==='not_applicable'?'not_applicable':'not_configured',sdkReason:scope.reason??null,sdkMessage:scope.message??null,evidence:'Native management'+(sdk?' and SDK':'')+' read-back'};room.status='verified';room.agentError=null;room.nativeRequired=false;if(room.application)room.application={...room.application,status:'verified',nativeApplied:true};this.event(room,'verified','Flagsmith read-back matches the merged configuration');await this.save(room);return this.view(room);
  });}
  async apply(id,{revision,sha256}){return this.lock(id,async()=>{
    const room=this.get(id);this.checkRevision(room,revision);if(!room.prepared||sha256!==room.prepared.sha256)throw new RoomError('Review the exact prepared document before applying.',409,'result_changed');
    if(room.status==='verified')return this.view(room);if(room.archived)throw new RoomError('Restore this archived review before applying.',409,'archived');if(!this.applySource||!room.source?.connection)throw new RoomError('Select a connected configuration for native application.',409,'no_connection');
    // Different credentials/connections may address the same native target.
    // Use the connector's full instance path, not the connection identity.
    let nativeBase=room.source.base??room.source.origin??room.source.connection;
    try{nativeBase=new URL(nativeBase).href.replace(/\/$/,'').replace(/\/api\/v1$/,'');}catch{}
    const key='source:'+JSON.stringify([nativeBase,room.source.environment,String(room.source.feature)]);
    return this.lock(key,async()=>{
      const current=await this.readSource(room.source);const alreadyApplied=hash(current)===sha256;
      if(!alreadyApplied&&(hash(current)!==room.prepared.expectedSourceHash||room.application?.nativeApplied||room.status==='applying')){room.current=current;room.resolutions={};room.prepared=null;room.verification=null;room.status='review';room.application=null;room.revision++;this.event(room,'source','Flagsmith changed before application. Review the updated values.');await this.save(room);throw new RoomError('Flagsmith changed before application. No write was made.',409,'source_changed');}
      room.status='applying';room.application={status:'applying',startedAt:new Date().toISOString(),nativeApplied:alreadyApplied,writeSkipped:alreadyApplied};this.event(room,'applying',alreadyApplied?'Checking the existing native result':'Submitting the merged value through Flagsmith');await this.save(room);
      try{
        const receipt=await this.applySource(room.source,room.prepared.document,{alreadyApplied});
        if(hash(receipt.document)!==sha256)throw new RoomError('Native read-back does not match. Check Flagsmith before retrying.',409,'not_applied');
        room.verification={sha256,at:new Date().toISOString(),sdk:!!receipt.sdk,sdkStatus:receipt.sdk?'verified':receipt.sdkScope?.status==='not_applicable'?'not_applicable':'not_configured',sdkReason:receipt.sdkScope?.reason??null,sdkMessage:receipt.sdkScope?.message??null,evidence:'Native management'+(receipt.sdk?' and SDK':'')+' read-back'};room.status='verified';room.agentError=null;room.nativeRequired=false;room.application={...room.application,status:'verified',nativeApplied:true};this.event(room,'verified',alreadyApplied?'Existing native configuration verified; no write needed':'Applied through Flagsmith and verified');await this.save(room);return this.view(room);
      }catch(error){
        if(error.roomPersistence)throw error;
        room.status='prepared';room.application={...room.application,status:error.nativeApplied?'verification_pending':'blocked',nativeApplied:!!error.nativeApplied||room.application?.nativeApplied};room.agentError=error.message;room.nativeRequired=error.code==='change_requests_enabled';this.event(room,room.nativeRequired?'approval':'error',room.nativeRequired?'Native Flagsmith approval required':error.message);await this.save(room);if(room.nativeRequired)return this.view(room);throw error;
      }
    });
  });}
  async archive(id,archived=true){return this.lock(id,async()=>{const room=this.get(id);room.archived=archived;this.event(room,archived?'archived':'restored',archived?'Review archived':'Review restored');await this.save(room);return this.view(room);});}
}
