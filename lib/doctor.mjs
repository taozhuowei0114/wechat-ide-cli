import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { locateWechatIde, readIdeVersion, CONFIG_FILE } from './locate.mjs';
import { runWechatIde } from './runner.mjs';

export function runDoctor() {
  const located = locateWechatIde();
  const localBin = path.join(os.homedir(), '.local', 'bin');
  const cmdShim = path.join(localBin, 'wechatide.cmd');
  const shShim = path.join(localBin, 'wechatide');
  const pathEntries = (process.env.PATH || '').split(path.delimiter).map((p) => p.toLowerCase());
  const localBinInPath = pathEntries.includes(localBin.toLowerCase());

  const report = {
    ok: false,
    platform: process.platform,
    nodeVersion: process.version,
    configFile: CONFIG_FILE,
    shims: {
      dir: localBin,
      inPath: localBinInPath,
      cmdExists: fs.existsSync(cmdShim),
      shExists: fs.existsSync(shShim)
    },
    ide: located
      ? {
          found: true,
          bin: located.bin,
          root: located.root,
          source: located.source,
          version: readIdeVersion(located.root)
        }
      : { found: false },
    cliCheck: { ok: false }
  };

  if (located) {
    const res = runWechatIde(located.bin, ['-h'], { capture: true, timeout: 10000 });
    report.cliCheck = {
      ok: !res.error && res.status === 0,
      exitCode: res.status,
      error: res.error ? res.error.message : (res.status === 0 ? undefined : (res.stderr || res.stdout || '').trim())
    };
    report.ok = report.cliCheck.ok;
  }

  return report;
}
