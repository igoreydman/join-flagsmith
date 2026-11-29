(()=>{
// Synchronous SHA-256 for the network-free review surface. Input encoding matches
// Node's UTF-8 strings. The backend remains on node:crypto; parity is tested.
function sha256(text){
 const bytes=new TextEncoder().encode(text),length=bytes.length;
 const padded=new Uint8Array(Math.ceil((length+9)/64)*64);padded.set(bytes);padded[length]=128;
 const view=new DataView(padded.buffer);view.setUint32(padded.length-8,Math.floor(length/0x20000000));view.setUint32(padded.length-4,length*8>>>0);
 const k=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64),rot=(x,n)=>(x>>>n)|(x<<(32-n));
 for(let block=0;block<padded.length;block+=64){
  for(let i=0;i<16;i++)w[i]=view.getUint32(block+i*4);
  for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(rot(x,7)^rot(x,18)^(x>>>3))+w[i-7]+(rot(y,17)^rot(y,19)^(y>>>10)))>>>0;}
  let[a,b,c,d,e,f,g,z]=h;
  for(let i=0;i<64;i++){const t1=(z+(rot(e,6)^rot(e,11)^rot(e,25))+((e&f)^(~e&g))+k[i]+w[i])>>>0,t2=((rot(a,2)^rot(a,13)^rot(a,22))+((a&b)^(a&c)^(b&c)))>>>0;z=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
  [a,b,c,d,e,f,g,z].forEach((v,i)=>h[i]=(h[i]+v)>>>0);
 }
 return [...h].map(v=>v.toString(16).padStart(8,'0')).join('');
}

