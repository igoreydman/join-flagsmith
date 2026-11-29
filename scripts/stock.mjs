import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),base='http://localhost:8004';
const secretPath=path.join(root,'.env.stock'),recordPath=path.join(root,'.env.stock-demo.json');
export const names=['checkout_v2','wallet_payment','receipt_v2','order_notes','shipping_summary','promo_hint','compact_cart','support_link'];
function privateFile(file,data){fs.writeFileSync(file,data,{mode:0o600});fs.chmodSync(file,0o600);}
async function call(route,data,token,method){
  const response=await fetch(base+route,{method:method||(data?'POST':'GET'),headers:{'Content-Type':'application/json',...(token?{Authorization:'Token '+token}:{})},...(data?{body:JSON.stringify(data)}:{})});
  const body=await response.json();if(!response.ok)throw Error(`Native API ${route}: HTTP ${response.status} ${JSON.stringify(body).slice(0,300)}`);return body;
}
export async function stock(){
  if(fs.existsSync(recordPath)){
    const existing=JSON.parse(fs.readFileSync(recordPath));
    if(existing.complete)try{if((await fetch(base+'/health/liveness/')).ok)return existing;}catch{}
  }
  if(!fs.existsSync(secretPath)){
    const password=crypto.randomBytes(24).toString('base64url');
    const values={POSTGRES_PASSWORD:password,DATABASE_URL:`postgresql://postgres:${password}@postgres:5432/flagsmith`,DJANGO_SECRET_KEY:crypto.randomBytes(48).toString('base64url'),WAREHOUSE_CREDENTIALS_SECRET:crypto.randomBytes(48).toString('base64url'),DJANGO_ALLOWED_HOSTS:'localhost,127.0.0.1',FLAGSMITH_DOMAIN:'localhost:8004',ENVIRONMENT:'production',USE_POSTGRES_FOR_ANALYTICS:'true',TASK_RUN_METHOD:'TASK_PROCESSOR',ENABLE_TELEMETRY:'false'};
    privateFile(secretPath,Object.entries(values).map(([k,v])=>k+'='+v).join('\n')+'\n');
  }
  const standalone=spawnSync('docker-compose',['version'],{stdio:'ignore'}).status===0;
  const docker=spawnSync(standalone?'docker-compose':'docker',[...(standalone?[]:['compose']),'--env-file',secretPath,'-f',path.join(root,'examples/stock-flagsmith/compose.yaml'),'up','-d'],{cwd:root,stdio:'inherit'});
  if(docker.error?.code==='ENOENT')throw Error('Docker is not available on PATH. Start with Docker installed, then retry the live sample.');
  if(docker.error||docker.status!==0)throw Error('The stock Flagsmith stack did not start. Check that Docker is running and the current Docker context is reachable, then retry.');
  let healthy=false;for(let i=0;i<120;i++){try{const response=await fetch(base+'/health/liveness/');if(response.ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
  if(!healthy)throw Error('Stock Flagsmith did not become healthy.');
  let cfg=fs.existsSync(recordPath)?JSON.parse(fs.readFileSync(recordPath)):null;
  if(cfg?.complete)return cfg;
  if(!cfg){
    const version=await call('/version/');if(version.self_hosted_data?.has_users)throw Error('This dedicated instance already has users but its local login record is missing. Existing data is preserved.');
    const password=crypto.randomBytes(24).toString('base64url');
    const account=await call('/api/v1/auth/users/',{email:'flaggrid@example.test',password,re_password:password,first_name:'FlagGrid',last_name:'Example',superuser:true});
    cfg={base,email:'flaggrid@example.test',password,token:account.key};privateFile(recordPath,JSON.stringify(cfg,null,2));
  }
  const list=body=>Array.isArray(body)?body:body.results||[];
  const orgName='FlagGrid · stock integration fixture',projectName='FlagGrid · checkout test fixture';
  const org=list(await call('/api/v1/organisations/',null,cfg.token)).find(o=>o.name===orgName)||await call('/api/v1/organisations/',{name:orgName},cfg.token);
  const project=list(await call('/api/v1/projects/',null,cfg.token)).find(p=>p.name===projectName)||await call('/api/v1/projects/',{name:projectName,organisation:org.id},cfg.token);
  const env=list(await call(`/api/v1/environments/?project=${project.id}`,null,cfg.token)).find(e=>e.name==='Development')||await call('/api/v1/environments/',{name:'Development',project:project.id},cfg.token);
  const existing=list(await call(`/api/v1/projects/${project.id}/features/`,null,cfg.token));
  const flags=[];for(const name of names)flags.push(existing.find(f=>f.name===name)||await call(`/api/v1/projects/${project.id}/features/`,{name,description:'Independent standard flag for the disposable FlagGrid checkout example.',default_enabled:false,type:'STANDARD'},cfg.token));
  Object.assign(cfg,{project:project.id,environment:env.api_key,flags:flags.map(f=>({id:f.id,name:f.name})),complete:true});privateFile(recordPath,JSON.stringify(cfg,null,2));return cfg;
}
if(process.argv[1]===fileURLToPath(import.meta.url))stock().then(cfg=>console.log(JSON.stringify({status:'ready',base:cfg.base,flags:cfg.flags?.length,complete:cfg.complete}))).catch(e=>{console.error(e.message);process.exitCode=1;});
