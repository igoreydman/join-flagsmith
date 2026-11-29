import fs from 'node:fs/promises';
import path from 'node:path';
import {randomBytes,randomUUID,createHash,scryptSync,timingSafeEqual} from 'node:crypto';
import {RoomError} from './store.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex');
const levels={viewer:0,editor:1,publisher:2,admin:3};
export class Access{
  constructor(directory,{password,secure=false}={}){this.file=path.join(directory,'access.json');this.secure=secure;this.keys=[];this.sessions=new Map();this.attempts=new Map();this.queue=Promise.resolve();this.operations=Promise.resolve();if(password){if(password.length<12)throw Error('Use a workspace password with at least 12 characters.');this.salt=randomBytes(16);this.password=scryptSync(password,this.salt,32);}}
  async init(){try{const keys=JSON.parse(await fs.readFile(this.file,'utf8'));if(!Array.isArray(keys))throw Error('Invalid key records');const ids=new Set(),actors=new Set();for(const key of keys){if(!key||typeof key.id!=='string'||!key.id||ids.has(key.id)||typeof key.name!=='string'||!key.name.trim()||!Object.hasOwn(levels,key.role)||typeof key.hash!=='string'||!/^[a-f0-9]{64}$/.test(key.hash)||typeof key.actorId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(key.actorId)||['original','flagsmith'].includes(key.actorId)||actors.has(key.actorId))throw Error('Invalid key record');ids.add(key.id);actors.add(key.actorId);}this.keys=keys;}catch(e){if(e.code!=='ENOENT')throw Error('Could not read saved agent access. Restore the private workspace file before continuing.');}return this;}
  async mutate(fn){const operation=this.operations.catch(()=>{}).then(fn);this.operations=operation;try{return await operation;}finally{if(this.operations===operation)this.operations=Promise.resolve();}}
  async save(keys=this.keys){const snapshot=structuredClone(keys);const write=this.queue.catch(()=>{}).then(async()=>{try{await fs.writeFile(this.file+'.tmp',JSON.stringify(snapshot),{mode:0o600});await fs.rename(this.file+'.tmp',this.file);}catch(error){await fs.unlink(this.file+'.tmp').catch(()=>{});throw error;}this.keys=snapshot;});this.queue=write;await write;}
  logout(req){const token=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith('join_session='))?.slice(13);if(token)this.sessions.delete(digest(token));}
  login(password,ip){if(!this.password)throw new RoomError('This local workspace does not require sign-in.');const a=this.attempts.get(ip);if(a&&a.until>Date.now()&&a.count>=8)throw new RoomError('Too many attempts. Wait a minute, then retry.',429,'rate_limited');const valid=typeof password==='string'&&password.length<=1024&&timingSafeEqual(scryptSync(password,this.salt,32),this.password);if(!valid){this.attempts.set(ip,{count:a?.until>Date.now()?a.count+1:1,until:Date.now()+60000});throw new RoomError('Password did not match.',401,'unauthorized');}this.attempts.delete(ip);const token=randomBytes(32).toString('base64url');this.sessions.set(digest(token),Date.now()+43200000);return 'join_session='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200'+(this.secure?'; Secure':'');}
  authenticate(req){
    const bearer=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if(bearer){const key=this.keys.find(k=>k.hash===digest(bearer));if(!key)throw new RoomError('Agent key is invalid or revoked.',401,'unauthorized');return {id:key.id,name:key.name,role:key.role,actorId:key.actorId,kind:'agent'};}
    if(!this.password)return {id:'local',name:'Local owner',role:'admin',kind:'local'};
    const cookie=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith('join_session='))?.slice(13);
    if(cookie&&(this.sessions.get(digest(cookie))??0)>Date.now())return {id:'owner',name:'Workspace owner',role:'admin',kind:'session'};
    throw new RoomError('Sign in or provide an agent key.',401,'unauthorized');
  }
  require(principal,role){if((levels[principal.role]??-1)<levels[role])throw new RoomError('This action requires '+role+' access.',403,'forbidden');}
  list(){return this.keys.map(({hash,...key})=>key);}
  async create({name,role='editor',actorId}){return this.mutate(async()=>{if(typeof name!=='string'||!name.trim()||name.length>80||!Object.hasOwn(levels,role))throw new RoomError('Provide a key name and valid permission.');const id=randomUUID();actorId=actorId??'agent-'+id.slice(0,8);if(!/^[a-zA-Z0-9_-]{1,80}$/.test(actorId)||['original','flagsmith'].includes(actorId)||this.keys.some(k=>k.actorId===actorId))throw new RoomError('Choose a distinct contributor ID.');const token='join_'+randomBytes(32).toString('base64url');const key={id,name:name.trim(),role,actorId,createdAt:new Date().toISOString(),hash:digest(token)};await this.save([...this.keys,key]);return {...this.list().find(k=>k.id===id),token};});}
  async revoke(id){return this.mutate(async()=>{await this.save(this.keys.filter(k=>k.id!==id));});}
}