const createHash=()=>{let input="";return{update(value){input+=value;return this},digest(){return sha256(input)}}};
const missing=Symbol('missing');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&x!==missing;
const canonical=x=>x===missing?'~missing':Array.isArray(x)?'['+x.map(canonical).join(',')+']':object(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const equal=(a,b)=>canonical(a)===canonical(b);
const pack=x=>x===missing?{present:false}:{present:true,value:x};
const escape=x=>x.replaceAll('~','~0').replaceAll('/','~1');
function validateDocument(value){
  let count=0;
  function visit(x,depth=0){
    if(++count>5000||depth>30)throw Error('Keep configurations below 5,000 values and 30 levels.');
    if(x===null||typeof x==='boolean'||typeof x==='string')return;
    if(typeof x==='number'){if(Number.isFinite(x)&&!Object.is(x,-0))return;throw Error('Use finite JSON numbers; negative zero is not supported.');}
    if(Array.isArray(x)){x.forEach(v=>visit(v,depth+1));return;}
    if(object(x)){for(const [k,v] of Object.entries(x)){if(['__proto__','prototype','constructor'].includes(k))throw Error('Reserved object key.');visit(v,depth+1);}return;}
    throw Error('Configuration must contain JSON values only.');
  }
  visit(value);return value;
}
function applyChanges(base,changes){
  if(!Array.isArray(changes)||!changes.length||changes.length>100)throw Error('Submit between 1 and 100 changes.');
  let result=structuredClone(base);
  for(const change of changes){
    if(!['add','replace','remove'].includes(change.op))throw Error('Use add, replace or remove.');
    if(typeof change.path!=='string'||(change.path!==''&&!change.path.startsWith('/'))||/~(?![01])/.test(change.path))throw Error('Use a valid JSON Pointer path.');
    const keys=change.path===''?[]:change.path.slice(1).split('/').map(k=>k.replaceAll('~1','/').replaceAll('~0','~'));
    if(keys.some(k=>['__proto__','prototype','constructor'].includes(k)))throw Error('Reserved object key.');
    if(change.op!=='remove')validateDocument(change.value);
    if(!keys.length){if(change.op==='remove')throw Error('Cannot remove the entire configuration.');result=structuredClone(change.value);continue;}
    let parent=result;
    for(const key of keys.slice(0,-1)){
      if(!object(parent)||!Object.hasOwn(parent,key))throw Error('Path does not exist: '+change.path);
      parent=parent[key];
    }
    if(!object(parent))throw Error('Edit arrays as complete values, not by index.');
    const key=keys.at(-1);
    if(change.op!=='add'&&!Object.hasOwn(parent,key))throw Error('Path does not exist: '+change.path);
    if(change.op==='remove')delete parent[key];else parent[key]=structuredClone(change.value);
  }
  return validateDocument(result);
}
// Arrays are atomic. Object edits merge recursively. Deletion vs nested edits
// conflicts at the parent, so no writer's child changes vanish silently.
function mergeDocuments(base,variants,resolutions={}){
  validateDocument(base);variants.forEach(v=>validateDocument(v.document));
  const conflicts=[],changes=[];
  function walk(original,entries,path){
    const changed=entries.filter(x=>!equal(x.value,original));
    if(!changed.length)return original;
    const unique=[...new Map(changed.map(x=>[canonical(x.value),x])).values()];
    if(unique.length===1&&!(object(original)&&object(unique[0].value))){
      changes.push({path,before:pack(original),after:pack(unique[0].value),actors:changed.map(x=>x.id)});
      return unique[0].value;
    }
    if(object(original)&&changed.every(x=>object(x.value))){
      const keys=new Set([...Object.keys(original),...changed.flatMap(x=>Object.keys(x.value))]);
      const out={};
      for(const key of keys){
        const value=walk(Object.hasOwn(original,key)?original[key]:missing,entries.map(x=>({...x,value:object(x.value)&&Object.hasOwn(x.value,key)?x.value[key]:missing})),path+'/'+escape(key));
        if(value!==missing)out[key]=value;
      }
      return out;
    }
    const choices=unique.map(x=>({id:hash(pack(x.value)).slice(0,16),actors:changed.filter(v=>equal(v.value,x.value)).map(v=>v.id),...pack(x.value)}));
    const baseline={id:hash(pack(original)).slice(0,16),actors:['original'],...pack(original)};
    if(!choices.some(x=>x.id===baseline.id))choices.push(baseline);
    const selected=choices.find(c=>c.id===resolutions[path]);
    conflicts.push({path,base:pack(original),choices,selected:selected?.id??null});
    if(selected){const value=selected.present?selected.value:missing;changes.push({path,before:pack(original),after:pack(value),actors:selected.actors,resolved:true});return value;}
    return original;
  }
  const document=walk(base,variants.map(v=>({id:v.id,value:v.document})), '');
  return {document,changes,conflicts,unresolved:conflicts.filter(c=>!c.selected).length};
}

const proof={"at":"2026-11-29T13:18:53.498Z","native":{"origin":"http://localhost:8006","version":"2.295.2 (pinned fixture)","project":1,"environment":1,"feature":5,"name":"join_proof026_1795958333559","workflow":"No native Change Requests required in this owned environment"},"baseline":{"worker":{"concurrency":4,"retries":2,"timeout_ms":1500},"logging":{"structured":false},"observability":{"metrics":false},"region":"eu"},"intentions":{"capacity":{"worker":{"concurrency":6,"retries":2,"timeout_ms":1500},"logging":{"structured":true},"observability":{"metrics":false},"region":"eu"},"reliability":{"worker":{"concurrency":8,"retries":3,"timeout_ms":2000},"logging":{"structured":false},"observability":{"metrics":false},"region":"eu"}},"recordedResult":{"sha256":"dc782f4b3f6847754c916fda7ec1bc344db5471e40ed16fe7fbf4f56ef1cfa0b","at":"2026-11-29T13:24:59.730Z","sdk":true,"sdkStatus":"verified","sdkReason":null,"sdkMessage":"Native API and public SDK read-back are required.","evidence":"Native management and SDK read-back"}};
const root=document.getElementById('join-collaboration-story'),q=selector=>root.querySelector(selector),all=selector=>[...root.querySelectorAll(selector)],reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const base=proof.baseline,variants=[{id:'capacity',document:proof.intentions.capacity},{id:'reliability',document:proof.intentions.reliability}],conflict=mergeDocuments(base,variants,{}).conflicts.find(c=>c.path==='/worker/concurrency');
const intentionPaths=new Map(variants.map(v=>[v.id,mergeDocuments(base,[v],{}).changes.map(c=>c.path)]));
let stage='join',choice=null,playing=false,timer=null,lastDocument=null,lastStage=null,traceActor=null,renderVersion=0;
const intro={start:['Both tasks start with one saved value.','This JSON flag lives in Flagsmith. Each task reads the same baseline and produces its own edited copy.','Collect A’s intention'],first:['A submits its edited copy to Join.','Differences from the shared baseline become A’s recorded intention: logging on and six workers.','Collect B’s intention'],join:['Independent changes combine before any write.','A’s logging and B’s retry/timeout changes stay. Their different worker limits block preparation until an authorized choice is made.','Inspect the reviewed JSON'],loss:['Comparison: a full-value overwrite can erase an earlier request.','In the recorded native case, B’s unchanged logging value replaced A’s edit. Collecting both intentions before the final update is the workflow Join provides.','Return to the collected review']};
function clearMotion(){for(const animation of root.getAnimations({subtree:true}))animation.cancel();all('.s-intent-packet,.s-replacement-sheet').forEach(el=>el.remove());}
function stop(){clearTimeout(timer);timer=null;playing=false;all('[data-action=play]').forEach(button=>button.textContent=button.classList.contains('s-secondary')?'Play the walkthrough':'Replay walkthrough');}
function explainMotion(previousStage){
 if(reduced()||previousStage===stage)return;
 for(const wire of all('.s-wires path')){
  if(stage==='start'||stage==='first'&&wire.dataset.actor!=='capacity'||stage==='loss'&&wire.dataset.actor!=='reliability')continue;
  const length=wire.getTotalLength();if(!length)continue;
  wire.animate([{strokeDasharray:`${length} ${length}`,strokeDashoffset:length},{strokeDasharray:`${length} ${length}`,strokeDashoffset:0}],{duration:620,easing:'cubic-bezier(.2,.65,.3,1)'});
 }
}
/*JOIN_RUNTIME_ONLY_START*/
async function openReview(button){
 const status=q('[data-open-status]');button.disabled=true;status.textContent='Opening a local review of these recorded inputs…';
 const api=async(path,body)=>{const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const value=await response.json();if(!response.ok)throw Error(value.error||'Open the workspace and authorize local review access.');return value;};
 try{
  let room=await api('/api/rooms',{title:'Recorded worker/logging example · local review',base:proof.baseline,delivery:'agent',fields:{'/logging/structured':{label:'Structured logging'},'/worker/retries':{label:'Retry attempts'},'/worker/timeout_ms':{label:'Worker timeout',unit:'ms'},'/worker/concurrency':{label:'Worker limit',unit:'workers',description:'The requests disagree on the maximum number of simultaneous workers.'}}});
  if(room.source||hash(room.base)!==hash(proof.baseline))throw Error('This workspace selects a native source automatically. Open your workspace to select an authorized project instead. No example edits were submitted.');
  room=await api('/api/rooms/'+room.id+'/proposals',{actor:{id:'capacity',name:'Capacity agent',kind:'agent'},summary:'Enable structured logging. Set the worker limit to 6.',document:proof.intentions.capacity});
  room=await api('/api/rooms/'+room.id+'/proposals',{actor:{id:'reliability',name:'Reliability agent',kind:'agent'},summary:'Use 3 retries and a 2000 ms timeout. Set the worker limit to 8.',document:proof.intentions.reliability});
  if(choice){const requested=conflict.choices.find(c=>c.id===choice),decision=room.result.conflicts.find(c=>c.path===conflict.path)?.choices.find(c=>c.present===requested.present&&JSON.stringify(c.value)===JSON.stringify(requested.value));if(!decision)throw Error('Refresh the example before carrying this choice into a review.');room=await api('/api/rooms/'+room.id+'/resolve',{revision:room.revision,path:conflict.path,choice:decision.id});}
  window.location.assign('/room/'+room.id);
 }catch(error){button.disabled=false;status.textContent=error.message;}
}
/*JOIN_RUNTIME_ONLY_END*/
function current(){if(stage==='start')return structuredClone(base);if(stage==='first')return structuredClone(variants[0].document);if(stage==='loss')return structuredClone(variants[1].document);return mergeDocuments(base,variants,choice?{[conflict.path]:choice}:{}).document;}
function draw(){
 const scene=q('.s-scene'),bounds=scene.getBoundingClientRect();if(!bounds.width)return;
 const svg=q('.s-wires'),mobile=matchMedia('(max-width:620px)').matches;svg.setAttribute('viewBox',`0 0 ${bounds.width} ${bounds.height}`);
 const center=el=>{const b=el.getBoundingClientRect();return{x:b.left-bounds.left+b.width/2,y:b.top-bounds.top+b.height/2};};
 if(stage!=='loss'||mobile)for(const carried of svg.querySelectorAll('[data-carried-value]'))carried.remove();
 const existing=new Map([...svg.children].map(el=>[el.dataset.edgeKey,el])),chosen=conflict.choices.find(c=>c.id===choice);
 for(const variant of variants)for(const path of intentionPaths.get(variant.id)){
  const source=all('[data-intent-path]').find(el=>el.dataset.intentActor===variant.id&&el.dataset.intentPath===path),target=all('[data-output-path]').find(el=>el.dataset.outputPath===path);if(!source||!target)continue;
  const key=variant.id+path,edge=existing.get(key)??document.createElementNS('http://www.w3.org/2000/svg','path'),start=center(source.querySelector('i')),end=center(target.querySelector('.s-field-port'));
  if(path==='/worker/concurrency')end.y+=variant.id==='capacity'?-3:3;
  const gap=Math.max(24,(end.x-start.x)*.5);
  edge.setAttribute('d',mobile?`M${start.x} ${start.y}C${start.x} ${start.y+16} ${end.x} ${end.y-16} ${end.x} ${end.y}`:`M${start.x} ${start.y}C${start.x+gap} ${start.y} ${end.x-gap} ${end.y} ${end.x} ${end.y}`);
  edge.dataset.edgeKey=key;edge.dataset.actor=variant.id;edge.dataset.path=path;
  edge.classList.toggle('is-idle',stage==='start'||stage==='first'&&variant.id==='reliability');
  edge.classList.toggle('is-overwritten',stage==='loss'&&variant.id==='capacity'&&path==='/logging/structured');
  edge.classList.toggle('is-replaced',!!(stage==='loss'&&variant.id==='capacity'&&path==='/worker/concurrency'||stage==='join'&&chosen&&path==='/worker/concurrency'&&!chosen.actors.includes(variant.id)));
  edge.classList.toggle('is-trace-muted',!!traceActor&&variant.id!==traceActor);edge.classList.toggle('is-traced',variant.id===traceActor);
  svg.append(edge);
 }
 if(stage==='loss'&&!mobile){
  const carriedPaths=intentionPaths.get(variants[0].id).filter(path=>!intentionPaths.get(variants[1].id).includes(path));
  for(const path of carriedPaths){const target=all('[data-output-path]').find(el=>el.dataset.outputPath===path);if(!target)continue;const start=center(q('.s-copy-inheritance')),end=center(target.querySelector('.s-field-port')),edge=[...svg.querySelectorAll('[data-carried-value]')].find(el=>el.dataset.path===path)??document.createElementNS('http://www.w3.org/2000/svg','path'),gap=Math.max(24,(end.x-start.x)*.5);edge.setAttribute('d',`M${start.x+q('.s-copy-inheritance').getBoundingClientRect().width/2} ${start.y}C${start.x+gap+50} ${start.y} ${end.x-gap} ${end.y+30} ${end.x} ${end.y}`);edge.dataset.carriedValue='true';edge.dataset.actor=variants[1].id;edge.dataset.path=path;edge.classList.add('is-carried-value');svg.append(edge);}
 }
 let marker=svg.querySelector('[data-loss-marker]');
 const lostEdge=[...svg.children].find(el=>el.dataset.edgeKey==='capacity/logging/structured');
 if(stage==='loss'&&lostEdge&&!mobile){if(!marker){marker=document.createElementNS('http://www.w3.org/2000/svg','g');marker.dataset.lossMarker='true';const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');circle.setAttribute('r','8');const cross=document.createElementNS('http://www.w3.org/2000/svg','text');cross.textContent='×';cross.setAttribute('text-anchor','middle');cross.setAttribute('dy','.34em');marker.append(circle,cross);svg.append(marker);}const point=lostEdge.getPointAtLength(lostEdge.getTotalLength()*.56);marker.setAttribute('transform',`translate(${point.x} ${point.y})`);}else marker?.remove();
 all('[data-output-path]').forEach(el=>el.dataset.traceMatch=traceActor?String(intentionPaths.get(traceActor).includes(el.dataset.outputPath)):'');
 root.dataset.trace=traceActor??'';all('[data-trace-actor]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.traceActor===traceActor)));
}
function save(){try{window.openai?.setWidgetState?.({modelContent:{hero:'join-collaboration-story/v2',stage,choice},privateContent:null})?.catch(()=>{});}catch{}}
function render({motion=true,persist=false}={}){
 clearMotion();const version=++renderVersion,doc=current(),joined=stage==='join',pending=joined&&!choice,previous=lastDocument,previousStage=lastStage;lastDocument=structuredClone(doc);lastStage=stage;root.dataset.stage=stage;root.dataset.logging=String(doc.logging.structured);root.dataset.document=JSON.stringify(doc);root.dataset.unresolved=String(pending?1:0);
 all('button[data-stage]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.stage===stage)));
 q('[data-junction]').textContent=joined?'join.':'Copy';q('[data-junction-label]').textContent=joined?'Intentions combined':stage==='loss'?'Later copy replaces it':stage==='first'?'First intention collected':'Same starting point';
 q('[data-source-a-status]').textContent=joined?'Independent logging edit kept':stage==='loss'?'Logging edit overwritten':stage==='first'?'Intention collected':'Recorded intention';q('[data-source-b-status]').textContent=joined?'Retry and timeout edits kept':stage==='loss'?'Recorded whole-value replacement':'Recorded intention';
 q('[data-output-context]').textContent=joined?'Collected changes · ready for review':stage==='loss'?'Recorded native overwrite · API + SDK read-back':stage==='first'?'First intention collected':'Shared value read from Flagsmith';q('[data-output-title]').textContent=joined?'Join · pre-write review':stage==='loss'?'Without a shared review':stage==='first'?'A’s submitted intention':'Shared starting value';q('[data-output-badge]').textContent=joined?pending?'1 overlap blocks preparation':'Ready to continue':stage==='loss'?'Logging lost':stage==='first'?'1 intention':'Starting config';
 q('[data-logging-value]').textContent=doc.logging.structured?'On':'Off';q('[data-logging-origin]').textContent=stage==='loss'?'B’s unchanged baseline value replaced A’s edit.':'';q('[data-logging-before]').hidden=stage==='start';q('[data-logging-previous]').textContent=stage==='loss'?'On':'Off';q('[data-logging-note]').textContent=joined?'Capacity agent’s change kept.':stage==='loss'?'B did not request this reversal.':stage==='first'?'Enabled by contributor A.':'Original setting shared by both contributors.';
 q('[data-retries-value]').textContent=doc.worker.retries;q('[data-retries-note]').textContent=joined?'Reliability agent’s change kept.':stage==='loss'?'Contributor B’s change.':'Original value.';all('.s-retry-art i').forEach((el,i)=>el.classList.toggle('is-set',i<doc.worker.retries));
 q('[data-timeout-value]').textContent=(doc.worker.timeout_ms/1000)+'s';q('[data-timeout-note]').textContent=joined?'Reliability agent’s change kept.':stage==='loss'?'Contributor B’s change.':'Original value.';
 q('[data-workers-value]').textContent=pending?'Choose':doc.worker.concurrency;q('[data-workers-note]').textContent=pending?'Both changed this field: 6 or 8.':joined?'Your explicit choice.':stage==='loss'?'Contributor B’s value.':stage==='first'?'Contributor A’s value.':'Original worker limit.';all('.s-worker-art i').forEach((el,i)=>{el.classList.toggle('is-set',!pending&&i<doc.worker.concurrency);el.classList.toggle('is-unresolved',pending);});
 q('[data-status-title]').textContent=joined&&choice?'The reviewed JSON is ready for authorized continuation.':intro[stage][0];q('[data-status-copy]').textContent=joined&&choice?'Independent edits and the selected worker limit are included. Your agent can retrieve this exact result; native permissions and source checks still govern application.':intro[stage][1];q('[data-action=next]').textContent=intro[stage][2];
 q('.s-worker-choice').hidden=!joined;q('.s-worker-choice strong').textContent=choice?'Worker choice included':'Resolve only the overlap';q('.s-worker-choice small').textContent=choice?'The independent changes stay with your choice.':'Your agent can use your policy, or you can choose here.';q('.s-options').innerHTML=conflict.choices.map(c=>`<button class="cursor-interaction ${c.actors[0]==='original'?'s-original':''}" data-choice="${c.id}" aria-pressed="${choice===c.id}"><span>${c.actors[0]==='original'?'Keep original':c.actors.includes('capacity')?'Capacity agent':'Reliability agent'}</span><strong>${c.value}<small> workers</small></strong><i aria-hidden="true">${choice===c.id?'✓':'↗'}</i></button>`).join('');
 const combined=mergeDocuments(base,variants,choice?{[conflict.path]:choice}:{}),kept=combined.changes.filter(c=>c.path!==conflict.path).length;
 q('.s-real-review>div>strong').textContent=joined?choice?`${kept} changes kept. Your choice included.`:`${kept} changes combined. One decision remains.`:'Continue with these requests.';
 q('[data-action=open-review]').innerHTML='Open this review <span aria-hidden="true">↗</span>';
 q('[data-result-json]').textContent=JSON.stringify(doc,null,2);q('[data-result-hash]').textContent='JSON SHA-256: '+hash(doc);q('[data-result-evidence]').textContent=joined&&pending?'Unresolved preview: the original worker limit remains until a choice is made.':joined&&hash(doc)===proof.recordedResult.sha256?'Matches the recorded API + SDK result from '+new Date(proof.recordedResult.at).toISOString()+'. This preview makes no new native change.':'Local replay state. This view has not published a change.';
 if(motion&&!reduced()&&previous){for(const name of ['logging','retries','timeout','workers']){const changed=name==='logging'?previous.logging.structured!==doc.logging.structured:previous.worker[name==='workers'?'concurrency':name==='timeout'?'timeout_ms':'retries']!==doc.worker[name==='workers'?'concurrency':name==='timeout'?'timeout_ms':'retries'];if(changed){q('[data-setting='+name+'] .s-setting-value').animate([{opacity:.4,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'ease-out'});q('[data-setting='+name+']').animate([{background:stage==='loss'&&name==='logging'?'#edb58f33':'#d4b6ff30'},{background:'transparent'}],{duration:850,easing:'ease-out'});}}}
 requestAnimationFrame(()=>{if(version!==renderVersion)return;draw();if(motion)explainMotion(previousStage);});if(persist)save();
}
function show(next,{persist=true}={}){stage=next;render({persist});}
function play(){traceActor=null;if(playing){stop();clearMotion();return;}playing=true;all('[data-action=play]').forEach(button=>button.textContent='Pause walkthrough');const sequence=['start','first','join'];let index=0;choice=null;const next=()=>{show(sequence[index++],{persist:false});if(index<sequence.length){timer=setTimeout(next,reduced()?2300:2800);}else{stop();save();}};next();}
function setup(route){
 const dialog=q('.s-setup-dialog'),opening=!dialog.open;
 all('[data-setup-panel]').forEach(panel=>panel.hidden=panel.dataset.setupPanel!==route);all('[data-setup]').forEach(button=>button.setAttribute('aria-expanded',String(button.dataset.setup===route)));
 if(opening){dialog.showModal();q(route==='agent'?'[data-action=copy]':'.s-setup-dialog [data-setup=manual]').focus({preventScroll:true});}
}
root.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.action==='close-setup'){q('.s-setup-dialog').close();return;}if(button.dataset.action==='open-review'){stop();clearMotion();await openReview(button);return;}if(button.dataset.action==='play'){play();return;}stop();if(button.dataset.traceActor){traceActor=traceActor===button.dataset.traceActor?null:button.dataset.traceActor;draw();return;}if(button.dataset.stage){show(button.dataset.stage);return;}if(button.dataset.choice){choice=button.dataset.choice;show('join');q('[data-choice="'+choice+'"]').focus({preventScroll:true});return;}if(button.dataset.setup){setup(button.dataset.setup);return;}if(button.dataset.action==='solve'){show('join');q('.s-scene').scrollIntoView({behavior:reduced()?'instant':'smooth',block:'nearest'});return;}if(button.dataset.action==='replay'){show('start');q('.s-lab-top').scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});return;}if(button.dataset.action==='next'){if(stage==='join'){q('.s-code').open=true;q('.s-code').scrollIntoView({behavior:reduced()?'instant':'smooth',block:'nearest'});}else show(stage==='start'?'first':'join');return;}if(button.dataset.action==='copy-install'){const panel=q('[data-setup-panel=manual]'),text=panel.querySelector('[data-install-commands]').textContent;try{await navigator.clipboard.writeText(text);panel.querySelector('.s-install-copy-status').textContent='Copied. Run these commands in your terminal.';}catch{const field=panel.querySelector('textarea');field.hidden=false;field.value=text;field.focus();field.select();panel.querySelector('.s-install-copy-status').textContent='Select and copy these commands.';}return;}if(button.dataset.action==='copy'){const text='I have an existing project and want to try Flagsmith. Set it up and verify actual application behavior. Follow https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/rooms/skills/flagsmith-project/SKILL.md . Use my existing authorized instance when available. Recommend Join only when separately authored JSON changes benefit from shared review; handle its setup and return the useful result. Ask for the application project if none is identified.';try{await navigator.clipboard.writeText(text);q('.s-copy-status').textContent='Copied. Give this to the agent working in your project.';}catch{const field=q('[data-setup-panel=agent] textarea');field.hidden=false;field.value=text;field.focus();field.select();q('.s-copy-status').textContent='Copy this request to your project’s agent.';}}});
function restore(saved){const s=saved?.modelContent;if(s?.hero!=='join-collaboration-story/v2')return;stop();stage=Object.hasOwn(intro,s.stage)?s.stage:'join';choice=conflict.choices.some(c=>c.id===s.choice)?s.choice:null;render({motion:false});}
q('.s-setup-dialog').addEventListener('close',()=>all('[data-setup]').forEach(button=>button.setAttribute('aria-expanded','false')));
for(const variant of variants)q('[data-submitted-json='+variant.id+']').textContent=JSON.stringify(variant.document,null,2);
q('[data-baseline-json]').textContent=JSON.stringify(base,null,2);q('[data-source-target]').textContent=`Recorded source: project ${proof.native.project} / environment ${proof.native.environment} / ${proof.native.name}. Each update replaces this flag’s JSON value.`;q('[data-loss-time]').textContent='Recorded '+new Date(proof.at).toISOString()+'.';q('[data-native-time]').textContent='Verified '+new Date(proof.recordedResult.at).toISOString()+'.';q('[data-native-hash]').textContent=proof.recordedResult.sha256;
window.joinHeroStory={state:()=>({stage,choice,document:current(),sha256:hash(current()),unresolved:stage==='join'&&!choice?1:0,playing})};matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',event=>{if(event.matches){stop();clearMotion();}});new ResizeObserver(draw).observe(q('.s-scene'));render({motion:false});restore(window.openai?.widgetState);window.addEventListener('openai:set_globals',event=>{if(event.detail?.globals?.widgetState)restore(event.detail.globals.widgetState);});

})();
