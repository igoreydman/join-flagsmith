// Optional private portable-bundle storage. Never stores a raw room or manages Flagsmith.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH=/^[0-9a-f]{64}$/;
const schemas={review:'join.portable-review/v1',decisions:'join.review-decision/v1'};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function exact(value,keys,label){if(!object(value)||Object.keys(value).some(key=>!keys.includes(key)))throw Error('Invalid '+label+' structure.');}
function required(value,keys,label){if(keys.some(key=>!Object.hasOwn(value,key)))throw Error('Missing '+label+' field.');}
function resolutions(value){if(!object(value)||Object.entries(value).some(([path,id])=>!(path===''||path.startsWith('/'))||typeof id!=='string'||!id))throw Error('Invalid decision resolutions.');}
function each(values,fn){if(!Array.isArray(values))throw Error('Invalid receipt list.');for(const value of values)fn(value);}
function author(value){exact(value,['id','name'],'author');}
function presence(value){exact(value,['present','value'],'field value');}
function jsonValue(value,seen=new Set(),depth=0){
  if(depth>100)throw Error('JSON is too deeply nested.');
  if(value===null||typeof value==='string'||typeof value==='boolean')return;
  if(typeof value==='number'&&Number.isFinite(value)&&(!Number.isInteger(value)||Number.isSafeInteger(value)))return;
  if(typeof value!=='object'||seen.has(value)||(!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null))throw Error('Bundle must contain exact JSON values.');
  seen.add(value);for(const child of Object.values(value))jsonValue(child,seen,depth+1);seen.delete(value);
}
function jwtRole(value){try{return JSON.parse(atob(value.split('.')[1].replaceAll('-','+').replaceAll('_','/'))).role;}catch{return null;}}
export function validateBundle(kind,bundle){
  jsonValue(bundle);
  if(!Object.hasOwn(schemas,kind)||!object(bundle)||bundle.schema!==schemas[kind])throw Error('Unsupported portable bundle schema.');
  if(kind==='review'){
    const keys=['schema','receipt','variants','current','resolutions'];exact(bundle,keys,'portable review');required(bundle,keys,'portable review');
    const r=bundle.receipt;exact(r,['schema','exportedAt','review','target','result','baseline','fieldMetadata','changes','decisions','contributors','verification','boundaries'],'receipt');
    if(r.fieldMetadata!==undefined){
      if(!object(r.fieldMetadata)||Object.keys(r.fieldMetadata).length>5000)throw Error('Invalid field metadata map.');
      for(const [field,metadata] of Object.entries(r.fieldMetadata)){
        if(field!==''&&(!field.startsWith('/')||/~(?![01])/.test(field)))throw Error('Invalid field metadata path.');
        exact(metadata,['label','description','unit','type'],'field metadata');
        if(Object.values(metadata).some(value=>typeof value!=='string'))throw Error('Field metadata must be text.');
      }
    }
    if(r.schema!=='join.review-receipt/v1')throw Error('Unsupported receipt schema.');
    exact(r.review,['id','title','revision','status','delivery','archived','createdAt','practice','sample','url'],'review identity');
    if(!UUID.test(r.review.id)||!Number.isSafeInteger(r.review.revision)||r.review.revision<0)throw Error('Invalid review identity.');
    if(r.target!==null)exact(r.target,['name','origin','apiBase','connection','project','projectName','environmentId','environmentName','feature','featureName','requiresApproval','sdkVerification','nativeURL'],'receipt target');
    exact(r.result,['document','sha256','unresolved','waitingActors','expectedSourceHash'],'receipt result');
    if(r.target?.sdkVerification)exact(r.target.sdkVerification,['status','reason','message'],'SDK scope');
    each(r.changes,c=>{exact(c,['path','before','after','resolved','label','authors','reasons'],'change');presence(c.before);presence(c.after);each(c.authors,author);each(c.reasons,v=>exact(v,['actorId','text'],'reason'));});
    each(r.decisions,c=>{exact(c,['path','label','base','selected','choices'],'decision');presence(c.base);each(c.choices,v=>{exact(v,['id','present','value','authors'],'choice');each(v.authors,author);});});
    each(r.contributors,c=>{exact(c,['actor','summary','changes'],'contributor');exact(c.actor,['id','name','kind'],'contributor identity');each(c.changes,v=>exact(v,['op','path','value','reason'],'intended change'));});
    if(r.verification!==null)exact(r.verification,['at','sha256','sdk','sdkStatus','sdkMessage'],'recorded verification');
    exact(r.boundaries,['scope','verification','authority','concurrency'],'receipt boundaries');
    if(!Array.isArray(bundle.variants)||bundle.variants.some(v=>{try{exact(v,['id','document'],'variant');required(v,['id','document'],'variant');return typeof v.id!=='string'||!v.id;}catch{return true;}}))throw Error('Invalid review variants.');
    resolutions(bundle.resolutions);
  }else{
    const keys=['schema','room','revision','sourceHash','baselineHash','resultHash','resolutions','document'];exact(bundle,keys,'decision bundle');required(bundle,keys,'decision bundle');
    if(!UUID.test(bundle.room)||!Number.isSafeInteger(bundle.revision)||bundle.revision<0||!HASH.test(bundle.baselineHash)||!HASH.test(bundle.resultHash)||(bundle.sourceHash!==null&&!HASH.test(bundle.sourceHash)))throw Error('Invalid decision identity or hash.');
    resolutions(bundle.resolutions);
  }
  let json;try{json=JSON.stringify(bundle);}catch{throw Error('Bundle must be JSON.');}
  if(new TextEncoder().encode(json).byteLength>1_000_000)throw Error('Portable bundle exceeds the 1 MB limit.');
  // JSON values may contain private application data. This structural check is not secret detection.
  return JSON.parse(json);
}
export class SupabaseBundles{
  constructor({url,publishableKey,accessToken=null,refreshToken=null,fetchImpl=fetch}){
    let parsed;try{parsed=new URL(url);}catch{throw Error('Provide the Supabase project URL.');}
    if(parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=='/'||!(parsed.protocol==='https:'||(parsed.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(parsed.hostname))))throw Error('Use an HTTPS Supabase project origin or local test origin.');
    if(typeof publishableKey!=='string'||!publishableKey.trim()||publishableKey.startsWith('sb_secret_')||jwtRole(publishableKey)==='service_role')throw Error('Use a publishable/anon key, never a service-role key.');
    this.url=parsed.origin;this.publishableKey=publishableKey;this.fetch=fetchImpl;this.accessToken=null;this.setAccessToken(accessToken);if(refreshToken!==null&&(typeof refreshToken!=='string'||!refreshToken.trim()))throw Error('Invalid Supabase refresh token.');this.refreshToken=refreshToken;
  }
  setAccessToken(token){if(token!==null&&(typeof token!=='string'||!token.trim()||['service_role','anon'].includes(jwtRole(token))||token.startsWith('sb_secret_')))throw Error('Use a signed-in user access token.');this.accessToken=token;this.refreshToken=null;this.user=null;}
  async request(path,{method='GET',body,auth=true,headers={}}={}){
    if(auth&&!this.accessToken)throw Object.assign(Error('Sign in to your Supabase account first.'),{code:'sign_in_required'});
    let response;try{response=await this.fetch(this.url+path,{method,headers:{apikey:this.publishableKey,...(auth?{Authorization:'Bearer '+this.accessToken}:{}),'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000),redirect:'error'});}catch{throw Object.assign(Error('Cannot reach Supabase. Check the project URL and connection.'),{code:'unreachable'});}
    if(!response.ok){if(response.status===401){this.accessToken=null;this.user=null;throw Object.assign(Error('Supabase sign-in expired or was rejected. Refresh or sign in again.'),{code:'sign_in_required',status:401});}throw Object.assign(Error('Supabase returned HTTP '+response.status+'. Check access and the Join bundle migration.'),{code:'supabase_error',status:response.status});}
    if(response.status===204)return null;
    try{return await response.json();}catch{throw Error('Supabase returned an invalid JSON response.');}
  }
  async signIn({email,password}){
    if(typeof email!=='string'||!email.trim()||typeof password!=='string'||!password)throw Error('Provide your existing account email and password.');
    this.setAccessToken(null);
    const session=await this.request('/auth/v1/token?grant_type=password',{method:'POST',auth:false,body:{email,password}});
    if(typeof session.access_token!=='string')throw Error('Supabase did not return a user session.');
    this.setAccessToken(session.access_token);this.refreshToken=typeof session.refresh_token==='string'?session.refresh_token:null;return this.identity();
  }
  async refresh(){
    if(!this.refreshToken)throw Object.assign(Error('Sign in again; no Supabase refresh session is available.'),{code:'sign_in_required'});
    let session;try{session=await this.request('/auth/v1/token?grant_type=refresh_token',{method:'POST',auth:false,body:{refresh_token:this.refreshToken}});}catch(error){if(error.status===400||error.status===401){this.setAccessToken(null);throw Object.assign(Error('Supabase refresh session was rejected. Sign in again.'),{code:'sign_in_required'});}throw error;}
    if(typeof session.access_token!=='string'||typeof session.refresh_token!=='string'){this.setAccessToken(null);throw Error('Supabase did not return a refreshed user session.');}
    this.setAccessToken(session.access_token);this.refreshToken=session.refresh_token;return this.identity();
  }
  async identity(){const user=await this.request('/auth/v1/user');if(!UUID.test(user?.id)){this.setAccessToken(null);throw Error('Supabase did not return an authenticated user identity.');}this.user={id:user.id,email:typeof user.email==='string'?user.email:null};return this.user;}
  async signOut(){try{if(this.accessToken)await this.request('/auth/v1/logout',{method:'POST'});}finally{this.setAccessToken(null);}}
  async put(kind,bundle){
    const clean=validateBundle(kind,bundle),user=await this.identity();
    const rows=await this.request('/rest/v1/join_bundles?select=id,kind,room_id,created_at',{method:'POST',body:{owner_id:user.id,kind,room_id:kind==='review'?clean.receipt.review.id:clean.room,bundle:clean},headers:{Prefer:'return=representation'}});
    if(!Array.isArray(rows)||rows.length!==1||!UUID.test(rows[0].id))throw Error('Supabase did not confirm a saved bundle.');return rows[0];
  }
  async list(){await this.identity();const rows=await this.request('/rest/v1/join_bundles?select=id,kind,room_id,created_at&order=created_at.desc&limit=100');if(!Array.isArray(rows))throw Error('Supabase returned an invalid bundle list.');return rows;}
  async get(id){if(!UUID.test(id))throw Error('Provide a bundle ID.');await this.identity();const rows=await this.request('/rest/v1/join_bundles?id=eq.'+encodeURIComponent(id)+'&select=id,kind,room_id,bundle,created_at');if(!Array.isArray(rows)||rows.length!==1)throw Object.assign(Error('Bundle not found in this account.'),{code:'not_found'});return{...rows[0],bundle:validateBundle(rows[0].kind,rows[0].bundle)};}
  async remove(id){if(!UUID.test(id))throw Error('Provide a bundle ID.');await this.identity();const rows=await this.request('/rest/v1/join_bundles?id=eq.'+encodeURIComponent(id)+'&select=id',{method:'DELETE',headers:{Prefer:'return=representation'}});if(!Array.isArray(rows)||rows.length!==1)throw Object.assign(Error('Bundle not found in this account.'),{code:'not_found'});return{id:rows[0].id,deleted:true};}
}
