import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
test('missing Docker fails promptly with a recovery instruction',async()=>{
  const temp=await fs.realpath(await fs.mkdtemp(path.join(tmpdir(),'join-no-docker-')));
  try{
    await fs.mkdir(path.join(temp,'scripts'));
    await fs.copyFile(path.join(root,'scripts/stock.mjs'),path.join(temp,'scripts/stock.mjs'));
    const result=spawnSync(process.execPath,[path.join(temp,'scripts/stock.mjs')],{
      env:{...process.env,PATH:temp},encoding:'utf8',timeout:4000,
    });
    assert.notEqual(result.error?.code,'ETIMEDOUT','Missing Docker must not enter the native health wait.');
    assert.equal(result.status,1);
    assert.match(result.stderr,/Docker is not available on PATH/);
    assert.match(result.stderr,/retry/);
  }finally{
    await fs.rm(temp,{recursive:true,force:true});
  }
});
