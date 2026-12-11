import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveSimulatorProject, localOpenArgs, parseOpenArgs } from '../lib/simulator.mjs';

const wrapper = fileURLToPath(new URL('../bin/wechatide.mjs', import.meta.url));
const windows = process.platform === 'win32';
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-open-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function project(dir, config = {}, manifest = 'app.json') {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.config.json'), '\uFEFF' + JSON.stringify(config));
  const app = path.join(dir, config.miniprogramRoot || '.');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, manifest), '{}');
  return dir;
}
function invoke(root, args) {
  return spawnSync(process.execPath, [wrapper, ...args], { encoding: 'utf8',
    env: { ...process.env, WECHATIDE_BIN: '', WECHAT_DEVTOOLS_ROOT: root, WECHATIDE_CLIENT: 'Antigravity' } });
}
test('native app, nested miniprogramRoot and game roots', t => {
  const tmp = fixture(t);
  for (const p of [project(path.join(tmp, 'native')),
    project(path.join(tmp, 'nested'), { miniprogramRoot: './wxapp/' }),
    project(path.join(tmp, 'game'), { compileType: 'game' }, 'game.json')]) {
    assert.equal(resolveSimulatorProject(p), p);
  }
});
test('UniApp output preflight never opens source or chooses silently between dev and build', t => {
  const dir = fixture(t);
  assert.throws(() => resolveSimulatorProject(dir), /No importable/);
  const release = project(path.join(dir, 'dist', 'build', 'mp-weixin'));
  assert.equal(resolveSimulatorProject(dir), release);
  const dev = project(path.join(dir, 'dist', 'dev', 'mp-weixin'));
  assert.throws(() => resolveSimulatorProject(dir), /Both build and dev/);
  assert.deepEqual(parseOpenArgs([dev,'--dry-run']), { project: dev, dryRun: true });
  assert.throws(() => parseOpenArgs([dev,'--port','9000']), /Usage/);
});
test('invalid/missing manifest and unsafe Windows batch path are detected before launch', t => {
  const dir = fixture(t);
  fs.writeFileSync(path.join(dir,'project.config.json'),'{}');
  assert.throws(() => resolveSimulatorProject(dir), /No importable/);
  fs.writeFileSync(path.join(dir,'project.config.json'),'{');
  assert.throws(() => resolveSimulatorProject(dir), /Invalid JSON/);
  assert.throws(() => localOpenArgs('cli.bat','dir%name%','win32'), /cannot be passed literally/);
});
test('actual wrapper dispatch preserves path, runs desktop open with no client and returns vendor status; dry run starts nothing', t => {
  const tmp = fixture(t), root = path.join(tmp,'Vendor (local) 中文');
  const inputs = project(path.join(tmp, '案例 A & B!(2)'));
  fs.mkdirSync(root);
  const exe = path.join(root, windows ? 'cli.bat' : 'cli');
  const marker = path.join(root, 'called');
  fs.writeFileSync(exe, windows
    ? '@echo off\r\nchcp 65001 >nul\r\nsetlocal DisableDelayedExpansion\r\n> "%~dp0called" echo ran\r\necho [%~1][%~2]["%~3"][%~4]\r\nexit /b 17\r\n'
    : '#!/bin/sh\ntouch "$(dirname "$0")/called"\nprintf \'[%s][%s]["%s"][%s]\\n\' "$1" "$2" "$3" "$4"\nexit 17\n', { mode: 0o755 });
  const dry = invoke(root, ['--cli-open-simulator',inputs,'--dry-run']);
  assert.equal(dry.status,0,dry.stderr);
  assert.deepEqual(JSON.parse(dry.stdout),{ dryRun:true, bin:exe, project:inputs, argv:['open','--project',inputs] });
  assert.equal(fs.existsSync(marker),false);
  const live = invoke(root, ['--cli-open-simulator', inputs]);
  assert.equal(live.status,17,live.stderr);
  assert.equal(fs.existsSync(marker),true);
  assert.ok(live.stdout.includes('[open][--project]["'+inputs+'"][]'),live.stdout);
});
test('generic Agent proxy preserves JSON ok:false even when upstream exits zero; clients must inspect payload', t => {
  const root = fixture(t), exe = path.join(root, windows ? 'wechatide.cmd' : 'wechatide');
  const msg = JSON.stringify({ ok:false, code:'PROJECT_CONFIG_JSON_ERROR' });
  fs.writeFileSync(exe, windows ? '@echo off\r\necho '+msg+'\r\nexit /b 0\r\n' : "#!/bin/sh\nprintf '%s\\n' '"+msg+"'\n", { mode: 0o755 });
  const res = invoke(root,['-c','Antigravity','open_project_window','--project',root]);
  assert.equal(res.status,0);assert.deepEqual(JSON.parse(res.stdout), {ok:false,code:'PROJECT_CONFIG_JSON_ERROR'});
});
