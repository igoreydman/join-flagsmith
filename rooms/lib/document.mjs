import {canonical,validateDocument} from './merge.mjs';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const pointer=key=>key.replaceAll('~','~0').replaceAll('/','~1');
const words=text=>text.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase());
export function validateFields(fields){
  if(!object(fields)||Object.keys(fields).length>5000)throw Error('Use a field metadata map with at most5,000 paths.');
  for(const [field,metadata] of Object.entries(fields)){
    if(field!==''&&(!field.startsWith('/')||/~(?![01])/.test(field)))throw Error('Use valid JSON Pointer field paths.');
    const keys=field===''?[]:field.slice(1).split('/').map(key=>key.replaceAll('~1','/').replaceAll('~0','~'));
    if(keys.some(key=>['__proto__','prototype','constructor'].includes(key)))throw Error('Reserved field path.');
    if(!object(metadata))throw Error('Use an object for each field metadata entry.');
    for(const key of ['label','description','unit','type'])if(metadata[key]!==undefined&&typeof metadata[key]!=='string')throw Error('Field '+key+' must be text.');
    validateDocument(metadata);
  }
  return fields;
}
export function diffDocuments(before,after,path=''){
  validateDocument(before);validateDocument(after);
  if(canonical(before)===canonical(after))return [];
  if(object(before)&&object(after))return [...new Set([...Object.keys(before),...Object.keys(after)])].flatMap(key=>{
    const p=path+'/'+pointer(key);
    if(!Object.hasOwn(after,key))return [{op:'remove',path:p}];
    if(!Object.hasOwn(before,key))return [{op:'add',path:p,value:after[key]}];
    return diffDocuments(before[key],after[key],p);
  });
  return [{op:'replace',path,value:after}];
}
export function describeFields(document){
  validateDocument(document);const fields={};
  function visit(value,path,parents){
    if(object(value)&&Object.keys(value).length){for(const [key,child] of Object.entries(value))visit(child,path+'/'+pointer(key),[...parents,key]);return;}
    fields[path]={label:parents.length>1&&['enabled','value','limit','name'].includes(parents.at(-1))?words(parents.at(-2))+' '+words(parents.at(-1)).toLowerCase():parents.length?words(parents.at(-1)):'Configuration',description:parents.length>1?parents.slice(0,-1).map(words).join(' › '):'',type:value===null?'null':Array.isArray(value)?'array':typeof value};
  }
  visit(document,'',[]);return fields;
}
