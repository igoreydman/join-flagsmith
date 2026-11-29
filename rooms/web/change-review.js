// The manual workspace and portable review use one visual component. Native
// execution remains in the existing role-gated workspace controller.
import {renderReviewScene,layoutReviewScene} from './review-scene.js';
export class ChangeReview {
  constructor({esc,icon,label,value,actorName,render,receipt}){
    Object.assign(this,{esc,icon,label,value,actorName,render,receipt});
    this.path=null;this.roomID=null;this.query='';this.filter='all';this.observer=null;this.observed=null;
  }
  fields(room){
    const rows=new Map(room.result.conflicts.map(conflict=>[conflict.path,{path:conflict.path,conflict,before:conflict.base,after:conflict.choices.find(c=>c.id===conflict.selected),actors:[...new Set(conflict.choices.flatMap(c=>c.actors).filter(id=>id!=='original'))]}]));
    for(const change of room.result.changes){if(rows.has(change.path))Object.assign(rows.get(change.path),{after:change.after});else rows.set(change.path,change);}
    return [...rows.values()];
  }
  text(packed,before=false){return !packed?'Choose value':!packed.present?(before?'Not present':'Removed'):this.value(packed);}
  renderSurface(room,{ready=false,busy=false,editable=false,inspectionOnly=false}={}){
    if(this.roomID!==room.id){this.roomID=room.id;this.path=null;this.query='';this.filter='all';}
    const rows=this.fields(room);
    const selected=rows.find(row=>row.path===this.path)??rows.find(row=>row.conflict&&!row.conflict.selected)??rows[0];
    this.path=selected?.path??null;
    const native=!!room.source;
    let stage=room.archived?'archived':room.agentError?'error':room.status==='verified'?'verified':room.status==='applying'?'applying':['prepared','received'].includes(room.status)?native?(room.delivery==='native'?'native-prepared':'prepared'):'local_result':'review';
    let mode=room.status==='review'||inspectionOnly?'review':room.verification||(!native&&['prepared','received'].includes(room.status))?'result':'handoff';
    if(room.archived)mode='result';
    const message=room.agentError??(room.nativeRequired?'Continue through this environment’s native Flagsmith approval workflow.':stage==='prepared'?'The reviewed value is ready for your agent to retrieve.':'');
    return renderReviewScene({embedded:true,receipt:this.receipt(room),visualContext:room.visualContext??null,presentation:room.presentation??null,fieldMetadata:room.fields??{},result:room.result,rows,activePath:this.path,editable:editable&&!inspectionOnly,ready,busy,busyLabel:'Saving…',readyLabel:room.delivery==='native'?'Ready to apply':'Ready to continue',waiting:room.waitingActors??[],mode,transportState:{state:stage,message},agentHandoffAction:room.delivery==='agent'&&room.status==='prepared'&&!room.practice&&!room.archived?'copy-brief':null,continueAction:'prepare',continueLabel:room.practice?'Finish practice':room.delivery==='native'?'Review & apply':'Continue with agent'}, {esc:this.esc,label:this.label,value:packed=>this.text(packed),names:ids=>ids.map(this.actorName).join(' + ')});
  }
  afterRender(container){
    const scene=container.querySelector('.join-review-scene');
    if(!scene){this.observer?.disconnect();this.observed=null;return;}
    if(this.observed!==scene){this.observer?.disconnect();this.observed=scene;if(typeof ResizeObserver!=='undefined'){this.observer=new ResizeObserver(()=>layoutReviewScene(scene));this.observer.observe(scene);}}
    layoutReviewScene(scene);
  }
}
