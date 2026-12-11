import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { locateWechatIde, readIdeVersion } from '../lib/locate.mjs';

test('locateWechatIde prefers WECHATIDE_BIN when pointing to a valid binary', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-ide-cli-test-'));
  const binName = process.platform === 'win32' ? 'wechatide.cmd' : 'wechatide';
  const fakeBin = path.join(tmpDir, binName);
  fs.writeFileSync(fakeBin, '@echo off\r\n', 'utf8');

  const prevBin = process.env.WECHATIDE_BIN;
  process.env.WECHATIDE_BIN = fakeBin;
  try {
    const res = locateWechatIde(process.platform);
    assert.ok(res);
    assert.equal(res.bin, fakeBin);
    assert.equal(res.source, 'env:WECHATIDE_BIN');
  } finally {
    if (prevBin === undefined) delete process.env.WECHATIDE_BIN;
    else process.env.WECHATIDE_BIN = prevBin;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('readIdeVersion parses package.json version from app.asar.unpacked', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-ide-ver-test-'));
  const unpacked = path.join(tmpDir, 'resources', 'app.asar.unpacked');
  fs.mkdirSync(unpacked, { recursive: true });
  fs.writeFileSync(path.join(unpacked, 'package.json'), JSON.stringify({ version: '2.02.2608060' }), 'utf8');

  try {
    assert.equal(readIdeVersion(tmpDir), '2.02.2608060');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
