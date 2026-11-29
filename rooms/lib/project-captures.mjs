// Optional review imagery is separate from canonical intentions and publishing.
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash,applyChanges} from './merge.mjs';
import {normalizeVisualContext} from './visual-context.mjs';
export class ProjectCaptures{
 constructor(directory){this.directory=path.join(directory,'project-captures');this.entries=new Map();this.unavailable=new Set();}
 async init(rooms){
  await fs.mkdir(this.directory,{recursive:true,mode:0o700});
  for(const name of await fs.readdir(this.directory)){if(!/^[a-f0-9-]{36}\.json$/.test(name))continue;const id=name.slice(0,-5);try{const room=rooms.rooms.get(id);if(!room)continue;const raw=await fs.readFile(path.join(this.directory,name),'utf8');if(Buffer.byteLength(raw)>800000)throw Error('Capture set too large');const input=JSON.parse(raw);this.entries.set(id,await normalizeVisualContext(input,room));}catch{this.unavailable.add(id);}}
  return this;
 }
 forRoom(room){const context=this.entries.get(room.id);if(!context)return null;try{if(context.baselineHash!==hash(room.base))return null;for(const capture of context.proposals){const proposal=room.proposals.find(p=>p.actor.id===capture.actorId);if(!proposal||capture.documentHash!==hash(proposal.changes.length?applyChanges(room.base,proposal.changes):room.base))return null;}return context;}catch{return null;}}
 attach(view){if(!view?.id||view.base===undefined||!view.result||!Array.isArray(view.proposals))return view;const context=this.forRoom(view);return context?{...view,visualContext:context,visualContextHash:hash(context),visualContextStatus:'available'}:this.entries.has(view.id)||this.unavailable.has(view.id)?{...view,visualContext:null,visualContextHash:null,visualContextStatus:'needs-refresh'}:view;}
 async save(room,input){const context=await normalizeVisualContext(input,room),target=path.join(this.directory,room.id+'.json'),temporary=target+'.'+randomUUID()+'.tmp';try{await fs.writeFile(temporary,JSON.stringify(context),{mode:0o600,flag:'wx'});await fs.rename(temporary,target);}catch(error){await fs.unlink(temporary).catch(()=>{});throw error;}this.entries.set(room.id,context);this.unavailable.delete(room.id);return context;}
}
