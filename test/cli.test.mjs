import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI = path.resolve(__dirname, '..', 'bin', 'wechatide.mjs');

test('CLI prints version with --cli-version', () => {
  const res = spawnSync(process.execPath, [CLI, '--cli-version'], { encoding: 'utf8' });
  assert.equal(res.status, 0);
  assert.match(res.stdout.trim(), /^\d+\.\d+\.\d+$/);
});

test('CLI prints wrapper help with --cli-help', () => {
  const res = spawnSync(process.execPath, [CLI, '--cli-help'], { encoding: 'utf8' });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /--cli-doctor/);
  assert.match(res.stdout, /--cli-set-client/);
});
