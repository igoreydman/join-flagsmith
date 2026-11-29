import fs from 'node:fs/promises';
import path from 'node:path';

const fail=message=>Object.assign(Error(message),{code:'setup_required'});
async function absent(file){try{await fs.lstat(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}}
async function ordinary(file,directory=false){const stat=await fs.lstat(file);if(stat.isSymbolicLink()||(directory?!stat.isDirectory():!stat.isFile()))throw fail('Project .join state must use ordinary files and directories, not symbolic links.');}
function portOf(value){const port=Number(value??4331);if(!Number.isInteger(port)||port<1||port>65535)throw fail('Set PORT to an integer between 1 and 65535.');return port;}
function sharedOrigin(value){let url;try{url=new URL(value);}catch{throw fail('Shared setup requires JOIN_PUBLIC_URL with the HTTPS origin routed to this server.');}
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw fail('JOIN_PUBLIC_URL must be an HTTPS origin without a path, credentials, query or fragment.');
 if(['localhost','127.0.0.1','[::1]','0.0.0.0'].includes(url.hostname)||url.hostname.endsWith('.localhost'))throw fail('Shared setup requires a reachable HTTPS origin, not a loopback address.');return url.origin;
}
function ownerPassword(value){if(typeof value!=='string'||value.length<12||value.length>1024)throw fail('Shared setup requires JOIN_PASSWORD with 12 to 1024 characters.');return value;}
async function readJSON(file,label){try{await ordinary(file);return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='setup_required')throw e;throw fail(`Cannot read project ${label}. Restore the existing private .join files before restarting; nothing was overwritten.`);}}
function validate(config){if(config?.version!==1||!['local','shared'].includes(config.mode)||config.dataDirectory!=='data')throw fail('Unsupported project configuration. Restore a valid .join/config.json.');portOf(config.port);
 if(config.mode==='local'){if(config.host!=='127.0.0.1'||config.publicURL!==`http://localhost:${config.port}`)throw fail('Local project configuration must bind safely to loopback.');}
 else{sharedOrigin(config.publicURL);if(typeof config.host!=='string'||!config.host.trim())throw fail('Shared project configuration is missing its bind host.');}return config;
}
async function ignoreProject(cwd){const file=path.join(cwd,'.gitignore');let content='';if(!await absent(file)){await ordinary(file);content=await fs.readFile(file,'utf8');}if(content.split(/\r?\n/).includes('/.join/'))return;
 await fs.writeFile(file,content+(content&&!content.endsWith('\n')?'\n':'')+'\n# Join private workspace: credentials and review data\n/.join/\n');
}

export async function projectConfiguration({cwd=process.cwd(),env=process.env}={}){
 const root=path.join(cwd,'.join');if(await absent(root))return null;await ordinary(root,true);
 const config=validate(await readJSON(path.join(root,'config.json'),'configuration'));const directory=path.join(root,config.dataDirectory);await ordinary(directory,true);
 let password=false;if(config.mode==='shared'){const auth=await readJSON(path.join(root,'auth.json'),'authentication password');password=ownerPassword(env.JOIN_PASSWORD??auth.password);}
 const port=env.PORT===undefined?config.port:portOf(env.PORT);
 return {port,host:config.host,publicURL:config.mode==='local'?`http://localhost:${port}`:config.publicURL,directory,password};
}
export async function initializeProject({cwd=process.cwd(),env=process.env,shared=false}={}){
 const root=path.join(cwd,'.join');let created=false,config;
 if(!await absent(root)){
  await ordinary(root,true);const options=await projectConfiguration({cwd,env});config=validate(await readJSON(path.join(root,'config.json'),'configuration'));
  if(shared&&config.mode!=='shared')throw fail('This project already uses local setup. Its configuration was preserved; configure shared hosting explicitly rather than changing access silently.');
  await ignoreProject(cwd);return summary(config,false);
 }
 const port=portOf(env.PORT),password=shared?ownerPassword(env.JOIN_PASSWORD):false;
 config={version:1,mode:shared?'shared':'local',host:shared?(env.JOIN_HOST??'0.0.0.0'):'127.0.0.1',port,publicURL:shared?sharedOrigin(env.JOIN_PUBLIC_URL):`http://localhost:${port}`,dataDirectory:'data'};validate(config);
 // Ignore private state before writing it. Exclusive mkdir prevents two initializers
 // from overwriting each other's credentials or project configuration.
 await ignoreProject(cwd);try{await fs.mkdir(root,{mode:0o700});created=true;}catch(e){if(e.code==='EEXIST')return initializeProject({cwd,env,shared});throw e;}
 await fs.mkdir(path.join(root,'data'),{mode:0o700});
 if(shared)await fs.writeFile(path.join(root,'auth.json'),JSON.stringify({password})+'\n',{mode:0o600,flag:'wx'});
 await fs.writeFile(path.join(root,'config.json'),JSON.stringify(config,null,2)+'\n',{mode:0o600,flag:'wx'});
 return summary(config,created);
}
function summary(config,created){return {status:created?'initialized':'already_initialized',created,configuration:'.join/config.json',data:'.join/data',access:config.mode==='shared'?'owner-password':'trusted-local',url:config.publicURL,launch:'join-room serve',reachability:config.mode==='shared'?'Configure HTTPS hosting or a reverse proxy for this origin before sharing it. Init does not provision hosting or verify reachability.':'This URL works only on this computer. A phone or another computer needs authenticated HTTPS hosting.',nextAction:'Run join-room serve from this project; open its printed URL. No Flagsmith connection has been created.'};}
