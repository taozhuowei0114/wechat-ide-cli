import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export function fail(code, message) { throw Object.assign(new Error(message),{code}); }
const regular = p => {try{return fs.lstatSync(p).isFile();}catch{return false;}};
const folder = p => {try{return fs.statSync(p).isDirectory();}catch{return false;}};
const hash = () => createHash('sha256');
export function jsonFile(file) {
  try {
    if(!regular(file) || fs.statSync(file).size > 12*1024*1024) throw Error();
    const v=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    if(!v || typeof v !== 'object' || Array.isArray(v)) throw Error();
    return v;
  } catch { fail('INVALID_CONFIG','Missing or invalid JSON file: '+file); }
}
function inside(root,target) {
  const rel=path.relative(root,target);
  return rel!=='..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel);
}
export function scoped(root, value) {
  const target=path.resolve(root,value);
  if(!inside(root,target)) fail('OUTSIDE_PROJECT','Artifact must be inside the designated project.');
  let cursor=target;
  while(!fs.existsSync(cursor) && cursor!==path.dirname(cursor)) cursor=path.dirname(cursor);
  if(!inside(fs.realpathSync(root),fs.realpathSync(cursor))) fail('OUTSIDE_PROJECT','Refusing an artifact that resolves outside the project.');
  return target;
}
function dir(root) {
  const absolute=path.resolve(root);
  if(!folder(absolute)) fail('NO_PROJECT','Project directory not found: '+absolute);
  return fs.realpathSync(absolute);
}
export function artifactInfo(input) {
  const root=dir(input), file=path.join(root,'project.config.json');
  const cfg=jsonFile(file);
  if(cfg.compileType && !['miniprogram','game'].includes(cfg.compileType))
    fail('UNSUPPORTED_PROJECT','Only native mini programs and games are supported.');
  if(cfg.miniprogramRoot!==undefined && typeof cfg.miniprogramRoot!=='string') fail('INVALID_CONFIG','miniprogramRoot must be a directory path.');
  const content=scoped(root,cfg.miniprogramRoot || '.'), game=cfg.compileType==='game';
  const manifest=path.join(content,game?'game.json':'app.json');
  const app=jsonFile(manifest);
  return {root,content,config:file,manifest,app,game,appId:/^wx[0-9a-f]{16}$/i.test(cfg.appid || '') ? cfg.appid : null};
}
const buildPath='dist/build/mp-weixin', devPath='dist/dev/mp-weixin';
const managers={npm:['package-lock.json','npm-shrinkwrap.json'],pnpm:['pnpm-lock.yaml'],yarn:['yarn.lock']};
export function projectInfo(input) {
  const root=dir(input), pkgFile=path.join(root,'package.json');
  const pkg=regular(pkgFile)?jsonFile(pkgFile):{};
  const scripts=Object.keys(pkg.scripts || {}).filter(k=>typeof pkg.scripts[k]==='string');
  const uni=['@dcloudio/uni-app','@dcloudio/vite-plugin-uni','@dcloudio/uni-mp-weixin'].some(k=>pkg.dependencies?.[k] || pkg.devDependencies?.[k])
    || scripts.some(k=>['build:mp-weixin','dev:mp-weixin'].includes(k));
  const nativeConfig=regular(path.join(root,'project.config.json'));
  let mixed=false;
  if(uni && nativeConfig) {
    const config=jsonFile(path.join(root,'project.config.json'));
    const configured=typeof config.miniprogramRoot==='string'?config.miniprogramRoot:'.';
    const appRoot=scoped(root,configured);
    // A project config referring into UniApp's compiled output is not a separate native source.
    mixed=![buildPath,devPath].some(f=>path.join(root,f)===appRoot) &&
      regular(path.join(appRoot,config.compileType==='game'?'game.json':'app.json'));
  }
  const mode=mixed?'mixed':uni?'uniapp':nativeConfig?'native':'unsupported';
  const locks=Object.entries(managers).filter(([,files])=>files.some(f=>regular(path.join(root,f)))).map(([m])=>m);
  const declared=typeof pkg.packageManager==='string' ? pkg.packageManager.split('@')[0] : null;
  const manager=locks.length===1 && (!declared || declared===locks[0])?locks[0]:null;
  const outputs=[buildPath,devPath].filter(f=>regular(path.join(root,f,'project.config.json'))).map(f=>path.join(root,f));
  return {root,kind:mode,scripts,manager,managerDeclaration:declared,managerLocks:locks,outputs};
}
export function selectArtifact(p,opt,{build=false,watch=false,release=false}={}) {
  const named=opt.artifact ? scoped(p.root,opt.artifact) : null;
  const norm=v=>v.replaceAll('\\','/');
  if(release && /(?:^|\/)dist\/dev\/mp-weixin(?:\/|$)/i.test(norm(named || p.root))) fail('DEV_ARTIFACT','Cannot upload a known development output.');
  if(p.kind==='mixed' && !named) fail('AMBIGUOUS_PROJECT','Both native and UniApp sources are present. Specify the intended --artifact; for an independent native project use its directory as --project.');
  if(named) return named;
  if(p.kind==='native') return p.root;
  if(p.kind!=='uniapp') fail('UNSUPPORTED_PROJECT','Supply a native project or a UniApp project with known build configuration.');
  if(build || release) return scoped(p.root,watch?devPath:buildPath);
  if(p.outputs.length!==1) fail(p.outputs.length?'AMBIGUOUS_ARTIFACT':'NO_ARTIFACT',p.outputs.length?'Both dev and release candidates exist; select --artifact.':'No compiled output. Run miniapp build first.');
  return scoped(p.root,p.outputs[0]);
}
export function buildPlan(p,opt,watch=false) {
  const artifact=selectArtifact(p,opt,{build:true,watch});
  if(p.kind==='native' && !opt.script) {
    if(watch) fail('NO_WATCH_SCRIPT','Native project uses the IDE compiler; an external watch command was not started.');
    return {project:p.root,artifact,kind:'native',manager:null,script:null};
  }
  if(p.kind==='unsupported') fail('UNSUPPORTED_PROJECT','Supported: native WeChat project/game or UniApp.');
  if(!p.manager) fail('PACKAGE_MANAGER_AMBIGUOUS','Supply exactly one matching npm/pnpm/yarn lockfile and align packageManager. Dependencies are not installed automatically.');
  const script=opt.script || (watch?'dev:mp-weixin':'build:mp-weixin');
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(script) || !p.scripts.includes(script)) fail('SCRIPT_NOT_DECLARED','No matching declared project script: '+script);
  if(!watch && /^(dev|watch|serve|start)(?:$|[:.-])/.test(script)) fail('WATCH_IN_BUILD','Use dev --watch for a persistent development script, not a one-shot build.');
  return {project:p.root,artifact,kind:p.kind,manager:p.manager,script};
}
export function verifyArtifact(location) {
  const a=artifactInfo(location);
  const entry=[a.game?'game.js':'app.js',a.game?'game.ts':'app.ts'].find(f=>regular(path.join(a.content,f)));
  if(!entry) fail('ARTIFACT_INCOMPLETE','Missing app/game entry JS or TypeScript: '+a.content);
  const pages=a.game?[]:a.app.pages;
  if(!Array.isArray(pages) || (!a.game && !pages.length)) fail('ARTIFACT_INCOMPLETE','Expected at least one main package page in app.json.');
  const subs=a.game?[]:(a.app.subPackages ?? a.app.subpackages ?? []);
  if(!Array.isArray(subs)) fail('INVALID_CONFIG','Invalid subPackages.');
  const all=[...pages];
  for(const sub of subs) {
    if(typeof sub?.root!=='string'||!Array.isArray(sub.pages)||sub.pages.some(f=>typeof f!=='string')) fail('INVALID_CONFIG','Invalid subpackage.');
    all.push(...sub.pages.map(f=>path.join(sub.root,f)));
  }
  for(const f of all) {
    if(typeof f!=='string'||!f || path.isAbsolute(f)||f.split(/[\\/]/).includes('..')) fail('INVALID_CONFIG','Invalid project page path.');
    const stem=scoped(a.content,f);
    if(!['.js','.ts'].some(ext=>regular(stem+ext))) fail('ARTIFACT_INCOMPLETE','Missing declared page JS/TS: '+f);
  }
  return {artifact:a.root,packageRoot:a.content,kind:a.game?'game':'miniprogram',appId:a.appId,pageCount:all.length,entry,structureVerified:true,runtimeVerified:false};
}

