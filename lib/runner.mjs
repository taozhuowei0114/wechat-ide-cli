import { spawnSync } from 'node:child_process';

export function quoteForCmd(arg) {
  const str = String(arg);
  if (str.length === 0) return '""';
  if (!/[\s"&|<>^()%]/.test(str)) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Inject default `-c <clientName>` when user configured one and did not pass `-c`,
 * while keeping top-level flags like `-h`, `--help`, `-v`, `--version`, or `auth` untouched.
 */
export function applyDefaultClient(args, defaultClient) {
  if (!defaultClient || !args.length) return args;
  const first = args[0];
  if (first === '-h' || first === '--help' || first === '-v' || first === '--version' || first === 'auth') {
    return args;
  }
  const hasClientFlag = args.some((a) => a === '-c' || a === '--client' || a.startsWith('--client='));
  if (hasClientFlag) return args;
  return ['-c', defaultClient, ...args];
}

/**
 * Execute target wechatide binary safely on Windows (with spaces & CJK paths)
 * and POSIX systems, forwarding stdio and exit code cleanly.
 */
export function runWechatIde(binPath, args, options = {}) {
  const { capture = false, timeout } = options;
  const stdio = capture ? ['ignore', 'pipe', 'pipe'] : 'inherit';

  if (process.platform === 'win32') {
    const cmdLine = `"${binPath}"${args.length ? ' ' + args.map(quoteForCmd).join(' ') : ''}`;
    return spawnSync('cmd.exe', ['/d', '/v:off', '/s', '/c', `"${cmdLine}"`], {
      stdio,
      encoding: capture ? 'utf8' : undefined,
      windowsVerbatimArguments: true,
      windowsHide: capture,
      timeout
    });
  }

  return spawnSync(binPath, args, {
    stdio,
    encoding: capture ? 'utf8' : undefined,
    timeout
  });
}
