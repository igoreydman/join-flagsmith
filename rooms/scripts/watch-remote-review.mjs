// Run in the existing working agent's tool call before handing the review to its human.
// Exits on a newly persisted CLI resume event; never prepares or publishes a result.
import fs from 'node:fs/promises';
const file=process.argv[2],timeout=Number(process.env.JOIN_REMOTE_WAIT_MS??300000);if(!file)throw Error('Provide the private capability state file.');
async function events(){try{return JSON.parse(await fs.readFile(file+'.events.json','utf8'));}catch(e){if(e.code==='ENOENT')return [];throw e;}}
const initial=await events(),previous=process.argv.includes('--latest')?null:initial.at(-1)?.id,start=Date.now();
while(Date.now()-start<timeout){const next=(await events()).at(-1);if(next&&next.id!==previous){console.log(JSON.stringify({status:'decision_received',room:next.room,revision:next.revision,resultHash:next.resultHash,eventId:next.id,nativeWrites:0,nextAction:'Inspect the current room. Prepare and retrieve only under the existing task; native application still requires existing explicit authorization and verification.'}));process.exit(0);}await new Promise(resolve=>setTimeout(resolve,200));}
console.log(JSON.stringify({status:'waiting_timeout',nativeWrites:0,nextAction:'The review remains available until its stated expiry. Resume waiting or inspect its current status.'}));process.exitCode=2;