const privateName=n=>/^(?:\.env(?:\..*)?|\.envrc|(?:credentials?|secrets?|tokens?|service[-_]?account(?:[-_]?key)?)(?:[.\-_].*)?\.(?:json|ya?ml|toml|ini|txt)|(?:credentials?|secrets?|tokens?)\.json|\.npmrc|\.pypirc|\.git-credentials|\.netrc|\.ssh|project\.private\.config\.json|id_(?:rsa|ed25519).*|(?:private|upload|secret)[_-]?key.*|.*\.(?:pem|p12|pfx|key|cer))$/i.test(n);
export function reviewRelease(artifact,version,desc) {
  if(!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version||'') || typeof desc!=='string' || !desc.trim() || desc.length>200 || /[\r\n\x00]/.test(desc)) fail('RELEASE_METADATA','Supply --version x.y.z and a nonempty single-line --desc (max 200 chars).');
  const a=artifactInfo(artifact), verified=verifyArtifact(artifact);
  if(!a.appId) fail('APPID_REQUIRED','A real project.config.json appid is required for a release plan. Do not use a tourist/test placeholder.');
  const c=jsonFile(a.config);
  if(fs.existsSync(path.join(a.root,'project.private.config.json'))) fail('PRIVATE_OVERLAY','Use a clean release artifact without project.private.config.json.');
  if((c.packOptions?.include || []).length) fail('CUSTOM_PACK_LIST','Custom pack include requires manual package review; no automatic upload.');
  const files=[];
  function walk(parent){
    for(const item of fs.readdirSync(parent,{withFileTypes:true})){
      const f=path.join(parent,item.name);
      if(item.name==='.git') continue;
      if(privateName(item.name)||item.name==='node_modules'||item.isSymbolicLink()) fail('RELEASE_LAYOUT','Unsafe or ambiguous release input: '+path.relative(a.root,f)+'. Use a clean publish directory.');
      if(item.isDirectory()) walk(f);
      else if(item.isFile()) files.push(f); else fail('RELEASE_LAYOUT','Only regular files allowed.');
    }
  }
  walk(a.content);
  if(!files.includes(a.config)) files.push(a.config);
  const rels=files.map(f=>path.relative(a.root,f).split(path.sep).join('/')).sort();
  const hashes=[];let bytes=0;
  for(const rel of rels){
    const f=path.join(a.root,rel);
    bytes+=fs.statSync(f).size;
    if(rels.length>20000 || bytes>256*1024*1024) fail('ARTIFACT_LIMIT','Package exceeds safe local release review limit.');
    hashes.push([rel,hash().update(fs.readFileSync(f)).digest('hex')]);
  }
  const artifactSha256=hash().update(JSON.stringify(hashes)).digest('hex');
  const manifest={artifact:a.root,appId:a.appId,version,description:desc,artifactSha256};
  return {plan:{...manifest,planId:hash().update(JSON.stringify(manifest)).digest('hex'),fileCount:rels.length,bytes,pageCount:verified.pageCount,scope:'development-version-upload-only'},rels};
}
