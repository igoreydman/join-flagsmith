import fs from 'node:fs/promises';import path from 'node:path';
import {initializeProject} from './bootstrap.mjs';import {SupabaseBundles} from './supabase.mjs';
async function read(file){const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Cloud configuration must use ordinary private files.');return JSON.parse(await fs.readFile(file,'utf8'));}
async function write(file,value){try{const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Cloud configuration must use ordinary private files.');}catch(error){if(error.code!=='ENOENT')throw error;}await fs.writeFile(file,JSON.stringify(value)+'\n',{mode:0o600});await fs.chmod(file,0o600);}
export async function cloud({cwd=process.cwd()}={}){
 const root=path.join(cwd,'.join'),configuration=path.join(root,'cloud.json'),sessionFile=path.join(root,'cloud-session.json');
 return {
  async configure(input){await initializeProject({cwd});new SupabaseBundles({url:input.url,publishableKey:input.publishableKey});await write(configuration,{url:input.url,publishableKey:input.publishableKey});return{status:'configured',backend:'supabase',credentials:'No service-role/native key stored. Sign in with an existing application account.'};},
  async client({verify=true}={}){let config;try{config=await read(configuration);}catch(error){if(error.code==='ENOENT')throw Error('Run join-room cloud configure cloud.json with your Supabase URL and publishable key.');throw error;}let accessToken=process.env.JOIN_SUPABASE_ACCESS_TOKEN??null,refreshToken=null;try{if(!accessToken){const session=await read(sessionFile);accessToken=session.accessToken;refreshToken=session.refreshToken??null;}}catch(error){if(error.code!=='ENOENT')throw error;}const vault=new SupabaseBundles({...config,accessToken,refreshToken});if(verify&&accessToken){try{await vault.identity();}catch(error){if(error.status!==401||!refreshToken)throw error;await vault.refresh();await write(sessionFile,{accessToken:vault.accessToken,refreshToken:vault.refreshToken});}}return vault;},
  async login(input){const vault=await this.client({verify:false});const user=await vault.signIn(input);await write(sessionFile,{accessToken:vault.accessToken,refreshToken:vault.refreshToken});return{status:'signed_in',owner:user.id,session:'Stored privately in gitignored .join; never included in exported reviews.'};},
  async logout(){try{const vault=await this.client({verify:false});await vault.signOut();}finally{await fs.unlink(sessionFile).catch(e=>{if(e.code!=='ENOENT')throw e;});}return{status:'signed_out'};},
 };
}
