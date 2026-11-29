// Optional captured project imagery for the visual review. No execution authority.
import fs from 'node:fs/promises';
import path from 'node:path';
import {hash,applyChanges} from './merge.mjs';

const text=(v,max)=>typeof v==='string'&&v.length<=max;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const error=message=>{throw Error('Project captures: '+message);};
function mime(bytes){if(bytes.length>12&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return'image/png';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return'image/jpeg';if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return'image/webp';return null;}
export async function loadVisualContext(filename,room){
 const absolute=path.resolve(filename),directory=await fs.realpath(path.dirname(absolute));
 const raw=await fs.readFile(absolute,'utf8');if(Buffer.byteLength(raw)>800000)error('keep the manifest below800KB.');
 let input;try{input=JSON.parse(raw);}catch{error('use a valid JSON capture manifest.');}
 return normalizeVisualContext(input,room,{readFile:async name=>{const resolved=await fs.realpath(path.resolve(directory,name));if(!resolved.startsWith(directory+path.sep))error('image files must stay inside the capture folder.');const stat=await fs.stat(resolved);if(stat.size>200000)error('compress each image below200KB.');return fs.readFile(resolved);}});
}
export async function normalizeVisualContext(input,room,{readFile}={}){
 if(input?.schema!=='join.visual-context/v1'||input.room!==room.id||input.baselineHash!==hash(room.base))error('the captures do not match this review and baseline.');
 if(!text(input.projectTitle,120)||!Array.isArray(input.proposals)||!Array.isArray(input.results)||input.proposals.length+input.results.length>10)error('provide a short project title and at most10 source/result captures.');
 let size=0;
 async function image(entry){
  if(!entry||!digest(entry.documentHash)||!text(entry.caption??'',240))error('each capture needs a configuration hash and short caption.');
  let bytes,type;
  if(typeof entry.file==='string'){
   if(!readFile)error('upload embedded images; server file paths are not accepted.');bytes=await readFile(entry.file);type=mime(bytes);
  }else if(typeof entry.src==='string'){
   const match=entry.src.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);if(!match)error('use an embedded PNG,JPEG or WebP image.');bytes=Buffer.from(match[2],'base64');type=mime(bytes);if(type!==match[1]||bytes.length>200000)error('the image type or size is invalid.');
  }else error('provide an image file or embedded image.');
  if(!type)error('only PNG,JPEG and WebP captures are supported.');const src='data:'+type+';base64,'+bytes.toString('base64');size+=src.length;if(size>700000)error('compress the capture set or include fewer images.');
  const result={documentHash:entry.documentHash,src,caption:entry.caption??''};
  if(entry.at!==undefined){if(!text(entry.at,40)||Number.isNaN(Date.parse(entry.at)))error('capture times must use an actual ISO timestamp.');result.at=entry.at;}
  if(entry.focus){const{x,y,width,height}=entry.focus;if(![x,y,width,height].every(Number.isFinite)||x<0||y<0||width<=0||height<=0||x+width>1.00001||y+height>1.00001)error('focus regions must fit the image.');result.focus={x,y,width,height};}
  return result;
 }
 const baseline=await image(input.baseline);if(baseline.documentHash!==hash(room.base))error('the baseline capture has the wrong configuration hash.');
 const proposals=[];for(const entry of input.proposals){const proposal=room.proposals.find(p=>p.actor.id===entry.actorId);if(!proposal||entry.documentHash!==hash(proposal.changes.length?applyChanges(room.base,proposal.changes):room.base))error('a source capture does not match the submitted intention.');proposals.push({...await image(entry),actorId:entry.actorId});}
 const results=[];for(const entry of input.results)results.push(await image(entry));
 return{schema:input.schema,room:room.id,baselineHash:hash(room.base),projectTitle:input.projectTitle,baseline,proposals,results};
}
