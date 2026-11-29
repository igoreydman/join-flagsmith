import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Rooms} from '../lib/store.mjs';
import {portableReview} from '../lib/artifact.mjs';
import {validateBundle} from '../lib/supabase.mjs';

test('application context survives a real portable export and private-storage validation without expanding credential allowlists',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'join-context-'));
 try{
  const rooms=await new Rooms(directory).init();
  let room=await rooms.create({title:'Checkout',base:{delivery:{fee:10}},fields:{'/delivery/fee':{label:'Delivery fee',description:'Charged per order.',unit:'USD per order',type:'number'}}});
  room=await rooms.propose(room.id,{actor:{id:'a',name:'Checkout'},document:{delivery:{fee:8}}});
  room.fields['/delivery/fee'].token='never-export-this-private-extension';
  const bundle=portableReview(room),clean=validateBundle('review',bundle);
  assert.deepEqual(clean.receipt.fieldMetadata['/delivery/fee'],{label:'Delivery fee',description:'Charged per order.',unit:'USD per order',type:'number'});
  assert(!JSON.stringify(clean).includes('never-export-this-private-extension'));
  const malformed=structuredClone(bundle);malformed.receipt.fieldMetadata['/delivery/fee'].token='disallowed';
  assert.throws(()=>validateBundle('review',malformed),/field metadata/);
  const wrongType=structuredClone(bundle);wrongType.receipt.fieldMetadata['/delivery/fee'].unit={secret:'disallowed'};
  assert.throws(()=>validateBundle('review',wrongType),/metadata must be text/);
  const legacy=structuredClone(bundle);delete legacy.receipt.fieldMetadata;
  assert.equal(validateBundle('review',legacy).receipt.result.document.delivery.fee,8);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});
