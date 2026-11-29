import {parseJSONExact,JSONPrecisionError} from '../web/json.js';
import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export function parseNativeJSON(value){
  if(typeof value!=='string')throw Error('Choose a flag whose remote value is a JSON string.');
  try{return parseJSONExact(value);}catch(error){if(error instanceof JSONPrecisionError)throw error;throw Error('Choose a flag whose remote value is a valid JSON string.');}
}
export class Native{
  constructor({base,token,environment,state,feature,name,flag,featureName,authScheme='Token'}){if(!['Token','Api-Key','Bearer'].includes(authScheme))throw Error('Use Token, Api-Key or Bearer authentication.');let url;try{url=new URL(base);}catch{throw Error('Provide the URL of your Flagsmith instance.');}if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('Use an HTTP(S) instance URL without embedded credentials, query or fragment.');this.base=url.href.replace(/\/$/,'').replace(/\/api\/v1$/,'');this.token=token;this.authScheme=authScheme;this.environment=environment;this.state=state;this.feature=feature;this.name=name;this.featureName=featureName??flag;}
  async call(route,method='GET',data){return this.request(this.base+'/api/v1/'+route,method,data);}
  async request(url,method='GET',data){
    let response;try{response=await fetch(url,{method,headers:{Authorization:this.authScheme+' '+this.token,'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(10000)});}catch{throw Error('Cannot reach Flagsmith. Check the instance URL and that the local stack is running.');}
    if(!response.ok){let detail={};try{detail=await response.json();}catch{}const error=Error(response.status===404?'The Flagsmith resource no longer exists. Open a room from the current source.':response.status===429?'Flagsmith is rate limiting requests. Wait, then retry.':response.status>=500?'Flagsmith is unavailable. Retry when the instance is healthy.':'Flagsmith returned HTTP '+response.status+'. Check the configured token and resource permissions.');error.status=response.status;error.code=detail.code??'native_error';if(detail.code==='change_requests_enabled')error.message='This environment requires native Flagsmith approval. Continue with the merged document in Flagsmith.';throw error;}
    return response.status===204?null:parseJSONExact(await response.text());
  }
  async pages(route){let url=this.base+'/api/v1/'+route,items=[],seen=new Set();while(url){if(seen.has(url)||seen.size>=100)throw Error('Flagsmith pagination could not be completed. Narrow the project selection.');const next=new URL(url,this.base+'/');if(next.origin!==new URL(this.base).origin||!next.pathname.startsWith(new URL(this.base+'/api/v1/').pathname))throw Error('Flagsmith returned an invalid pagination target.');seen.add(url);const data=await this.request(next.href);if(Array.isArray(data))return items.concat(data);if(!Array.isArray(data.results))throw Error('Unexpected Flagsmith list response.');items.push(...data.results);url=data.next?new URL(data.next,next).href:null;}return items;}
  async apply(source,document){return this.request(this.base+'/api/__future__/environments/'+encodeURIComponent(source.environment)+'/features/'+source.feature+'/','PATCH',{environment_default:{value:{type:'string',value:JSON.stringify(document)}}});}
  async configuration(source){return this.request(this.base+'/api/__future__/environments/'+encodeURIComponent(source.environment)+'/features/'+source.feature+'/');}
  async read(source){if(source.connection){const data=await this.request(this.base+'/api/__future__/environments/'+encodeURIComponent(source.environment)+'/features/'+source.feature+'/');const v=data.environment_default?.value;if(v?.type!=='string')throw Error('Choose a JSON string-valued environment default.');return parseNativeJSON(v.value);}const data=await this.call(`environments/${source.environment}/featurestates/${source.state}/`);return parseNativeJSON(data.feature_state_value);}
  async sdk(source){const response=await fetch(this.base+'/api/v1/flags/'+(source.featureName?'?feature='+encodeURIComponent(source.featureName):''),{headers:{'X-Environment-Key':source.environment},signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('SDK read-back failed.');const data=parseJSONExact(await response.text());const entry=Array.isArray(data)?data.find(item=>Number(item.feature?.id)===Number(source.feature)):data;if(!entry)throw Error('The selected configuration is missing from SDK output.');return parseNativeJSON(entry.feature_state_value);}
  source(){return {base:this.base,origin:new URL(this.base).origin,name:this.name??'Flagsmith configuration',environment:this.environment,state:this.state,feature:this.feature,featureName:this.featureName};}
}
export async function stockFixture(){
  let cfg;try{cfg=parseJSONExact(await fs.readFile(path.join(root,'.env.stock-demo.json'),'utf8'));}catch{throw Error('The sample fixture is not set up in this checkout. Start with npm run rooms:demo, or connect an existing Flagsmith profile.');}
  if(new URL(cfg.base).hostname!=='localhost'||new URL(cfg.base).port!=='8004')throw Error('The live sample is restricted to the dedicated localhost:8004 fixture.');
  return {cfg,native:new Native(cfg)};
}
export async function resolveProfile(profile){
  if(profile.state&&profile.feature)return profile;
  if(typeof profile.flag!=='string'||!profile.flag)throw Error('Set the flag name in your private profile, or provide explicit feature and state IDs.');
  const native=new Native(profile);
  const response=await native.call(`environments/${profile.environment}/featurestates/?feature_name=${encodeURIComponent(profile.flag)}`);
  const states=(Array.isArray(response)?response:response.results??[]).filter(s=>s.identity==null&&s.feature_segment==null);
  if(states.length!==1)throw Error('Expected one environment-default state for that flag. Check the flag name and environment, or use explicit IDs.');
  const state=states[0];const feature=typeof state.feature==='object'?state.feature.id:state.feature;
  if(!Number.isInteger(state.id)||!Number.isInteger(feature))throw Error('Flagsmith returned an unexpected target shape. Use explicit IDs.');
  const resolved={...profile,state:state.id,feature,name:profile.name??profile.flag};
  await native.read(resolved);
  return resolved;
}
