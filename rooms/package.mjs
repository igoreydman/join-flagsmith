import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..');
const destination=path.resolve(process.argv[2]??path.join(tmpdir(),'join-package'));
const staging=await fs.mkdtemp(path.join(tmpdir(),'join-package-source-'));
try{
  await fs.mkdir(destination,{recursive:true});
  const files=[
    'LICENSE','rooms/README.md','rooms/agent.mjs',
    'rooms/server.mjs','rooms/start-demo.mjs','rooms/package.mjs',
    'rooms/lib/receipt.mjs','rooms/lib/practice.mjs','rooms/lib/merge.mjs','rooms/lib/store.mjs','rooms/lib/native.mjs','rooms/lib/document.mjs','rooms/lib/workspace.mjs','rooms/lib/access.mjs',
    'rooms/lib/artifact.mjs','rooms/lib/visual-context.mjs','rooms/lib/project-captures.mjs','rooms/lib/remote-review.mjs','rooms/lib/bootstrap.mjs','rooms/lib/cloud.mjs','rooms/lib/supabase.mjs','rooms/lib/supabase-setup.mjs',
    'rooms/web/hero.html','rooms/web/hero.js','rooms/web/json.js','rooms/web/change-review.js','rooms/web/change-review.css','rooms/web/experience.js','rooms/web/experience.css','rooms/web/index.html','rooms/web/app.js','rooms/web/style.css','rooms/web/workspace.js',
    'rooms/web/sha256.js','rooms/web/artifact.html','rooms/web/artifact.js','rooms/web/artifact.css','rooms/web/review-scene.js','rooms/web/review-shell.css','rooms/web/loom-render.js','rooms/web/loom.css',
    'rooms/test/presentation.test.mjs','rooms/test/artifact.test.mjs','rooms/test/project-captures.test.mjs','rooms/test/remote-review.test.mjs','rooms/test/bootstrap.test.mjs','rooms/test/supabase.test.mjs','rooms/test/supabase-setup.test.mjs','rooms/test/cloud.test.mjs','rooms/test/supabase-rls.mjs','rooms/test/web-assets.test.mjs','rooms/test/review-context.test.mjs',
    'rooms/test/json-precision.test.mjs','rooms/test/metadata.test.mjs','rooms/test/receipt.test.mjs','rooms/test/backend-recovery.test.mjs','rooms/test/backend-config-recovery.test.mjs','rooms/test/backend-target-concurrency.test.mjs','rooms/test/backend-lock-recovery.test.mjs','rooms/test/identity.test.mjs','rooms/test/practice.test.mjs','rooms/test/first-use.test.mjs','rooms/test/merge.test.mjs','rooms/test/native.test.mjs','rooms/test/setup.test.mjs','rooms/test/workflow.test.mjs','rooms/test/workspace.test.mjs',
    'rooms/deploy/Dockerfile','rooms/deploy/compose.yaml','rooms/deploy/env.example','rooms/deploy/dockerignore',
    'rooms/deploy/supabase.sql','rooms/deploy/SUPABASE.md','rooms/deploy/ANYWHERE.md','rooms/scripts/anywhere-preview.mjs','rooms/scripts/watch-remote-review.mjs',
    'rooms/skills/flagsmith-project/SKILL.md','rooms/skills/flagsmith-project/references/join-handoff.md','rooms/skills/flagsmith-project/agents/openai.yaml',
    'scripts/stock.mjs','examples/stock-flagsmith/compose.yaml',
    'src/web/fonts/inter-c940764593d0.woff2','src/web/fonts/inter-OFL.txt',
    'src/web/fonts/ibm-plex-mono-52de70091213.woff2','src/web/fonts/ibmplexmono-OFL.txt',
  ];
  for(const file of files){
    const target=path.join(staging,file);
    await fs.mkdir(path.dirname(target),{recursive:true});
    await fs.copyFile(path.join(root,file),target);
  }
  await fs.copyFile(path.join(here,'deploy/dockerignore'),path.join(staging,'.dockerignore'));
  await fs.copyFile(path.join(here,'README.md'),path.join(staging,'README.md'));
  await fs.chmod(path.join(staging,'rooms/agent.mjs'),0o755);
  const metadata={
    name:'join-flagsmith',version:'1.4.0',private:true,type:'module',
    description:'Local shared JSON change rooms for Flagsmith humans and agents.',
    license:'MIT',engines:{node:'>=20'},
    bin:{'join-room':'rooms/agent.mjs'},
    exports:{'.':'./rooms/server.mjs','./merge':'./rooms/lib/merge.mjs'},
    scripts:{start:'node rooms/agent.mjs serve',init:'node rooms/agent.mjs init',demo:'node rooms/start-demo.mjs',rooms:'node rooms/agent.mjs serve','rooms:demo':'node rooms/start-demo.mjs',test:'node --test rooms/test/*.test.mjs'},
  };
  await fs.writeFile(path.join(staging,'package.json'),JSON.stringify(metadata,null,2)+'\n');
  const packed=spawnSync('npm',['pack','--json','--cache',path.join(tmpdir(),'join-npm-cache'),'--pack-destination',destination],{cwd:staging,encoding:'utf8'});
  if(packed.status!==0)throw Error(packed.stderr||'Package creation failed.');
  const manifest=JSON.parse(packed.stdout);
  await fs.writeFile(path.join(destination,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log(JSON.stringify({package:path.join(destination,manifest[0].filename),manifest:path.join(destination,'manifest.json'),bytes:manifest[0].size,files:manifest[0].entryCount}));
}finally{
  await fs.rm(staging,{recursive:true,force:true});
}
