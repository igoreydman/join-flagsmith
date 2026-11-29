import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {Native,parseNativeJSON} from './native.mjs';
import {RoomError} from './store.mjs';
import {describeFields} from './document.mjs';

function sdkScope(feature,environment,project,enabled){
  if(feature.is_server_key_only)return {status:'not_applicable',reason:'server_key_only',message:'This flag is available only to server-side SDK keys. Public SDK read-back is not applicable.'};
  const hidden=environment.hide_disabled_flags??project.hide_disabled_flags??false;
  if(enabled===false&&hidden)return {status:'not_applicable',reason:'disabled_flags_hidden',message:'Flagsmith hides disabled flags from this environment’s SDK response. Public SDK read-back is not applicable.'};
  return {status:'expected',reason:null,message:'Native API and public SDK read-back are required.'};
}

export class Workspace{
  constructor(directory){this.directory=directory;this.file=path.join(directory,'connections.json');this.connections=[];this.queue=Promise.resolve();this.operations=Promise.resolve();}
  async init(){try{const connections=JSON.parse(await fs.readFile(this.file,'utf8'));if(!Array.isArray(connections))throw Error('Invalid connections');const ids=new Set();for(const connection of connections){if(!connection||typeof connection.id!=='string'||!connection.id||ids.has(connection.id)||typeof connection.name!=='string'||!connection.name.trim()||typeof connection.base!=='string'||!(connection.token===null||typeof connection.token==='string'&&connection.token.trim()))throw Error('Invalid connection');new Native(connection);if(connection.dashboardURL)new Native({base:connection.dashboardURL});ids.add(connection.id);}this.connections=connections;}catch(error){if(error.code!=='ENOENT')throw Error('Could not read saved connections. Restore the private workspace file before continuing.');}return this;}
  async mutate(fn){const operation=this.operations.catch(()=>{}).then(fn);this.operations=operation;try{return await operation;}finally{if(this.operations===operation)this.operations=Promise.resolve();}}
  async save(connections=this.connections){const snapshot=structuredClone(connections);const write=this.queue.catch(()=>{}).then(async()=>{try{await fs.writeFile(this.file+'.tmp',JSON.stringify(snapshot),{mode:0o600});await fs.rename(this.file+'.tmp',this.file);}catch(error){await fs.unlink(this.file+'.tmp').catch(()=>{});throw error;}this.connections=snapshot;});this.queue=write;await write;}
  list(){return this.connections.map(({id,name,base,authScheme,dashboardURL,createdAt,token})=>({id,name,base,authScheme,dashboardURL,createdAt,hasCredential:!!token}));}
  get(id){const c=this.connections.find(c=>c.id===id);if(!c)throw new RoomError('This connection is unavailable. Reconnect the instance.',404,'connection_missing');return c;}
  client(id){const c=this.get(id);if(!c.token)throw new RoomError('Reconnect this instance with a valid management credential.',409,'connection_unavailable');return new Native(c);}
  async disconnect(id){return this.mutate(async()=>{this.get(id);await this.save(this.connections.map(c=>c.id===id?{...c,token:null}:c));return this.list().find(x=>x.id===id);});}
  async connect(input){
    return this.mutate(async()=>{
    if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80)throw new RoomError('Name this connection using up to 80 characters.');
    if(typeof input.token!=='string'||!input.token.trim()||input.token.length>8192)throw new RoomError('Provide an existing Flagsmith management credential.');
    const native=new Native(input);const existing=input.id?this.get(input.id):null;if(existing&&existing.base!==native.base)throw new RoomError('An existing connection keeps its instance URL. Create a new connection for a different instance.');const dashboardURL=input.dashboardURL?new Native({base:input.dashboardURL}).base:native.base;const projects=await native.pages('projects/');
    if(!projects.length)throw new RoomError('This credential cannot see any projects. Check its project permissions.',403,'no_projects');
    const next=structuredClone(this.connections);let c=existing?next.find(c=>c.id===existing.id):next.find(c=>c.base===native.base&&c.token===input.token&&c.authScheme===native.authScheme);
    if(c){c.name=input.name.trim();c.dashboardURL=dashboardURL;c.token=input.token;c.authScheme=native.authScheme;}else{c={id:randomUUID(),name:input.name.trim(),base:native.base,dashboardURL,token:input.token,authScheme:native.authScheme,createdAt:new Date().toISOString()};next.push(c);}
    await this.save(next);return {connection:this.list().find(x=>x.id===c.id),projects:projects.map(({id,name})=>({id,name}))};
    });
  }
  async projects(id){return (await this.client(id).pages('projects/')).map(({id,name})=>({id,name}));}
  async environments(id,project){
    if(!Number.isInteger(Number(project)))throw new RoomError('Select a project.');
    return (await this.client(id).pages('environments/?project='+Number(project))).map(e=>({id:e.id,name:e.name,requiresApproval:e.minimum_change_request_approvals!==null&&e.minimum_change_request_approvals!==undefined,versioned:!!e.use_v2_feature_versioning}));
  }
  async environment(id,project,environment){
    const projects=await this.client(id).pages('projects/');if(!projects.some(p=>String(p.id)===String(project)))throw new RoomError('Project not available to this connection.',403);
    const entries=await this.client(id).pages('environments/?project='+Number(project));
    const found=entries.find(e=>String(e.id)===String(environment));if(!found)throw new RoomError('Environment not available in this project.',404);
    return {env:found,project:projects.find(p=>String(p.id)===String(project))};
  }
  async flags(id,project,environment){
    const {env,project:p}=await this.environment(id,project,environment);const client=this.client(id);
    const [states,features]=await Promise.all([client.pages('environments/'+encodeURIComponent(env.api_key)+'/featurestates/'),client.pages('projects/'+Number(project)+'/features/')]);
    const metadata=new Map(features.map(f=>[f.id,f]));
    return states.filter(s=>s.identity==null&&s.feature_segment==null).map(s=>{
      const f=typeof s.feature==='object'?s.feature:metadata.get(s.feature);if(!f)return null;let supported=false,fieldCount=0,reason='Remote value is not a JSON string.';
      try{const doc=parseNativeJSON(s.feature_state_value);fieldCount=Object.keys(describeFields(doc)).length;supported=true;reason='';}catch(error){reason=error.message;}
      return {id:f.id,name:f.name,description:f.description??'',enabled:s.enabled,supported,fieldCount,reason,sdkVerification:sdkScope(f,env,p,s.enabled),target:{connection:id,project:Number(project),environment:Number(environment),flag:f.id}};
    }).filter(Boolean);
  }
  async select({connection,project,environment,flag,feature:featureID}){
    if(flag!==undefined&&featureID!==undefined&&String(flag)!==String(featureID))throw new RoomError('Provide one unambiguous target.flag name or ID.');flag=flag??featureID;if(flag===undefined)throw new RoomError('Set target.flag to the configuration name or ID returned by discovery.');
    const client=this.client(connection);const {env,project:p}=await this.environment(connection,project,environment);
    const features=await client.pages('projects/'+Number(project)+'/features/');const feature=features.find(f=>String(f.id)===String(flag)||f.name===flag);
    if(!feature)throw new RoomError('Flag not found in this project.',404,'flag_missing');
    const source={connection,project:p.id,projectName:p.name,environment:env.api_key,environmentId:env.id,environmentName:env.name,feature:feature.id,featureName:feature.name,name:feature.name,origin:new URL(client.base).origin,base:client.base,dashboardURL:this.get(connection).dashboardURL,requiresApproval:env.minimum_change_request_approvals!==null&&env.minimum_change_request_approvals!==undefined};
    const state=await client.configuration(source);if(state.environment_default?.value?.type!=='string')throw new RoomError('Choose a JSON string-valued environment default.');const base=parseNativeJSON(state.environment_default?.value?.value);source.sdkVerification=sdkScope(feature,env,p,state.environment_default?.enabled);return {source,base,fields:describeFields(base)};
  }
  async verificationScope(source){return (await this.select({connection:source.connection,project:source.project,environment:source.environmentId,flag:source.feature})).source.sdkVerification;}
}
