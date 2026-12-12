import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {build} from 'esbuild';
import electron from 'electron';

let root;
before(async()=>{
 root=await mkdtemp(path.join(tmpdir(),'manju-search-test-'));
 await build({entryPoints:['tests/fixtures/search-browser.ts'],outfile:path.join(root,'main.cjs'),bundle:true,platform:'node',format:'cjs',external:['electron'],logLevel:'silent'});
});
after(async()=>{if(root)await rm(root,{recursive:true,force:true})});

for(const scenario of ['pagination','502-200','502-502','403','500','200','unmatched-502','queue','close-retry']){
 test(`SearchBrowser: ${scenario}`,{timeout:20000},async()=>{
  const result=await new Promise((resolve,reject)=>{
   const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
   const child=spawn(electron,[path.join(root,'main.cjs'),scenario,path.join(root,scenario)],{windowsHide:true,env});
   let output='';
   const timer=setTimeout(()=>child.kill(),15000);
   child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>output+=data);
   child.once('error',reject);child.once('close',code=>{clearTimeout(timer);resolve({code,output})});
  });
  assert.equal(result.code,0,result.output);
 });
}
