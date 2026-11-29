import {diffDocuments,describeFields} from './document.mjs';
import {hash,mergeDocuments} from './merge.mjs';
import {RoomError} from './store.mjs';

// Local learning data only. No connection, native source or credentials belong
// in this specification, preview, or the room it creates.
export function practiceSpec(){
  const base={worker:{concurrency:4,retries:2},logging:{level:'warn'}};
  const build=structuredClone(base);
  build.worker.concurrency=6;
  build.logging.level='info';
  const runtime=structuredClone(base);
  runtime.worker.concurrency=8;
  runtime.worker.retries=3;
  const intentions=[
    {actor:{id:'practice-build',name:'Build agent',kind:'agent'},document:build,summary:'Set concurrency to 6 and use info-level logging.'},
    {actor:{id:'practice-runtime',name:'Runtime agent',kind:'agent'},document:runtime,summary:'Set concurrency to 8 and retries to 3.'},
  ];
  return {
    title:'Practice a shared worker change',
    base,
    fields:{
      ...describeFields(base),
      '/worker/concurrency':{label:'Worker concurrency',description:'Build proposes 6. Runtime proposes 8.',type:'number'},
      '/worker/retries':{label:'Worker retries',description:'Runtime proposes 3.',type:'number'},
      '/logging/level':{label:'Logging level',description:'Build proposes info-level logging.',type:'string'},
    },
    expectedActors:intentions.map(p=>p.actor.id),
    proposals:intentions.map(p=>({...p,changes:diffDocuments(base,p.document),idempotencyKey:p.actor.id+'-v1'})),
  };
}

// Accept the exact choice ID returned by the real merge result, including the
// original value. Validate before opening a room so invalid choices leave none.
export function practicePreview(choice){
  const spec=practiceSpec();
  const variants=spec.proposals.map(p=>({id:p.actor.id,document:p.document}));
  let result=mergeDocuments(spec.base,variants);
  const resolutions={};
  if(choice!==undefined){
    const conflict=result.conflicts.find(c=>c.choices.some(option=>option.id===choice));
    if(typeof choice!=='string'||!conflict)throw new RoomError('Choose an available practice value.',400,'invalid_practice_choice');
    resolutions[conflict.path]=choice;
    result=mergeDocuments(spec.base,variants,resolutions);
  }
  return {...spec,practice:true,delivery:'agent',resolutions,result:{...result,sha256:hash(result.document)}};
}

export async function openPractice(rooms,choice){
  const preview=practicePreview(choice);
  let room=await rooms.create({
    title:preview.title,
    base:preview.base,
    fields:preview.fields,
    practice:true,
    delivery:'agent',
    expectedActors:preview.expectedActors,
  });
  for(const proposal of preview.proposals){
    room=await rooms.propose(room.id,{
      actor:proposal.actor,
      document:proposal.document,
      summary:proposal.summary,
      idempotencyKey:proposal.idempotencyKey,
    });
  }
  for(const [path,selected] of Object.entries(preview.resolutions)){
    room=await rooms.resolve(room.id,{revision:room.revision,path,choice:selected});
  }
  return room;
}
