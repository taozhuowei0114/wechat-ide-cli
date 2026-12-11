import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {start} from '../lib/lifecycle-process.mjs';

const cli=fileURLToPath(new URL('../bin/wechatide.mjs',import.meta.url));
const win=process.platform==='win32';
const write=(p,t)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,t);};
const json=(p,obj)=>write(p,JSON.stringify(obj));
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wechat-lifecycle-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:60}));
 const root=path.join(dir,'项目 A'), vendor=path.join(dir,'fixtures');
 fs.mkdirSync(root);fs.mkdirSync(vendor);
 const journal=path.join(dir,'vendor-calls.jsonl');
 const mock=path.join(dir,'mock.cjs');
 write(mock,[
 "const fs=require('fs'),path=require('path');const a=process.argv.slice(2), arg=k=>a[a.indexOf(k)+1];",
 "fs.appendFileSync(process.env.CLI_TEST_JOURNAL,JSON.stringify(a)+'\\n');",
 "if(process.env.CLI_TEST_DENY)process.exit(9);",
 "if(a[0]==='preview')fs.writeFileSync(arg('--qr-output'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYWoAAAAASUVORK5CYII=','base64'));",
 "if(a[0]==='upload'){if(!fs.existsSync(path.join(arg('--project'),'project.config.json')))process.exit(8);if(!process.env.CLI_TEST_NO_RECEIPT)fs.writeFileSync(arg('--info-output'),JSON.stringify(process.env.CLI_TEST_ODD_RECEIPT?{unrelated:1}:{size:321}));}",
 "console.log(a[0]+(process.env.CLI_TEST_NO_MARKER?' returned':' succeeded'))"
 ].join('\n'));
 write(path.join(vendor,win?'cli.bat':'cli'),win?'@echo off\r\n"'+process.execPath+'" "'+mock+'" %*\r\nexit /b %errorlevel%\r\n':'#!/bin/sh\nexec "'+process.execPath+'" "'+mock+'" "$@"\n');
 if(!win)fs.chmodSync(path.join(vendor,'cli'),0o755);
 const env={...process.env,WECHAT_DEVTOOLS_ROOT:vendor,WECHATIDE_BIN:'',CLI_TEST_JOURNAL:journal};
 function run(cmd,args=[],extra={}){
   const r=spawnSync(process.execPath,[cli,'miniapp',cmd,'--project',root,...args],{encoding:'utf8',env:{...env,...extra},timeout:26000});
   assert.ifError(r.error);
   const reply=JSON.parse(r.stdout);assert.equal(reply.schemaVersion,1);assert.equal(reply.command,cmd);assert.equal(r.status,reply.ok?0:1);
   return reply;
 }
 const calls=()=>fs.existsSync(journal)?fs.readFileSync(journal,'utf8').trim().split('\n').map(x=>JSON.parse(x)):[];
 return {dir,root,run,calls,env};
}
function native(dir,options={}){
 const content=path.join(dir,options.miniprogramRoot||'.');
 json(path.join(dir,'project.config.json'),{appid:'wxabcdef1234567890',...options});
 if(options.compileType==='game'){json(path.join(content,'game.json'),{});write(path.join(content,'game.js'),'//game');}
 else{json(path.join(content,'app.json'),{pages:['pages/index']});write(path.join(content,'app.js'),'//app');write(path.join(content,'pages/index.js'),'//home');}
}
const rel=['--version','1.2.3','--desc','fixture release'];
test('doctor and package verification distinguish actual local evidence from runtime and handle invalid routes',t=>{
 const x=fixture(t);native(x.root,{miniprogramRoot:'src/'});
 assert.equal(x.run('doctor').data.desktopCliLocated,true);assert.equal(x.run('inspect').data.kind,'native');
 assert.equal(x.run('build').data.buildState,'native-structure-only');
 const v=x.run('verify').data;assert.equal(v.runtimeVerified,false);assert.equal(v.pageCount,1);
 assert.equal(x.run('preview',['--dry-run']).data.openRequestAccepted,false);
 assert.equal(x.run('preview').data.openRequestAccepted,true);assert.equal(x.calls()[0][0],'open');
 fs.unlinkSync(path.join(x.root,'src/pages/index.js'));assert.equal(x.run('verify').error.code,'ARTIFACT_INCOMPLETE');
 assert.equal(x.run('verify',['--confirm','anything']).error.code,'ARGUMENT_ERROR');
});
test('games are supported, fake appids, private keys/overlays, dev artifacts and outside paths cannot be released',t=>{
 const x=fixture(t);native(x.root,{compileType:'game'});
 assert.equal(x.run('verify').data.kind,'game');
 assert.equal(x.run('preview',['--artifact','..','--dry-run']).error.code,'OUTSIDE_PROJECT');
 write(path.join(x.root,'.env.local'),'unread-sensitive-fixture');assert.equal(x.run('release-plan',rel).error.code,'RELEASE_LAYOUT');fs.unlinkSync(path.join(x.root,'.env.local'));
 json(path.join(x.root,'project.private.config.json'),{});assert.equal(x.run('release-plan',rel).error.code,'PRIVATE_OVERLAY');fs.unlinkSync(path.join(x.root,'project.private.config.json'));
 native(path.join(x.root,'dist/dev/mp-weixin'));assert.equal(x.run('upload',[...rel,'--artifact','dist/dev/mp-weixin']).error.code,'DEV_ARTIFACT');
 native(x.root,{appid:'touristappid'});assert.equal(x.run('release-plan',rel).error.code,'APPID_REQUIRED');assert.deepEqual(x.calls(),[]);
});
test('device QR explicitly requests a new file, refuses overwrite, never marks physical device verified',t=>{
 const x=fixture(t);native(x.root);
 const out=path.join(x.dir,'preview.png');
 assert.equal(x.run('qr',['--out',out,'--dry-run']).data.dryRun,true);assert.equal(x.calls().length,0);
 assert.equal(x.run('qr',['--out',out]).data.deviceScanned,false);assert.equal(x.calls()[0][0],'preview');
 assert.equal(x.run('qr',['--out',out]).error.code,'QR_OUTPUT');assert.equal(x.run('qr',['--out',path.join(x.root,'bad.png')]).error.code,'QR_OUTPUT');
 assert.equal(x.calls().length,1);
});
test('release confirmation binds path, appid, version, description and file bytes; only confirmed snapshot is passed to upload',t=>{
 const x=fixture(t);native(x.root);
 const plan=x.run('release-plan',rel).data;
 assert.match(plan.planId,/^[a-f0-9]{64}$/);assert.equal(x.run('release-plan',rel).data.planId,plan.planId);
 assert.equal(x.run('upload',rel).error.code,'CONFIRMATION_REQUIRED');assert.equal(x.run('upload',[...rel,'--dry-run']).data.uploaded,false);
 assert.equal(x.run('upload',['--version','1.2.3','--desc','another','--confirm',plan.planId]).error.code,'CONFIRMATION_REQUIRED');
 write(path.join(x.root,'app.js'),'//changed');assert.equal(x.run('upload',[...rel,'--confirm',plan.planId]).error.code,'CONFIRMATION_REQUIRED');
 assert.equal(x.calls().length,0);
 const next=x.run('release-plan',rel).data;
 const sent=x.run('upload',[...rel,'--confirm',next.planId]);assert.equal(sent.data.uploaded,true);assert.equal(sent.data.published,false);
 const [args]=x.calls();const staged=args[args.indexOf('--project')+1];assert.notEqual(staged,x.root);assert.equal(fs.existsSync(staged),false);
 for(const bad of ['CLI_TEST_NO_RECEIPT','CLI_TEST_ODD_RECEIPT','CLI_TEST_NO_MARKER'])
  assert.equal(x.run('upload',[...rel,'--confirm',next.planId],{[bad]:'1'}).error.code,'UPLOAD_UNCONFIRMED');
});
test('failed opens propagate failure with no fallback QR, repeated flags and ambiguous project fail cleanly',t=>{
 const x=fixture(t);native(x.root);
 assert.equal(x.run('preview',[],{CLI_TEST_DENY:'1'}).error.code,'OPEN_FAILED');
 assert.deepEqual(x.calls().map(a=>a[0]),['open']);
 assert.equal(x.run('preview',[],{CLI_TEST_NO_MARKER:'1'}).error.code,'OPEN_UNCONFIRMED');
 assert.equal(x.run('preview',['--project',x.root]).error.code,'ARGUMENT_ERROR');
 json(path.join(x.root,'package.json'),{scripts:{'build:mp-weixin':'node release.cjs'}});
 assert.equal(x.run('inspect').data.kind,'mixed');assert.equal(x.run('verify').error.code,'AMBIGUOUS_PROJECT');
 assert.equal(x.run('verify',['--artifact','.']).data.structureVerified,true);
 fs.unlinkSync(path.join(x.root,'project.config.json'));
 assert.equal(x.run('build',['--dry-run']).error.code,'PACKAGE_MANAGER_AMBIGUOUS');
 json(path.join(x.root,'package-lock.json'),{});write(path.join(x.root,'pnpm-lock.yaml'),'lockfileVersion: 9.0');
 assert.equal(x.run('build',['--dry-run']).error.code,'PACKAGE_MANAGER_AMBIGUOUS');
});
test('real declared npm script and foreground watcher write fresh UniApp output; no nested IDE operations on inspect/build',t=>{
 const x=fixture(t);
 const script=[
 "const fs=require('fs'),path=require('path'),watch=process.argv.includes('watch');",
 "const d=path.join('dist',watch?'dev':'build','mp-weixin');fs.mkdirSync(d,{recursive:true});",
 "for(const [name,contents] of Object.entries({'project.config.json':JSON.stringify({appid:'wxabcdef1234567890'}),'app.json':JSON.stringify({pages:['home']}),'app.js':'//app','home.js':'//home'}))fs.writeFileSync(path.join(d,name),contents);",
 "if(watch){console.log('DONE Build complete');setTimeout(()=>{},2200);}"
 ].join('\n');
 write(path.join(x.root,'builder.cjs'),script);
 json(path.join(x.root,'package.json'),{name:'lifecycle-test',version:'0.0.0',scripts:{'build:mp-weixin':'node builder.cjs','dev:mp-weixin':'node builder.cjs watch',noop:'node -e "process.exit(0)"'}});
 json(path.join(x.root,'package-lock.json'),{lockfileVersion:3});
 assert.equal(x.run('inspect').data.manager,'npm');assert.equal(x.run('build',['--dry-run']).data.script,'build:mp-weixin');
 assert.equal(x.run('build').data.buildState,'script-succeeded-output-refreshed');assert.equal(x.calls().length,0);
 assert.equal(x.run('build',['--script','noop']).error.code,'OUTPUT_NOT_REFRESHED');
 assert.equal(x.run('dev',['--watch']).data.firstBuildVerified,true);
 assert.equal(x.calls().length,1);assert.match(x.calls()[0][2],/dist[\\/]dev[\\/]mp-weixin$/);
 assert.equal(x.run('verify').error.code,'AMBIGUOUS_ARTIFACT');
 assert.equal(x.run('verify',['--artifact','dist/build/mp-weixin']).data.structureVerified,true);
});
test('supervisor cancellation terminates the owned child tree without name-based termination',async t=>{
 const x=fixture(t), marker=path.join(x.dir,'pid.txt'), f=path.join(x.dir,'worker.cjs');
 write(f,"const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},2000)']);require('fs').writeFileSync(process.argv[2],String(c.pid));setInterval(()=>{},2000);");
 const owned=start(process.execPath,[f,marker],{tree:true,timeout:8000});
 try{
  for(let i=0;i<50 && !fs.existsSync(marker);i++) await new Promise(r=>setTimeout(r,40));
  const pid=Number(fs.readFileSync(marker,'utf8'));owned.stop();const result=await owned.wait;assert.equal(result.reason,'CANCELLED');
  if(win) assert.throws(()=>process.kill(pid,0));
 } finally{owned.stop();await owned.wait;}
});
