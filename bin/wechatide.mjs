#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { locateWechatIde, readUserConfig, writeUserConfig, CONFIG_FILE } from '../lib/locate.mjs';
import { applyDefaultClient, runWechatIde } from '../lib/runner.mjs';
import { parseOpenArgs, localOpenArgs } from '../lib/simulator.mjs';
import { runDoctor } from '../lib/doctor.mjs';
import { installShims, uninstallShims } from '../scripts/install-shim.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8'));

const args = process.argv.slice(2);
const first = args[0];

if (first === 'miniapp' || !args.length) {
  const { lifecycle } = await import('../lib/lifecycle.mjs');
  const result = await lifecycle(first ? args.slice(1) : ['help']);
  // Flush large structured results even when stdout is a pipe.
  await new Promise(resolve => process.stdout.write(JSON.stringify(result) + '\n', resolve));
  process.exit(result.ok ? 0 : 1);
}

function printHelp() {
  console.log(`wechat-ide-cli v${pkg.version} - Zero-dependency CLI wrapper for WeChat DevTools (wechatide)

Lifecycle commands:
  wechatide miniapp help                 One public entry point, JSON contracts and supported actions

Wrapper Commands (namespaced with --cli-* to never collide with official commands):
  wechatide --cli-open-simulator <dir> [--dry-run] Open the local simulator via the official desktop CLI (no QR)
  wechatide --cli-where [--json]        Print resolved WeChat DevTools binary path
  wechatide --cli-doctor                Run environment, shim, and IDE diagnostics
  wechatide --cli-set-root <dir>        Save custom WeChat DevTools install directory
  wechatide --cli-set-client <name>     Set default -c <clientName> (pass --clear to unset)
  wechatide --cli-install               Install PowerShell/CMD/Git Bash shims to ~/.local/bin
  wechatide --cli-uninstall             Remove shims from ~/.local/bin
  wechatide --cli-version               Print wechat-ide-cli version
  wechatide --cli-help                  Show this wrapper help

All other arguments (including -h / --help) are forwarded verbatim to WeChat DevTools' wechatide CLI.

Examples:
  wechatide -c Antigravity check_wechatide_status --skill-version 0.3.9
  wechatide --cli-open-simulator "D:\\path\\to\\miniapp"
`);
}

if (first === '--cli-help') {
  printHelp();
  process.exit(0);
}

if (first === '--cli-version') {
  console.log(pkg.version);
  process.exit(0);
}

if (first === '--cli-where') {
  const located = locateWechatIde();
  if (!located) {
    console.error('[wechat-ide-cli] WeChat DevTools not found. Use --cli-set-root "<dir>" or set WECHAT_DEVTOOLS_ROOT.');
    process.exit(1);
  }
  if (args.includes('--json')) {
    console.log(JSON.stringify(located, null, 2));
  } else {
    console.log(located.bin);
  }
  process.exit(0);
}

if (first === '--cli-doctor') {
  const report = runDoctor();
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

if (first === '--cli-set-root') {
  const root = args[1];
  if (!root) {
    console.error('[wechat-ide-cli] Missing directory argument. Usage: wechatide --cli-set-root "<installDir>"');
    process.exit(1);
  }
  writeUserConfig({ installRoot: path.resolve(root) });
  const located = locateWechatIde();
  if (!located) {
    console.error(`[wechat-ide-cli] Saved ${CONFIG_FILE}, but wechatide executable was not found in: ${root}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, configFile: CONFIG_FILE, located }, null, 2));
  process.exit(0);
}

if (first === '--cli-set-client') {
  const val = args[1];
  if (!val) {
    console.error('[wechat-ide-cli] Usage: wechatide --cli-set-client <name> | --clear');
    process.exit(1);
  }
  const nextClient = val === '--clear' ? undefined : val;
  const updated = writeUserConfig({ defaultClient: nextClient });
  console.log(JSON.stringify({ ok: true, configFile: CONFIG_FILE, defaultClient: updated.defaultClient || null }, null, 2));
  process.exit(0);
}

if (first === '--cli-install') {
  console.log(JSON.stringify(installShims(), null, 2));
  process.exit(0);
}

if (first === '--cli-uninstall') {
  console.log(JSON.stringify(uninstallShims(), null, 2));
  process.exit(0);
}

if (first === '--cli-open-simulator') {
  try {
    const { project, dryRun } = parseOpenArgs(args.slice(1));
    const cli = locateWechatIde(process.platform, 'desktop');
    if (!cli) throw new Error('Official desktop CLI (cli.bat / cli) not found. Set WECHAT_DEVTOOLS_ROOT to the DevTools install directory.');
    const argv = localOpenArgs(cli.bin, project);
    if (dryRun) {
      console.log(JSON.stringify({ dryRun: true, bin: cli.bin, project, argv }, null, 2));
    } else {
      // Unlike skill-cli, the official local-open command does not accept a client (-c).
      const run = runWechatIde(cli.bin, argv);
      if (run.error) throw run.error;
      process.exitCode = run.status ?? 1;
    }
  } catch (error) {
    console.error(`[wechat-ide-cli] ${error.message}`);
    process.exitCode = 1;
  }
  process.exit(process.exitCode ?? 0);
}

// Default: transparent proxy to WeChat DevTools wechatide binary
const located = locateWechatIde();
if (!located) {
  console.error(
    '[wechat-ide-cli] Unable to locate WeChat DevTools (wechatide.cmd / wechatide).\n' +
    'Run `wechatide --cli-set-root "<installDir>"` or set `WECHAT_DEVTOOLS_ROOT`.'
  );
  process.exit(1);
}

const cfg = readUserConfig();
const defaultClient = process.env.WECHATIDE_CLIENT || cfg.defaultClient;
const finalArgs = applyDefaultClient(args, defaultClient);

const result = runWechatIde(located.bin, finalArgs);
if (result.error) {
  console.error(`[wechat-ide-cli] Failed to execute ${located.bin}: ${result.error.message}`);
  process.exit(1);
}
process.exit(typeof result.status === 'number' ? result.status : 1);
