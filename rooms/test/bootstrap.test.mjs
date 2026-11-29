import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {initializeProject,projectConfiguration} from '../lib/bootstrap.mjs';

async function project(fn){const cwd=await fs.mkdtemp(path.join(tmpdir(),'join-bootstrap-'));try{await fn(cwd);}finally{await fs.rm(cwd,{recursive:true,force:true});}}
test('init creates a private project workspace and resumes without replacing project or review data',()=>project(async cwd=>{
 await fs.writeFile(path.join(cwd,'package.json'),'existing project\n');await fs.writeFile(path.join(cwd,'.gitignore'),'node_modules/\n');
 const first=await initializeProject({cwd,env:{}});assert.equal(first.created,true);assert.equal(first.url,'http://localhost:4331');assert.equal(first.access,'trusted-local');
 await fs.writeFile(path.join(cwd,'.join/data/owned.json'),'keep');const saved=await fs.readFile(path.join(cwd,'.join/config.json'),'utf8');
 const again=await initializeProject({cwd,env:{PORT:'4555'}});assert.equal(again.created,false);assert.equal(again.url,first.url);assert.equal(await fs.readFile(path.join(cwd,'.join/config.json'),'utf8'),saved);
 assert.equal(await fs.readFile(path.join(cwd,'.join/data/owned.json'),'utf8'),'keep');assert.equal(await fs.readFile(path.join(cwd,'package.json'),'utf8'),'existing project\n');
 assert.equal((await fs.readFile(path.join(cwd,'.gitignore'),'utf8')).split('/.join/').length,2);
 const config=await projectConfiguration({cwd,env:{}});assert.equal(config.host,'127.0.0.1');assert.equal(config.directory,path.join(cwd,'.join/data'));assert.equal(config.password,false);const override=await projectConfiguration({cwd,env:{PORT:'4555'}});assert.equal(override.port,4555);assert.equal(override.publicURL,'http://localhost:4555');
 assert.equal((await fs.stat(path.join(cwd,'.join'))).mode&0o777,0o700);assert.equal((await fs.stat(path.join(cwd,'.join/config.json'))).mode&0o777,0o600);
}));
test('shared init fails closed before creating secrets when authentication or a genuine HTTPS origin is missing',()=>project(async cwd=>{
 for(const env of [{},{JOIN_PASSWORD:'x'.repeat(1025),JOIN_PUBLIC_URL:'https://review.example.org'},{JOIN_PASSWORD:'tiny',JOIN_PUBLIC_URL:'https://review.example.org'},{JOIN_PASSWORD:'long-enough-password',JOIN_PUBLIC_URL:'http://review.example.org'},{JOIN_PASSWORD:'long-enough-password',JOIN_PUBLIC_URL:'https://localhost:4331'}])await assert.rejects(initializeProject({cwd,shared:true,env}),/password|HTTPS|loopback/i);
 await assert.rejects(fs.stat(path.join(cwd,'.join')),e=>e.code==='ENOENT');
}));
test('shared auth persists privately for restart without leaking into setup output and refuses missing auth',()=>project(async cwd=>{
 const secret='private-owner-password';const result=await initializeProject({cwd,shared:true,env:{JOIN_PASSWORD:secret,JOIN_PUBLIC_URL:'https://review.example.org',PORT:'4555'}});
 assert.equal(JSON.stringify(result).includes(secret),false);assert.equal(result.url,'https://review.example.org');assert.match(result.reachability,/proxy|hosting/i);
 const config=await projectConfiguration({cwd,env:{}});assert.equal(config.password,secret);assert.equal(config.host,'0.0.0.0');assert.equal(config.port,4555);
 assert.equal((await fs.stat(path.join(cwd,'.join/auth.json'))).mode&0o777,0o600);assert.equal((await initializeProject({cwd,env:{}})).created,false);
 await fs.unlink(path.join(cwd,'.join/auth.json'));await assert.rejects(projectConfiguration({cwd,env:{}}),/password|authentication/i);
}));
test('corrupt configuration and symlinked state are refused without overwriting files',()=>project(async cwd=>{
 await initializeProject({cwd,env:{}});await fs.writeFile(path.join(cwd,'.join/config.json'),'{broken');await assert.rejects(initializeProject({cwd,env:{}}),/configuration/i);assert.equal(await fs.readFile(path.join(cwd,'.join/config.json'),'utf8'),'{broken');
 await fs.rm(path.join(cwd,'.join'),{recursive:true});const elsewhere=await fs.mkdtemp(path.join(tmpdir(),'join-bootstrap-link-'));try{await fs.symlink(elsewhere,path.join(cwd,'.join'));await assert.rejects(initializeProject({cwd,env:{}}),/symbolic|symlink/i);assert.deepEqual(await fs.readdir(elsewhere),[]);}finally{await fs.rm(elsewhere,{recursive:true,force:true});}
}));

