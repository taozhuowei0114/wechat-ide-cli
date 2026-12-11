import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteForCmd, applyDefaultClient } from '../lib/runner.mjs';

test('quoteForCmd leaves simple flags untouched', () => {
  assert.equal(quoteForCmd('--project'), '--project');
  assert.equal(quoteForCmd('Antigravity'), 'Antigravity');
});

test('quoteForCmd wraps paths containing spaces or special characters', () => {
  assert.equal(
    quoteForCmd('C:\\Program Files (x86)\\Tencent\\微信web开发者工具'),
    '"C:\\Program Files (x86)\\Tencent\\微信web开发者工具"'
  );
  assert.equal(quoteForCmd('a"b'), '"a""b"');
  assert.equal(quoteForCmd(''), '""');
});

test('applyDefaultClient injects -c when omitted on tool calls', () => {
  assert.deepEqual(
    applyDefaultClient(['check_wechatide_status', '--skill-version', '0.3.9'], 'Antigravity'),
    ['-c', 'Antigravity', 'check_wechatide_status', '--skill-version', '0.3.9']
  );
});

test('applyDefaultClient respects explicit -c and leaves help/auth untouched', () => {
  assert.deepEqual(
    applyDefaultClient(['-c', 'Cursor', 'check_wechatide_status'], 'Antigravity'),
    ['-c', 'Cursor', 'check_wechatide_status']
  );
  assert.deepEqual(applyDefaultClient(['--help'], 'Antigravity'), ['--help']);
  assert.deepEqual(applyDefaultClient(['-h'], 'Antigravity'), ['-h']);
  assert.deepEqual(applyDefaultClient(['auth'], 'Antigravity'), ['auth']);
  assert.deepEqual(applyDefaultClient([], 'Antigravity'), []);
});
