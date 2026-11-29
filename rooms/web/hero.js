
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

const createHash=()=>{let input="";return {update(value){input+=value;return this},digest(){return sha256(input)}}};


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



const root=document.getElementById('join-payoff'),q=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)],reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const base={express_checkout:false,chat_support:false,order_limit:5},proposals=[{id:'agent',document:{express_checkout:true,chat_support:false,order_limit:8}},{id:'teammate',document:{express_checkout:false,chat_support:true,order_limit:12}}];
let phase='ready',choice=null,flag=false,version=0,lastSaved=null;const timers=new Set(),animations=new Set();
function cancel(){version++;timers.forEach(clearTimeout);timers.clear();animations.forEach(a=>a.cancel());animations.clear();all('.jp-packet').forEach(el=>el.remove());}
function later(fn,ms){const token=version,id=setTimeout(()=>{timers.delete(id);if(token===version)fn();},reduced()?0:ms);timers.add(id);}
function animate(el,frames,options){if(reduced()||!el)return null;const a=el.animate(frames,options);animations.add(a);a.finished.catch(()=>{}).finally(()=>animations.delete(a));return a;}
function save(){const modelContent={hero:'join-payoff-v1',phase,choice,featureFlag:flag};lastSaved=JSON.stringify(modelContent);try{window.openai?.setWidgetState?.({modelContent,privateContent:null})?.catch(()=>{});}catch{}}
function status(text){q('.jp-status').textContent=text;}
function app(doc,{draft=false,unresolved=0}={}){root.dataset.phase=phase;root.dataset.result=JSON.stringify(doc);root.dataset.unresolved=String(unresolved);q('.jp-checkout').textContent=doc.express_checkout?'Express checkout · Pay $28':'Continue to delivery';q('.jp-checkout').classList.toggle('is-on',doc.express_checkout);q('.jp-fields').innerHTML=doc.express_checkout?'<span>Saved details · Ready to pay</span>':'<span>Email</span><span>Delivery</span><span>Payment</span>';q('.jp-support').hidden=!doc.chat_support;q('.jp-limit-value').textContent=unresolved?'LIMIT / YOU DECIDE':`LIMIT / ${doc.order_limit}`;q('.jp-draft-label').textContent=draft?'Proposed app behavior':'Current app';q('.jp-checkout-summary').textContent='01 · Checkout: '+(doc.express_checkout?'on':'off');q('.jp-chat-summary').textContent='02 · Chat: '+(doc.chat_support?'on':'off');}
function anchor(el,edge){const r=el.getBoundingClientRect(),s=q('.jp-scene').getBoundingClientRect();return{x:r.left-s.left+(edge==='left'?0:edge==='right'?r.width:r.width/2),y:r.top-s.top+(edge==='top'?0:edge==='bottom'?r.height:r.height/2)};}
function wires(){const scene=q('.jp-scene'),s=scene.getBoundingClientRect(),small=s.width<560;const hub=q('.jp-press'),a=anchor(q('[data-source=a]'),small?'bottom':'right'),b=anchor(q('[data-source=b]'),small?'bottom':'right'),h1=anchor(hub,small?'top':'left'),h2=anchor(hub,'right'),out=anchor(q('.jp-app'),'left');const path=(a,b,vertical=false)=>vertical?`M${a.x},${a.y} C${a.x},${a.y+25} ${b.x},${b.y-25} ${b.x},${b.y}`:`M${a.x},${a.y} C${a.x+28},${a.y} ${b.x-28},${b.y} ${b.x},${b.y}`;const d={a:path(a,h1,small),b:path(b,h1,small),out:path(h2,out)};q('.jp-wires').setAttribute('viewBox',`0 0 ${s.width} ${s.height}`);for(const key of['a','b','out']){q(`[data-path=${key}]`).setAttribute('d',d[key]);q(`[data-flow=${key}]`).setAttribute('d',d[key]);}}
function pulse(key,delay=0){if(reduced())return;const path=q(`[data-flow=${key}]`),len=path.getTotalLength();path.style.strokeDasharray=`21 ${len+21}`;animate(path,[{strokeDashoffset:len+21,opacity:0},{strokeDashoffset:len*.72,opacity:1,offset:.2},{strokeDashoffset:0,opacity:1,offset:.8},{strokeDashoffset:-21,opacity:0}],{duration:560,delay,easing:'ease-in-out'});}
function packet(label,from,to,{delay=0,duration=700,fromOffsetY=0,toOffsetY=0}={}){if(reduced())return;const scene=q('.jp-scene'),s=scene.getBoundingClientRect(),a=from.getBoundingClientRect(),b=to.getBoundingClientRect(),el=document.createElement('span');el.className='jp-packet';el.textContent=/checkout/i.test(label)?'01':/chat/i.test(label)?'02':label;el.setAttribute('aria-hidden','true');el.style.left=a.left-s.left+a.width/2+'px';el.style.top=a.top-s.top+a.height/2+fromOffsetY+'px';scene.append(el);const dx=b.left+b.width/2-a.left-a.width/2,dy=b.top+b.height/2-a.top-a.height/2+toOffsetY-fromOffsetY;const animation=animate(el,[{transform:'translate(-50%,-50%) scale(.85)',opacity:0},{transform:'translate(-50%,-50%) scale(1)',opacity:1,offset:.15},{transform:`translate(calc(-50% + ${dx*.75}px),calc(-50% + ${dy*.75}px)) scale(1)`,opacity:1,offset:.7},{transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`,opacity:0}],{duration,delay,easing:'ease-in-out'});animation?.finished.catch(()=>{}).finally(()=>el.remove());}
function joinMotion(){wires();const hub=q('.jp-press');pulse('a');pulse('b',100);pulse('out',760);packet('Checkout on',q('[data-source=a]'),hub,{toOffsetY:-43});packet('Chat on',q('[data-source=b]'),hub,{delay:100,toOffsetY:43});packet('Checkout kept',hub,q('.jp-checkout'),{delay:760,duration:740,fromOffsetY:-43});packet('Chat kept',hub,q('.jp-support'),{delay:860,duration:740,fromOffsetY:43});animate(hub,[{transform:'translateY(0)'},{transform:'translateY(7px)',offset:.35},{transform:'translateY(0)'}],{duration:620,easing:'ease-in-out'});animate(q('.jp-checkout'),[{boxShadow:'0 0 0 0 #b78ce900'},{boxShadow:'0 0 0 5px #b78ce9aa',offset:.5},{boxShadow:'0 0 0 0 #b78ce900'}],{duration:800,delay:780});animate(q('.jp-support'),[{transform:'scale(.85)'},{transform:'scale(1.12)',offset:.65},{transform:'scale(1)'}],{duration:480,delay:1080});}
function ready(){phase='ready';choice=null;all('.jp-tag').forEach(el=>el.textContent='Proposal');app(base);q('.jp-resolution').hidden=true;q('.jp-press span').textContent='Combine these edits';q('.jp-press').setAttribute('aria-label','Join these changes');q('.jp-payoff').textContent='Keep both changes.';q('[data-compare]').textContent='Show what can get lost';status('Two proposed edits. Press Join to see what survives together.');wires();}
function combine({motion=true,persist=true}={}){phase='combined';const conflict=mergeDocuments(base,proposals,{}).conflicts[0];const merged=mergeDocuments(base,proposals,choice?{[conflict.path]:choice}:{});app(merged.document,{draft:true,unresolved:merged.unresolved});q('.jp-resolution').hidden=false;all('.jp-tag').forEach(el=>el.textContent=choice?'Reviewed':'Conflict');q('.jp-resolution p').innerHTML=choice?'<strong>Both features kept. Your draft is ready.</strong><span>The chosen order limit is included.</span>':'<strong>Both features kept. One decision left.</strong><span>They chose different order limits. Pick yours.</span>';q('.jp-options').innerHTML=conflict.choices.map(c=>`<button data-choice="${c.id}" aria-pressed="${choice===c.id}">${c.value}${c.actors[0]==='original'?' · original':' orders'}</button>`).join('');q('.jp-press span').textContent=choice?'Replay the merge':'2 changes kept';q('.jp-press').setAttribute('aria-label','Replay Join merge');q('.jp-payoff').textContent=choice?'One reviewed draft.':'You decide the limit.';q('[data-compare]').textContent='Compare separate writes';status(choice?'Checkout and chat survive together. No independent edit to reconstruct.':'Join keeps checkout and chat. It asks you only about the conflicting order limit.');wires();if(motion)joinMotion();if(persist)save();}
function compare(){phase='separate';choice=null;q('.jp-resolution').hidden=true;q('.jp-press span').textContent='Keep both with Join';q('.jp-press').setAttribute('aria-label','Join these changes');q('.jp-payoff').textContent='Watch the second write.';app(proposals[0].document,{draft:true});status('Agent’s whole-value update: express checkout is on.');q('[data-compare]').textContent='Replay separate writes';packet('First write: checkout on',q('[data-source=a]'),q('.jp-checkout'));later(()=>{phase='lost';app(proposals[1].document,{draft:true});q('.jp-payoff').textContent='Checkout was lost.';status('A stale whole-value update adds chat, but overwrites checkout. Press Join to keep both edits.');packet('Stale value: checkout off',q('[data-source=b]'),q('.jp-checkout'));save();},1350);}
function feature({toggle=true,persist=true}={}){phase='flagsmith';if(toggle)flag=!flag;q('.jp-flag-switch').setAttribute('aria-pressed',String(flag));q('.jp-flag-switch').textContent='Express checkout: '+(flag?'On':'Off');q('.jp-resolution').hidden=true;app({...base,express_checkout:flag});q('.jp-payoff').textContent='A feature flag in action.';q('.jp-press span').textContent='Combine shared edits';q('.jp-press').setAttribute('aria-label','Join these changes');status(flag?'Flagsmith makes express checkout visible. No new deployment. Join is optional for shared-edit review.':'Flagsmith hides express checkout. No new deployment. Join is optional for shared-edit review.');if(persist)save();}
function setup(route){if(route!=='agent'){location.assign('/?workspace=1');return;}const panel=q('.jp-setup');panel.hidden=false;if(route==='agent')panel.innerHTML='<h2>Keep building in your project.</h2><p>“Set up Flagsmith in my project. Verify it works. Recommend Join only if it removes work reviewing shared JSON edits.”</p><button class="jp-primary" data-copy>Copy request</button><p class="jp-copy-status" role="status"></p><textarea aria-label="Request for your project agent" readonly hidden></textarea>';else panel.innerHTML='<h2>Start with your project.</h2><p>Connect Flagsmith and verify a flag. Add Join if shared JSON edits need review. Join’s local tool requires Node.js and an authorized Flagsmith connection.</p><a class="jp-primary" href="https://docs.flagsmith.com/getting-started/feature-flags" target="_blank" rel="noopener noreferrer">Flagsmith setup guide</a>';panel.scrollIntoView({behavior:reduced()?'instant':'smooth',block:'nearest'});}
root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;cancel();if(b.hasAttribute('data-join'))return combine();if(b.hasAttribute('data-compare')){compare();save();return;}if(b.dataset.choice){choice=b.dataset.choice;combine({motion:false});q(`[data-choice="${choice}"]`)?.focus({preventScroll:true});return;}if(b.hasAttribute('data-flagsmith')){q('.jp-flag-explainer').hidden=!q('.jp-flag-explainer').hidden;return;}if(b.hasAttribute('data-flag'))return feature();if(b.dataset.setup)return setup(b.dataset.setup);if(b.hasAttribute('data-copy')){const text='Read the project setup skill: https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/rooms/skills/flagsmith-project/SKILL.md . Follow the official Flagsmith coding-agent setup: https://docs.flagsmith.com/getting-started/run-locally-with-a-coding-agent . Set up Flagsmith in my existing application project using its official setup path. Verify actual app behavior. Recommend Join only if it removes work reviewing overlapping edits to the same JSON setting. Ask which application project if none is identified; do not treat the Join development repository as my app.';try{await navigator.clipboard.writeText(text);q('.jp-copy-status').textContent='Copied. Give this to your project’s agent.';}catch{const field=q('textarea');field.hidden=false;field.value=text;field.focus();field.select();q('.jp-copy-status').textContent='Copy the selected request to your project’s agent.';}}});
function restore(snapshot){const v=snapshot?.modelContent;if(!v||v.hero!=='join-payoff-v1')return false;if(JSON.stringify(v)===lastSaved)return true;cancel();ready();flag=v.featureFlag===true;if(v.phase==='combined'){const choices=mergeDocuments(base,proposals,{}).conflicts[0].choices;choice=choices.some(c=>c.id===v.choice)?v.choice:null;combine({motion:false,persist:false});}else if(v.phase==='flagsmith'){q('.jp-flag-explainer').hidden=false;feature({toggle:false,persist:false});}else if(v.phase==='lost'){phase='lost';app(proposals[1].document,{draft:true});q('.jp-press span').textContent='Keep both with Join';q('.jp-payoff').textContent='Checkout was lost.';status('A stale whole-value update kept chat but lost checkout. Join can combine the original proposals.');}return true;}
const observer=new ResizeObserver(wires);observer.observe(q('.jp-scene'));window.addEventListener('resize',wires);if(!restore(window.openai?.widgetState))ready();window.addEventListener('openai:set_globals',e=>{if(e.detail?.globals?.widgetState)restore(e.detail.globals.widgetState);});
})();
