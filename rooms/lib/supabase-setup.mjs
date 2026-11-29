// Agent-owned managed setup through the already-authenticated official CLI.
// No browser credential automation, paid upgrade, or native Flagsmith operation.
import fs from 'node:fs/promises';import path from 'node:path';import {randomBytes,randomUUID} from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {initializeProject} from './bootstrap.mjs';import {cloud} from './cloud.mjs';import {SupabaseBundles} from './supabase.mjs';import {hash} from './merge.mjs';
const exec=promisify(execFile),ID=/^[a-z0-9_-]+$/i;
async function ordinary(file,directory=false){const stat=await fs.lstat(file);if(stat.isSymbolicLink()||(directory?!stat.isDirectory():!stat.isFile()))throw Error('Supabase setup state must use ordinary private files.');}
async function read(file){await ordinary(file);return JSON.parse(await fs.readFile(file,'utf8'));}
async function write(file,data){try{await ordinary(file);}catch(error){if(error.code!=='ENOENT')throw error;}const temp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(temp,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'});await fs.rename(temp,file);await fs.chmod(file,0o600);}finally{await fs.unlink(temp).catch(()=>{});}}
const fail=(message,code='setup_required')=>Object.assign(Error(message),{code});
export async function setupSupabase({cwd=process.cwd(),orgId,name='Join',region='us-east-1',cli='supabase',freePlanConfirmed=false,onProgress=()=>{},runCLI,fetchImpl=fetch}={}){
  if(typeof orgId!=='string'||!ID.test(orgId))throw fail('Select the authorized Free organization with --org ORG_ID.');
  if(typeof name!=='string'||!name.trim()||name.length>60||!ID.test(region))throw fail('Use a short project name and a valid Supabase region.');
  await initializeProject({cwd});const privateRoot=path.join(cwd,'.join'),stateFile=path.join(privateRoot,'supabase-setup.json'),workdir=path.join(privateRoot,'supabase-cli'),lockFile=path.join(privateRoot,'supabase-setup.lock');
  let lock;try{lock=await fs.open(lockFile,'wx',0o600);}catch(error){if(error.code==='EEXIST')throw fail('Another Supabase setup owns this project. Retry after it finishes.','setup_busy');throw error;}
  let state,logIndex=0;
  const call=async args=>{if(runCLI)return runCLI(args,{cwd:workdir});const readOnly=args[1]==='list'||args[1]==='api-keys',attempts=readOnly?2:1;for(let attempt=0;attempt<attempts;attempt++)try{const result=await exec(cli,args,{cwd:workdir,timeout:readOnly?30000:120000,maxBuffer:2_000_000,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});return result.stdout;}catch(error){const log=path.join(privateRoot,'supabase-setup-error-'+(++logIndex)+'.txt');await fs.writeFile(log,String(error.stderr??error.message),{mode:0o600});if(attempt+1<attempts){onProgress({stage:'retry',message:'Retrying a read-only Supabase status request.'});continue;}throw fail('Supabase '+args.slice(0,2).join(' ')+' failed. Private details: '+path.basename(log),'supabase_setup_failed');}};
  const json=async args=>{const raw=await call(args);try{return JSON.parse(raw);}catch{throw fail('The official Supabase CLI returned an unexpected response.','invalid_cli_response');}};
  const save=()=>write(stateFile,state);
  try{
    await fs.mkdir(workdir,{mode:0o700,recursive:true});await ordinary(workdir,true);
    try{state=await read(stateFile);}catch(error){if(error.code!=='ENOENT')throw error;state={version:1,orgId,operation:randomUUID(),region,requestedAt:new Date().toISOString(),databasePassword:randomBytes(30).toString('base64url')};state.name=name+'-'+state.operation.slice(0,8);await save();}
    if(state.version!==1||state.orgId!==orgId)throw fail('Existing Supabase setup belongs to another organization. Its credentials were preserved.');
    const organizations=await json(['orgs','list','-o','json']);if(!Array.isArray(organizations)||!organizations.some(org=>org.id===orgId))throw fail('The authenticated CLI cannot access the selected organization. Sign in to the intended account.');
    if(!state.projectId){
      if(!freePlanConfirmed)throw fail('Verify this organization is on the Free plan before creating a project. No project was created.','free_plan_unverified');
      // The CLI org-list response does not include plan data. The caller must obtain
      // current Free-plan evidence; never silently assume an arbitrary org is Free.
      state.freePlanEvidence={plan:'free',confirmedAt:new Date().toISOString(),source:'caller verified existing organization; no size/upgrade flags'};
      const projects=await json(['projects','list','-o','json']);if(!Array.isArray(projects))throw fail('Cannot check existing projects before creation.');
      const matches=projects.filter(p=>p.organization_id===orgId&&p.name===state.name);
      if(matches.length>1)throw fail('Ambiguous previous setup projects. No duplicate was created.');
      if(matches.length===1)state.projectId=matches[0].id;
      else{if(state.creating)throw fail('A previous creation attempt is unresolved. Check its official project status before retrying; no duplicate was created.','creation_uncertain');state.creating=true;await save();onProgress({stage:'creating',message:'Creating a project in the verified Free organization.'});const project=await json(['projects','create',state.name,'--org-id',orgId,'--db-password',state.databasePassword,'--region',state.region,'-o','json']);if(!project?.id||project.organization_id!==orgId)throw fail('Supabase did not confirm the requested project.');state.projectId=project.id;}
      state.creating=false;await save();
    }
    const projects=await json(['projects','list','-o','json']),project=projects.find(p=>p.id===state.projectId&&p.organization_id===orgId);if(!project)throw fail('The saved Supabase project is not accessible in this organization. No replacement was created.');if(project.status!=='ACTIVE_HEALTHY')throw fail('The saved Supabase project is '+project.status+'. Retry when healthy; no replacement was created.','project_not_ready');
    try{await fs.access(path.join(workdir,'supabase','config.toml'));}catch{await call(['init','--yes']);}
    const migrations=path.join(workdir,'supabase','migrations');await fs.mkdir(migrations,{recursive:true,mode:0o700});await fs.copyFile(new URL('../deploy/supabase.sql',import.meta.url),path.join(migrations,'20261129000100_join_bundles.sql'));
    onProgress({stage:'migration',message:'Applying the private bundle schema.'});await call(['link','--project-ref',state.projectId,'--password',state.databasePassword]);await call(['db','push','--linked','--password',state.databasePassword,'--yes']);
    const keys=await json(['projects','api-keys','--project-ref',state.projectId,'-o','json']),publicKey=keys.find(k=>k.name==='anon'||k.type==='publishable')?.api_key,adminKey=keys.find(k=>k.name==='service_role')?.api_key;if(!publicKey||!adminKey)throw fail('The new owned project did not supply its setup keys.');
    const url='https://'+state.projectId+'.supabase.co';
    if(!state.owner){state.owner={email:'join-owner-'+state.operation.replaceAll('-','')+'@example.invalid',password:randomBytes(30).toString('base64url')};await save();}
    const vault=new SupabaseBundles({url,publishableKey:publicKey,fetchImpl});let owner;
    try{owner=await vault.signIn(state.owner);}catch(error){if(state.owner.id)throw error;
      // Only this freshly-created, journalled project receives a dedicated app owner.
      // Never export the admin key; all subsequent storage uses the user's own JWT.
      const response=await fetchImpl(url+'/auth/v1/admin/users',{method:'POST',headers:{apikey:adminKey,Authorization:'Bearer '+adminKey,'Content-Type':'application/json'},body:JSON.stringify({...state.owner,email_confirm:true,user_metadata:{join_agent_owned:true}}),signal:AbortSignal.timeout(15000),redirect:'error'});
      if(!response.ok)throw fail('Cannot bootstrap the dedicated app owner (HTTP '+response.status+'). Existing credentials were preserved.');owner=await vault.signIn(state.owner);
    }
    state.owner.id=owner.id;await save();onProgress({stage:'verification',message:'Checking actual Auth and private bundle access.'});
    const document={join_setup_probe:true},probe={schema:'join.review-decision/v1',room:randomUUID(),revision:0,sourceHash:hash(document),baselineHash:hash(document),resultHash:hash(document),resolutions:{},document};
    const saved=await vault.put('decisions',probe),readback=await vault.get(saved.id);if(hash(readback.bundle)!==hash(probe))throw fail('The saved setup probe did not read back exactly.');await vault.remove(saved.id);
    const anon=await fetchImpl(url+'/rest/v1/join_bundles?select=id',{headers:{apikey:publicKey,Authorization:'Bearer '+publicKey},signal:AbortSignal.timeout(15000),redirect:'error'});if(![401,403].includes(anon.status))throw fail('Signed-out access was not denied. Do not upload review data.','access_check_failed');
    await vault.refresh();const storage=await cloud({cwd});await storage.configure({url,publishableKey:publicKey});await write(path.join(privateRoot,'cloud-session.json'),{accessToken:vault.accessToken,refreshToken:vault.refreshToken});state.readyAt=new Date().toISOString();await save();
    return{status:'ready',backend:'supabase',project:state.projectId,organization:orgId,url,owner:owner.id,configuration:'.join/cloud.json',verification:{auth:true,refresh:true,ownerRoundTrip:true,anonymousDenied:true},credentials:'Generated app-owner/database credentials remain private in gitignored .join. No management key is exported.',boundary:'Private bundle storage only; no native Flagsmith publication or public artifact hosting.'};
  }finally{await lock.close();await fs.unlink(lockFile).catch(()=>{});}
}
