import {createHash} from 'node:crypto';

const missing=Symbol('missing');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&x!==missing;
export const canonical=x=>x===missing?'~missing':Array.isArray(x)?'['+x.map(canonical).join(',')+']':object(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
export const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const equal=(a,b)=>canonical(a)===canonical(b);
const pack=x=>x===missing?{present:false}:{present:true,value:x};
const escape=x=>x.replaceAll('~','~0').replaceAll('/','~1');
export function validateDocument(value){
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
export function applyChanges(base,changes){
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
export function mergeDocuments(base,variants,resolutions={}){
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
