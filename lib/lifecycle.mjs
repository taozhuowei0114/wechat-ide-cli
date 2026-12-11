import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {projectInfo,buildPlan,selectArtifact,verifyArtifact,fail,reviewRelease} from './lifecycle-project.mjs';
import {desktopBin,managerExe,checked,openLocal,watchBuild,proofStamp,acknowledged} from './lifecycle-process.mjs';

const flags={doctor:[],inspect:[],build:['script','artifact','dry-run'],dev:['script','artifact','dry-run','watch'],preview:['artifact','dry-run'],verify:['artifact'],qr:['artifact','dry-run','out'],'release-plan':['artifact','version','desc'],upload:['artifact','version','desc','confirm','dry-run']};
const capabilities={open:'supported',runtime:'not-automatically-verified',device:'requires-device-scan',reviewAndPublish:'manual-only'};
function options(action,args){
  if(!Object.hasOwn(flags,action))fail('UNKNOWN_COMMAND','Run wechatide miniapp help.');
  const o={},allowed=new Set([...flags[action],'project','json']);
  for(let i=0;i<args.length;i++){
    const k=args[i].startsWith('--')?args[i].slice(2):'';
    if(!allowed.has(k)||Object.hasOwn(o,k))fail('ARGUMENT_ERROR','Unknown or duplicate option: '+args[i]);
    if(['dry-run','watch','json'].includes(k))o[k]=true;
    else if(i+1<args.length&&args[i+1]&&!args[i+1].startsWith('--'))o[k]=args[++i];
    else fail('ARGUMENT_ERROR','Missing value for --'+k);
  }
  return o;
}
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'wechatide-lifecycle-'));
const removeTemp=d=>fs.rmSync(d,{recursive:true,force:true,maxRetries:3,retryDelay:80});
const inside=(p,f)=>{const r=path.relative(p,f);return r===''||(!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r));};
async function build(p,o,dev){
  const watch=!!o.watch,plan=buildPlan(p,o,watch);
  if(o['dry-run'])return {...plan,dryRun:true,watch,openAfterBuild:dev,willInstall:false};
  if(watch)return watchBuild(plan);
  if(plan.manager){
    const before=proofStamp(plan.artifact);
    await checked(managerExe(plan.manager),['run',plan.script],{cwd:plan.project,tree:true},'BUILD_FAILED');
    if(before===proofStamp(plan.artifact))fail('OUTPUT_NOT_REFRESHED','Build script exited zero but no recognizable output marker changed. Check --artifact; refusing to use stale output.');
  }
  const verified=verifyArtifact(plan.artifact);
  return {...plan,...verified,buildState:plan.manager?'script-succeeded-output-refreshed':'native-structure-only',...(dev?await openLocal(verified.artifact):{})};
}
async function qr(p,o){
  const v=verifyArtifact(selectArtifact(p,o));
  if(!o.out||path.extname(o.out).toLowerCase()!=='.png')fail('QR_OUTPUT','Specify --out <new.png>.');
  const out=path.resolve(o.out),parent=path.dirname(out);
  if(!fs.existsSync(parent)||inside(v.artifact,path.join(fs.realpathSync(parent),path.basename(out)))||fs.existsSync(out))fail('QR_OUTPUT','Choose a new PNG outside the artifact in an existing directory.');
  if(o['dry-run'])return {artifact:v.artifact,output:out,dryRun:true,operation:'device-preview-qr',deviceScanned:false};
  const dir=temp();
  try{
    const file=path.join(dir,'preview.png'),r=await checked(desktopBin(),['preview','--project',v.artifact,'--qr-format','image','--qr-output',file],{tree:false,timeout:120000},'QR_FAILED');
    if(/"ok"\s*:\s*false/.test(r.tail)||!fs.existsSync(file))fail('QR_UNCONFIRMED','No confirmed PNG output from vendor.');
    const png=fs.readFileSync(file);
    if(png.length<33||!png.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||png.toString('ascii',12,16)!=='IHDR')fail('QR_UNCONFIRMED','The vendor output is not a PNG.');
    fs.copyFileSync(file,out,fs.constants.COPYFILE_EXCL);
    return {artifact:v.artifact,output:out,qrImageCreated:true,deviceScanned:false,runtimeVerified:false};
  }finally{removeTemp(dir);}
}
// --info-output is documented as package-size information, not proof of review or public release.
function packageStats(o){
  const size=n=>Number.isSafeInteger(n)&&n>0;
  return o&&typeof o==='object'&&!Array.isArray(o)&&(
    [o.size,o.totalSize,o.packageSize,o.mainPackageSize].some(size)||
    [o.subPackageInfo,o.subPackages,o.packages].some(arr=>Array.isArray(arr)&&arr.length>0&&arr.every(i=>i&&typeof i.name==='string'&&size(i.size))));
}
function validReceipt(o){
  return o&&typeof o==='object'&&!Array.isArray(o)&&o.ok!==false&&o.success!==false&&!o.error&&
    !['errorCode','errCode','errcode','errno'].some(k=>o[k]!=null&&Number(o[k])!==0)&&(packageStats(o)||packageStats(o.data));
}
async function release(p,o,upload){
  const input=selectArtifact(p,o,{release:true});
  if(p.kind==='uniapp'&&input!==path.join(p.root,'dist','build','mp-weixin'))fail('RELEASE_LAYOUT','Use the UniApp release build; a custom output requires manual review.');
  const {plan,rels}=reviewRelease(input,o.version,o.desc);
  if(!upload||o['dry-run'])return {...plan,dryRun:!!o['dry-run'],uploaded:false,published:false};
  if(o.confirm!==plan.planId)fail('CONFIRMATION_REQUIRED','Review release-plan with the same settings first, then --confirm <current planId>. No upload performed.');
  const dir=temp();
  try{
    const stage=path.join(dir,'artifact');fs.mkdirSync(stage);
    for(const rel of rels){
      const src=path.join(input,rel),dst=path.join(stage,rel);
      if(!fs.lstatSync(src).isFile()||!inside(input,fs.realpathSync(src)))fail('ARTIFACT_CHANGED','Release input changed after review.');
      fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);
    }
    if(reviewRelease(stage,o.version,o.desc).plan.artifactSha256!==plan.artifactSha256)fail('ARTIFACT_CHANGED','Snapshot no longer matches approved release; create a new plan.');
    const file=path.join(dir,'receipt.json');
    const r=await checked(desktopBin(),['upload','--project',stage,'--version',o.version,'--desc',o.desc,'--info-output',file],{tree:false,timeout:180000},'UPLOAD_UNCONFIRMED');
    let receipt;try{if(fs.statSync(file).size<=1024*1024)receipt=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}catch{}
    if(!acknowledged(r.tail,'upload')||!validReceipt(receipt))fail('UPLOAD_UNCONFIRMED','No positive DevTools acknowledgement and package-size receipt. Check the development-version list before retrying.');
    return {...plan,uploaded:true,vendorReceiptReceived:true,verifiedInConsole:false,published:false,next:'Confirm the development version in WeChat. Review and publish are separate manual decisions.'};
  }finally{removeTemp(dir);}
}
export async function lifecycle(argv){
  const [action='help',...args]=argv;
  try{
    let data;
    if(['help','-h','--help'].includes(action))data={entry:'wechatide miniapp <command>',commands:Object.keys(flags),flags,commonFlags:['project','json'],defaultProject:'current working directory',schemaVersion:1};
    else {
      const o=options(action,args);
      if(action==='doctor'){
        let cli=null;try{cli=desktopBin();}catch{}
        data={platform:process.platform,node:process.version,desktopCli:cli,desktopCliLocated:!!cli,capabilities,authenticationChecked:false};
        if(o.project)data.project=projectInfo(o.project);
      }else{
        const p=projectInfo(o.project||process.cwd());
        if(action==='inspect')data=p;
        if(action==='build'||action==='dev')data=await build(p,o,action==='dev');
        if(action==='verify')data=verifyArtifact(selectArtifact(p,o));
        if(action==='preview'){
          const v=verifyArtifact(selectArtifact(p,o));
          data=o['dry-run']?{...v,dryRun:true,operation:'local-open',openRequestAccepted:false}:{...v,...await openLocal(v.artifact)};
        }
        if(action==='qr')data=await qr(p,o);
        if(action==='release-plan'||action==='upload')data=await release(p,o,action==='upload');
      }
    }
    return {schemaVersion:1,ok:true,command:action,data};
  }catch(e){
    const known=typeof e?.code==='string'&&/^[A-Z_]+$/.test(e.code);
    return {schemaVersion:1,ok:false,command:action,error:{code:known?e.code:'ACTION_FAILED',message:known?e.message:'Operation failed; verify the project path and permissions.'}};
  }
}
