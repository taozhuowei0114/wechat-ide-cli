import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const CONFIG_FILE = path.join(os.homedir(), '.wechat-ide-cli.json');

const KNOWN_WINDOWS_ROOTS = [
  'C:\\Program Files (x86)\\Tencent\\微信web开发者工具',
  'C:\\Program Files\\Tencent\\微信web开发者工具',
  'D:\\Program Files (x86)\\Tencent\\微信web开发者工具',
  'D:\\Program Files\\Tencent\\微信web开发者工具',
  'D:\\Tencent\\微信web开发者工具',
  'E:\\Program Files (x86)\\Tencent\\微信web开发者工具',
  'E:\\Tencent\\微信web开发者工具'
];

const KNOWN_MAC_ROOTS = [
  '/Applications/wechatwebdevtools.app/Contents/MacOS'
];

export function readUserConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return {};
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) || {};
  } catch {
    return {};
  }
}

export function writeUserConfig(next) {
  const merged = { ...readUserConfig(), ...next };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  return merged;
}

function resolveBinInRoot(rootDir, platform = process.platform, family = 'agent') {
  if (!rootDir) return null;
  const normalized = path.resolve(rootDir);
  const name = family === 'desktop'
    ? (platform === 'win32' ? 'cli.bat' : 'cli')
    : (platform === 'win32' ? 'wechatide.cmd' : 'wechatide');
  const isFile = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };
  const installDir = isFile(normalized) ? path.dirname(normalized) : normalized;
  const candidates = [path.join(installDir, name)];
  if (platform !== 'win32') candidates.push(path.join(installDir, 'Contents', 'MacOS', name));
  return candidates.find(isFile) || null;
}

function searchWindowsRegistry(family) {
  const keys = [
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
  ];

  for (const key of keys) {
    const res = spawnSync('reg', ['query', key, '/s', '/f', '微信开发者工具', '/d'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000
    });
    if (res.status !== 0 || !res.stdout) continue;

    const lines = res.stdout.split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(/REG_SZ\s+(.+)$/i);
      if (!match) continue;
      const val = match[1].trim().replace(/^"|"$/g, '');
      const dir = val.toLowerCase().endsWith('.exe') ? path.dirname(val) : val;
      const bin = resolveBinInRoot(dir, 'win32', family);
      if (bin) return bin;
    }
  }
  return null;
}

/**
 * Resolve WeChat DevTools `wechatide` binary with ordered fallback:
 * 1. Env WECHATIDE_BIN / WECHAT_DEVTOOLS_ROOT
 * 2. User config (~/.wechat-ide-cli.json)
 * 3. Fast known default paths
 * 4. Windows registry fallback search
 */
export function locateWechatIde(platform = process.platform, family = 'agent') {
  // 1. Environment variables
  if (process.env.WECHATIDE_BIN) {
    const bin = resolveBinInRoot(process.env.WECHATIDE_BIN, platform, family);
    if (bin) return { bin, root: path.dirname(bin), source: 'env:WECHATIDE_BIN' };
  }
  if (process.env.WECHAT_DEVTOOLS_ROOT) {
    const bin = resolveBinInRoot(process.env.WECHAT_DEVTOOLS_ROOT, platform, family);
    if (bin) return { bin, root: path.dirname(bin), source: 'env:WECHAT_DEVTOOLS_ROOT' };
  }

  // 2. Saved user config
  const cfg = readUserConfig();
  if (cfg.installRoot) {
    const bin = resolveBinInRoot(cfg.installRoot, platform, family);
    if (bin) return { bin, root: path.dirname(bin), source: `config:${CONFIG_FILE}` };
  }

  // 3. Fast known default paths
  const knownRoots = platform === 'win32' ? KNOWN_WINDOWS_ROOTS : KNOWN_MAC_ROOTS;
  for (const root of knownRoots) {
    const bin = resolveBinInRoot(root, platform, family);
    if (bin) return { bin, root: path.dirname(bin), source: 'known-default' };
  }

  // 4. Fallback discovery
  if (platform === 'win32') {
    const regBin = searchWindowsRegistry(family);
    if (regBin) {
      return { bin: regBin, root: path.dirname(regBin), source: 'windows-registry' };
    }
  }

  return null;
}

export function readIdeVersion(rootDir) {
  if (!rootDir) return null;
  const candidates = [
    path.join(rootDir, 'resources', 'app.asar.unpacked', 'package.json'),
    path.join(rootDir, 'package.json'),
    path.join(rootDir, '..', 'Resources', 'app.asar.unpacked', 'package.json')
  ];
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (pkg && typeof pkg.version === 'string') return pkg.version.trim();
    } catch {
      // ignore invalid package.json
    }
  }
  return null;
}