test('consumer CLI initializes and resumes its project server; password configuration is actually enforced',()=>project(async cwd=>{
 const {spawn}=await import('node:child_process'),{fileURLToPath}=await import('node:url');
 const cli=fileURLToPath(new URL('../agent.mjs',import.meta.url));
 const env={...process.env};for(const key of Object.keys(env))if(key.startsWith('JOIN_')||key==='PORT')delete env[key];
 async function command(args,additional={}){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,[cli,...args],{cwd,env:{...env,...additional},stdio:['ignore','pipe','pipe']});let stdout='',stderr='';child.stdout.on('data',v=>stdout+=v);child.stderr.on('data',v=>stderr+=v);child.on('error',reject);child.on('close',code=>{try{resolve({code,value:JSON.parse(stdout||stderr)});}catch(e){reject(e);}});});}
 async function launch(){const child=spawn(process.execPath,[cli,'serve'],{cwd,env,stdio:['ignore','pipe','pipe']});let out='',error='';const ready=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server startup timed out: '+error)),10000);child.stdout.on('data',v=>{out+=v;if(out.includes('\n')){clearTimeout(timer);try{resolve(JSON.parse(out.trim()));}catch(e){reject(e);}}});child.stderr.on('data',v=>error+=v);child.on('error',e=>{clearTimeout(timer);reject(e);});child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code+': '+error));});});return {child,ready,close:()=>new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');})};}
 // Ask the OS for a free port, then launch the independently spawned CLI there.
 const net=await import('node:net');const probe=net.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const init=await command(['init'],{PORT:String(port)});assert.equal(init.code,0);assert.equal(init.value.created,true);
 let server=await launch();try{assert.equal(server.ready.url,'http://localhost:'+port);assert.equal((await command(['doctor'])).value.status,'ready');await fs.writeFile(path.join(cwd,'.join/data/resume-proof.txt'),'retained');}finally{await server.close();}
 assert.equal((await command(['init'])).value.created,false);server=await launch();try{assert.equal((await command(['doctor'])).value.status,'ready');assert.equal(await fs.readFile(path.join(cwd,'.join/data/resume-proof.txt'),'utf8'),'retained');}finally{await server.close();}
 // A separate project tests persisted shared owner authentication through an
 // HTTP reverse-proxy boundary; this test does not pretend to provision HTTPS.
 const shared=path.join(cwd,'shared');await fs.mkdir(shared);const password='test-owner-password-only';await initializeProject({cwd:shared,shared:true,env:{PORT:String(port),JOIN_PASSWORD:password,JOIN_PUBLIC_URL:'https://review.example.org'}});
 const {start}=await import('../server.mjs');const service=await start(await projectConfiguration({cwd:shared,env:{}}));try{
 const http=await import('node:http');const request=(route,options={})=>new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port,path:route,method:options.method??'GET',headers:{Host:'review.example.org',Origin:'https://review.example.org',...options.headers}},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:{get:name=>Array.isArray(res.headers[name])?res.headers[name].join(';'):res.headers[name]},json:async()=>JSON.parse(body)}));});req.on('error',reject);req.end(options.body);});
 assert.equal((await request('/api/me')).status,401);assert.equal((await request('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'wrong-password'})})).status,401);
 const login=await request('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);const me=await request('/api/me',{headers:{Cookie:cookie.split(';')[0]}});assert.equal((await me.json()).role,'admin');
 }finally{await new Promise(resolve=>service.server.close(resolve));}
}));
