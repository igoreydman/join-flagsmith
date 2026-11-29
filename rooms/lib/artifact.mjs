import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {buildReceipt} from './receipt.mjs';
import {applyChanges,mergeDocuments,hash,canonical} from './merge.mjs';

export function portableReview(room){
 const receipt=buildReceipt(room,{origin:''});
 receipt.decisions.forEach(c=>c.label=room.fields[c.path]?.label??c.path);
 const variants=room.proposals.map(p=>({id:p.actor.id,document:p.changes.length?applyChanges(room.base,p.changes):structuredClone(room.base)}));
 if(room.source&&hash(room.current)!==hash(room.base))variants.push({id:'flagsmith',document:structuredClone(room.current)});
 const resolutions=Object.fromEntries(room.result.conflicts.filter(c=>c.selected).map(c=>[c.path,c.selected]));
 const result=mergeDocuments(room.base,variants,resolutions);
 if(hash(result.document)!==room.result.sha256)throw Error('The portable result does not match this review. Refresh before exporting.');
 return {schema:'join.portable-review/v1',receipt,variants,current:structuredClone(room.current),resolutions};
}

export function validateDecision(room,bundle){
 if(bundle?.schema!=='join.review-decision/v1'||bundle.room!==room.id)throw Error('This decision belongs to another review.');
 if(room.archived||room.status!=='review')throw Error('This review is closed or archived.');
 if(bundle.revision!==room.revision||bundle.sourceHash!==hash(room.current)||bundle.baselineHash!==hash(room.base))throw Error('The review changed. Export a fresh review before continuing.');
 if(!bundle.resolutions||Array.isArray(bundle.resolutions)||typeof bundle.resolutions!=='object')throw Error('Invalid decisions.');
 const portable=portableReview(room),unresolved=mergeDocuments(room.base,portable.variants,{});
 for(const [path,choice]of Object.entries(bundle.resolutions))if(!unresolved.conflicts.some(c=>c.path===path&&c.choices.some(v=>v.id===choice)))throw Error('A decision is not one of this review’s actual choices.');
 const result=mergeDocuments(room.base,portable.variants,bundle.resolutions);
 if(result.unresolved)throw Error('Resolve every remaining decision before continuing.');
 if(hash(result.document)!==bundle.resultHash||bundle.document!==undefined&&canonical(bundle.document)!==canonical(result.document))throw Error('The decision result hash or document does not match.');
 return {resolutions:bundle.resolutions,result};
}

export async function artifactHTML(room,{variant='standard',visualContext=room.visualContext??null}={}){
 if(!['standard','loom'].includes(variant))throw Error('Unknown interactive review treatment.');
 const web=new URL('../web/',import.meta.url);
 let [template,core,sha,client,css]=await Promise.all(['artifact.html','../lib/merge.mjs','sha256.js','artifact.js',variant==='loom'?'loom.css':'artifact.css'].map(name=>fs.readFile(new URL(name,web),'utf8')));
 if(variant==='loom'){
  const renderer=await fs.readFile(new URL('loom-render.js',web),'utf8');
  const start=client.indexOf('function render(){'),end=client.indexOf('function download(',start);
  if(start<0||end<0)throw Error('Interactive review renderer unavailable.');
  client=client.slice(0,start)+renderer+'\n'+client.slice(end);
 }
 const sharedRenderer=await fs.readFile(new URL('review-scene.js',web),'utf8');
 const bundled=sharedRenderer.replaceAll('export ','')+'\n'+sha.replaceAll('export ','')+'\nconst createHash=algorithm=>{if(algorithm!=="sha256")throw Error("Unsupported hash");let input="";return {update(value){input+=value;return this},digest(){return sha256(input)}}};\n'+core.replace(/^import .*node:crypto.*;\s*/,'').replaceAll('export ','');
 const data=JSON.stringify(portableReview(room)).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
 const font=await fs.readFile(new URL('../../src/web/fonts/inter-c940764593d0.woff2',import.meta.url));
 const fontCSS='@font-face{font-family:JoinInter;src:url(data:font/woff2;base64,'+font.toString('base64')+') format("woff2");font-style:normal;font-weight:100 900;font-display:swap}';
 const visualData=JSON.stringify(visualContext).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
 const result=template.replace('/*JOIN_CSS*/',fontCSS+css).replace('/*JOIN_CODE*/',bundled+'\nconst payload='+data+';\nconst reviewVisuals='+visualData+';\n'+client);
 if(Buffer.byteLength(result)>950000)throw Error('This review exceeds the inline size limit. Use the local review UI and JSON receipt for this configuration.');
 return result;
}
