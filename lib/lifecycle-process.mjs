import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {fail,verifyArtifact} from './lifecycle-project.mjs';
import {quoteForCmd} from './runner.mjs';
import {locateWechatIde} from './locate.mjs';
const win=process.platform==='win32';
export function desktopBin(){
  const cli=locateWechatIde(process.platform,'desktop');
  if(!cli)fail('IDE_NOT_FOUND','Official desktop CLI not found. Set WECHAT_DEVTOOLS_ROOT.');
  return cli.bin;
}
export function managerExe(name){
  for(const dir of (process.env.PATH||'').split(path.delimiter).filter(path.isAbsolute)){
    for(const base of win?[name+'.cmd',name+'.exe']:[name]){
      const f=path.join(dir,base);try{if(fs.statSync(f).isFile()){fs.accessSync(f,win?fs.constants.F_OK:fs.constants.X_OK);return f;}}catch{}
    }
  }
  fail('MANAGER_NOT_FOUND','Install the declared package manager: '+name);
}
function invocation(bin,args){
  if(win && /\.(cmd|bat)$/i.test(bin)){
    if([bin,...args].some(a=>/[%"\r\n\x00]/.test(a))) fail('UNSAFE_BATCH_ARGUMENT','Windows batch arguments cannot contain %, a quote, or a line break.');
    return {bin:path.join(process.env.SystemRoot||'C:\\Windows','System32','cmd.exe'),args:['/d','/v:off','/s','/c','""'+bin+'" '+args.map(quoteForCmd).join(' ')+'"'],verbatim:true};
  }
  return {bin,args,verbatim:false};
}
export function start(bin,args,{cwd,timeout=600000,tree=true,onOutput}={}){
  const spec=invocation(bin,args);
  const child=spawn(spec.bin,spec.args,{cwd,stdio:['ignore','pipe','pipe'],shell:false,windowsHide:true,windowsVerbatimArguments:spec.verbatim,detached:!win&&tree});
  let done=false,why=null,tail='',timer,killTimer;
  const collect=s=>{tail=(tail+s).replace(/\x1b\[[0-9;]*[A-Za-z]/g,'').slice(-16000);onOutput?.(tail);};
  child.stdout.setEncoding('utf8').on('data',collect);child.stderr.setEncoding('utf8').on('data',collect);
  function stop(reason='CANCELLED'){
    if(done||why)return;why=reason;if(!child.pid)return;
    if(win&&tree){
      const r=spawnSync(path.join(process.env.SystemRoot||'C:\\Windows','System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore',timeout:5000});
      if(r.status!==0&&child.exitCode===null)child.kill();
    }else if(tree){
      try{process.kill(-child.pid,'SIGTERM');}catch{}
      killTimer=setTimeout(()=>{try{process.kill(-child.pid,'SIGKILL');}catch{}},1200);killTimer.unref();
    }else{try{child.kill();}catch{}} // Do not kill the GUI or other IDE users.
  }
  const signal=()=>stop();
  process.once('SIGINT',signal);process.once('SIGTERM',signal);
  if(timeout){timer=setTimeout(()=>stop('TIMEOUT'),timeout);timer.unref();}
  function finish(){done=true;clearTimeout(timer);clearTimeout(killTimer);process.off('SIGINT',signal);process.off('SIGTERM',signal);}
  const wait=new Promise(resolve=>{
    child.once('error',()=>{finish();resolve({status:null,reason:why||'EXEC_FAILED',tail:''});});
    child.once('close',status=>{finish();resolve({status,reason:why,tail});});
  });
  return {wait,stop,get done(){return done;}};
}
export async function checked(bin,args,opts={},code='COMMAND_FAILED'){
  const r=await start(bin,args,opts).wait;
  if(r.reason||r.status!==0)fail(r.reason||code,'Command unsuccessful (exit '+String(r.status)+'). No automatic retry.');
  return r;
}
export function acknowledged(text,verb){
  const normalized=text.replace(/\x1b\[[0-9;]*[A-Za-z]/g,'');
  return !/"(?:ok|success)"\s*:\s*false/.test(normalized) && new RegExp('(?:^|[\\r\\n])\\s*(?:[√✓✔]\\s*'+verb+'\\b|'+verb+'\\s+(?:success(?:ful(?:ly)?)?|succeeded)\\b|'+(verb==='open'?'打开成功':'上传成功')+')','i').test(normalized);
}
export async function openLocal(artifact){
  const r=await checked(desktopBin(),['open','--project',artifact],{tree:false,timeout:85000},'OPEN_FAILED');
  if(!acknowledged(r.tail,'open'))fail('OPEN_UNCONFIRMED','DevTools did not explicitly acknowledge the open request. Check the project window before retrying.');
  return {artifact,openRequestAccepted:true,runtimeVerified:false};
}
export function proofStamp(artifact){
  return ['project.config.json','app.json','app.js','game.json','game.js'].map(f=>{
    try{const s=fs.statSync(path.join(artifact,f));return [s.size,s.mtimeMs,s.ctimeMs].join('/');}catch{return '-';}
  }).join('|');
}
export async function watchBuild(plan){
  const initial=proofStamp(plan.artifact);let compiled=false,ready=false;
  const task=start(managerExe(plan.manager),['run',plan.script],{cwd:plan.project,timeout:0,tree:true,onOutput:s=>{
    if(/(?:\bDONE\b[^\n]{0,48}(?:Build complete|Compiled successfully)|编译完成|Compiled successfully)/i.test(s))compiled=true;
  }});
  try{
    const deadline=Date.now()+120000;
    while(!task.done && Date.now()<deadline){
      if(compiled&&proofStamp(plan.artifact)!==initial){
        try{verifyArtifact(plan.artifact);ready=true;break;}catch{}
      }
      await Promise.race([sleep(240),task.wait]);
    }
    if(!ready)fail((task.done?(await task.wait).reason:null)||(task.done?'WATCH_EXITED':'WATCH_NOT_READY'),'No fresh, complete first compilation confirmed. Check the declared dev script and artifact path.');
    await openLocal(plan.artifact);
    process.stderr.write('[wechatide] First compile complete, simulator open acknowledged. Ctrl+C stops this watcher.\n');
    const r=await task.wait;
    if(r.reason && r.reason!=='CANCELLED'||!r.reason&&r.status!==0)fail(r.reason||'WATCH_EXITED','Watcher ended unexpectedly.');
    return {artifact:plan.artifact,stopped:true,firstBuildVerified:true,openRequestAccepted:true,runtimeVerified:false};
  }finally{if(!task.done){task.stop();await task.wait;}}
}
