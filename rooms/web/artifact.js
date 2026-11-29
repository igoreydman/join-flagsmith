const root=document.getElementById('join-portable-review'),app=root.querySelector('.jp-app');
let r=payload.receipt,editable=r.review.status==='review'&&!r.review.archived;
const originalRoom=r.review.id;
let capturedVisuals=typeof reviewVisuals==='undefined'?null:reviewVisuals;
const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const display=value=>!value?'Choose':!value.present?'Removed':typeof value.value==='string'?JSON.stringify(value.value):typeof value.value==='object'?JSON.stringify(value.value):String(value.value);
const names=ids=>(ids??[]).map(id=>id==='original'?'Original value':id==='flagsmith'?'Flagsmith source':r.contributors.find(p=>p.actor.id===id)?.actor.name??id).join(' + ');
const labels=path=>r.changes.find(c=>c.path===path)?.label??r.decisions.find(c=>c.path===path)?.label??path.split('/').at(-1)?.replaceAll('_',' ')??'Configuration';
let resolutions={...payload.resolutions},selected=null,notice='',sending=false,transportState={state:'review'},transportLocked=false,unsubscribe=null,subscribedTransport=null;
let identity=r.review.id+':'+r.review.revision+':'+hash(r.baseline);
function restore(saved){const data=saved?.privateContent;if(data?.identity===identity&&editable&&!transportLocked){const candidates=mergeDocuments(r.baseline,payload.variants,{}).conflicts;resolutions={...payload.resolutions};for(const[path,choice]of Object.entries(data.resolutions??{}))if(candidates.some(c=>c.path===path&&c.choices.some(v=>v.id===choice)))resolutions[path]=choice;selected=typeof data.selected==='string'?data.selected:null;}}
restore(window.openai?.widgetState);
function result(){return mergeDocuments(r.baseline,payload.variants,resolutions);}
function bundle(){const merged=result();return {schema:'join.review-decision/v1',room:r.review.id,revision:r.review.revision,sourceHash:hash(payload.current),baselineHash:hash(r.baseline),resultHash:hash(merged.document),resolutions:{...resolutions},document:merged.document};}
function persist(){const current=bundle(),modelContent={room:current.room,revision:current.revision,resolutions:current.resolutions,resultHash:current.resultHash};window.openai?.setWidgetState?.({modelContent,privateContent:{identity,resolutions,selected}})?.catch(()=>{});}
function rows(merged){const all=new Map(merged.conflicts.map(c=>[c.path,{path:c.path,before:c.base,after:c.choices.find(v=>v.id===c.selected),actors:[...new Set(c.choices.flatMap(v=>v.actors).filter(id=>id!=='original'))],conflict:c}]));for(const c of merged.changes)all.set(c.path,{...all.get(c.path),...c});return [...all.values()];}
function applyFreshReview(fresh){
 if(!fresh||fresh.schema!=='join.portable-review/v1'||fresh.receipt?.review?.id!==originalRoom||!Array.isArray(fresh.variants))throw Error('The updated review does not belong to this task.');
 const merged=mergeDocuments(fresh.receipt.baseline,fresh.variants,fresh.resolutions??{});
 if(hash(merged.document)!==fresh.receipt.result.sha256)throw Error('The updated review result does not match its receipt.');
 const oldIdentity=identity;
 for(const key of ['schema','receipt','variants','current','resolutions'])payload[key]=structuredClone(fresh[key]);
 r=payload.receipt;editable=r.review.status==='review'&&!r.review.archived;identity=r.review.id+':'+r.review.revision+':'+hash(r.baseline);
 if(capturedVisuals&&(capturedVisuals.baseline?.documentHash!==hash(r.baseline)||(capturedVisuals.proposals??[]).some(c=>{const variant=payload.variants.find(v=>v.id===c.actorId);return !variant||hash(variant.document)!==c.documentHash;})))capturedVisuals=null;
 resolutions={...payload.resolutions};if(identity!==oldIdentity)notice='';
}
function setTransportState(update){
 if(!update||typeof update!=='object')return;
 try{
  if(update.room&&update.room!==originalRoom)throw Error('The returned state belongs to another review.');
  if(update.review)applyFreshReview(update.review);
  const next={...update};
  if(['native-verified','verified'].includes(next.state)&&!r.verification)throw Error('A recorded native verification was not supplied.');
  transportState=next;
  transportLocked=!!next.submitted||['accepted','waiting','waiting_agent','native-prepared','prepared','applying','local-result','local_result','native-verified','verified','expired','archived','review-changed','review_changed'].includes(next.state);
  sending=false;notice='';render();
 }catch(error){sending=false;transportState={state:'error',message:error.message,recoverable:true,submitted:transportLocked};render();}
}
function installTransport(){
 const transport=window.joinReviewTransport;if(!transport||transport===subscribedTransport)return;
 unsubscribe?.();subscribedTransport=transport;
 if(typeof transport.subscribe==='function')unsubscribe=transport.subscribe(setTransportState);
}
function sceneMode(){
 const state=transportState.state;
 if(['accepted','waiting','waiting_agent','native-prepared','prepared','applying'].includes(state)||state==='error'&&transportState.submitted)return 'handoff';
 if(['local-result','local_result','native-verified','verified','archived'].includes(state)||r.review.archived)return 'result';
 if(!editable)return r.target&&!r.verification?'handoff':'result';
 return 'review';
}
function render(){
 const merged=result(),fields=rows(merged);selected=fields.some(f=>f.path===selected)?selected:fields.find(f=>f.conflict&&!f.conflict.selected)?.path??fields[0]?.path;
 const open=[...app.querySelectorAll('details')].filter(x=>x.open).map(x=>x.hasAttribute('data-inspection')?'inspection':x.className);
 app.innerHTML=renderReviewScene({receipt:r,visualContext:capturedVisuals,result:{...merged,sha256:hash(merged.document)},rows:fields,activePath:selected,editable:editable&&!transportLocked,ready:fields.length>0&&!merged.unresolved&&!r.result.waitingActors.length&&!transportLocked,waiting:r.result.waitingActors,busy:sending,busyLabel:'Returning decision…',readyLabel:'Ready to continue',notice,transportState,continueAction:'continue',continueLabel:window.joinReviewTransport?.label??(window.openai?.sendFollowUpMessage?'Continue with agent':'Copy agent task'),mode:sceneMode()},{esc:e,label:labels,value:display,names});
 for(const detail of app.querySelectorAll('details'))if(open.includes(detail.hasAttribute('data-inspection')?'inspection':detail.className))detail.open=true;
 requestAnimationFrame(()=>layoutReviewScene(app));
}
function download(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;root.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function inspect(){const detail=app.querySelector('[data-inspection]');if(detail){detail.open=true;detail.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});detail.querySelector('summary')?.focus({preventScroll:true});}}
function continuationPrompt(decision){return 'Continue the existing Join review using this exact decision bundle. Read the installed join-room help/agent guide; run `join-room resume decision.json` with this JSON. Re-read current review first and refuse a changed revision/source/hash. Do not infer new publishing authority. Prepare and retrieve the result; apply only when already authorized, respecting native Flagsmith approval, then verify and return a fresh result.\n'+JSON.stringify(decision);}
window.joinReview={setTransportState,getDecision:()=>structuredClone(bundle())};
root.addEventListener('click',async event=>{
 const button=event.target.closest('button');if(!button||button.disabled)return;
 if(button.dataset.action==='inspect'||button.dataset.action==='intro'){inspect();return;}
 if(button.dataset.action==='focus'||button.hasAttribute('data-field')){selected=button.dataset.field??button.dataset.path;render();persist();app.querySelector('.jp-decision-heading')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'});return;}
 if(button.hasAttribute('data-choice')&&editable&&!transportLocked&&!sending){const path=button.dataset.path??selected;const conflict=result().conflicts.find(c=>c.path===path);if(!conflict?.choices.some(c=>c.id===button.dataset.choice))return;selected=path;resolutions[path]=button.dataset.choice;notice='';render();persist();[...app.querySelectorAll('[data-choice]')].find(b=>b.dataset.choice===button.dataset.choice&&b.dataset.path===path)?.focus({preventScroll:true});return;}
 if(button.dataset.action==='download'){download(editable&&!transportLocked?bundle():r,'join-'+r.review.id+(editable&&!transportLocked?'-decision':'-receipt')+'.json');notice='Exported exact '+(editable&&!transportLocked?'decision bundle.':'recorded receipt.');render();return;}
 if(button.dataset.action==='refresh-review'){
  if(transportState.review&&['review-changed','review_changed'].includes(transportState.state)){transportState={state:'review'};transportLocked=false;notice='Review the updated values before continuing.';render();return;}
  if(typeof window.joinReviewTransport?.refresh==='function'){sending=true;render();try{await window.joinReviewTransport.refresh();}catch(error){setTransportState({state:'error',message:error.message,recoverable:true,submitted:transportLocked});}finally{sending=false;render();}}return;
 }
 if(button.dataset.action==='continue'&&editable&&!transportLocked&&!sending){
  const decision=bundle();if(result().unresolved||r.result.waitingActors.length||!rows(result()).length)return;
  const prompt=continuationPrompt(decision);sending=true;render();
  if(typeof window.joinReviewTransport?.continue==='function'){
   try{const response=await window.joinReviewTransport.continue({decision,prompt});if(response)setTransportState(response);else{sending=false;transportState={state:'error',message:'The review did not acknowledge this decision. Inspect its status before retrying.',recoverable:true};render();}}
   catch(error){if(!['expired','review-changed'].includes(transportState.state))setTransportState({state:'error',message:error.message,recoverable:true,submitted:false});}return;
  }
  try{
   if(window.openai?.sendFollowUpMessage){await window.openai.sendFollowUpMessage({prompt,title:'Continue the reviewed changes'});setTransportState({state:'accepted',message:'Sent to your agent. Native changes have not been made by this view.',submitted:true});}
   else{await navigator.clipboard.writeText(prompt);sending=false;notice='Agent task copied. Give it to the agent already working on your project.';render();}
  }catch{sending=false;download(decision,'join-'+r.review.id+'-decision.json');notice='Exported the decision for your agent; direct continuation is unavailable here.';render();}
 }
});
root.addEventListener('keydown',event=>{const current=event.target.closest?.('[data-choice]');if(!current||!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(event.key))return;const buttons=[...app.querySelectorAll('[data-choice]:not(:disabled)')],index=buttons.indexOf(current),step=['ArrowDown','ArrowRight'].includes(event.key)?1:-1;event.preventDefault();buttons[(index+step+buttons.length)%buttons.length]?.focus();});
window.addEventListener('resize',()=>layoutReviewScene(app));
window.addEventListener('openai:set_globals',event=>{if(event.detail?.globals?.widgetState){restore(event.detail.globals.widgetState);render();}});
window.addEventListener('join:transport-ready',installTransport);
render();installTransport();
