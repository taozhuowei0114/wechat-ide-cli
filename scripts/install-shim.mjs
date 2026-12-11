import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_ENTRY = path.resolve(__dirname, '..', 'bin', 'wechatide.mjs');

export function installShims(targetDir = path.join(os.homedir(), '.local', 'bin')) {
  fs.mkdirSync(targetDir, { recursive: true });

  const cmdPath = path.join(targetDir, 'wechatide.cmd');
  const shPath = path.join(targetDir, 'wechatide');
  const posixEntry = CLI_ENTRY.replace(/\\/g, '/');

  const cmdContent = `@echo off\r\nnode "${CLI_ENTRY}" %*\r\n`;
  const shContent = `#!/usr/bin/env bash\nexec node "${posixEntry}" "$@"\n`;

  fs.writeFileSync(cmdPath, cmdContent, 'utf8');
  fs.writeFileSync(shPath, shContent, 'utf8');
  try {
    fs.chmodSync(shPath, 0o755);
  } catch {
    // ignore chmod error on Windows
  }

  const pathEntries = (process.env.PATH || '').split(path.delimiter).map((p) => p.toLowerCase());
  const inPath = pathEntries.includes(targetDir.toLowerCase());

  return {
    ok: true,
    action: 'install',
    cliEntry: CLI_ENTRY,
    targetDir,
    inPath,
    files: [cmdPath, shPath]
  };
}

export function uninstallShims(targetDir = path.join(os.homedir(), '.local', 'bin')) {
  const targets = [
    path.join(targetDir, 'wechatide.cmd'),
    path.join(targetDir, 'wechatide')
  ];
  const removed = [];
  for (const file of targets) {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      removed.push(file);
    }
  }
  return {
    ok: true,
    action: 'uninstall',
    targetDir,
    removed
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const isUninstall = process.argv.includes('--uninstall');
  const res = isUninstall ? uninstallShims() : installShims();
  console.log(JSON.stringify(res, null, 2));
}
