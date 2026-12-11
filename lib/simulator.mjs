import fs from 'node:fs';
import path from 'node:path';

const exists = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };

function importable(dir) {
  const file = path.join(dir, 'project.config.json');
  if (!exists(file)) return false;
  let config;
  try { config = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch { throw new Error(`Invalid JSON in ${file}. Check the build output; nothing was opened.`); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
  const root = config.miniprogramRoot || '.';
  if (typeof root !== 'string') return false;
  const app = path.resolve(dir, root);
  const relative = path.relative(dir, app);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return false;
  return exists(path.join(app, config.compileType === 'game' ? 'game.json' : 'app.json'));
}

// Prefer a complete explicitly named project. Never guess between two compiled versions.
export function resolveSimulatorProject(input) {
  const dir = path.resolve(input);
  if (importable(dir)) return dir;
  const builds = ['dist/build/mp-weixin', 'dist/dev/mp-weixin']
    .map(relative => path.join(dir, relative)).filter(importable);
  if (builds.length === 1) return builds[0];
  if (builds.length > 1) throw new Error('Both build and dev outputs exist. Pass the exact dist/build/mp-weixin or dist/dev/mp-weixin directory.');
  throw new Error(`No importable mini program/game in ${dir}. Build the project with its documented command, then pass the directory containing project.config.json and the referenced app.json/game.json.`);
}

export function parseOpenArgs(args) {
  const dryRun = args.includes('--dry-run');
  const paths = args.filter(arg => arg !== '--dry-run');
  if (paths.length !== 1 || !paths[0] || paths[0].startsWith('-') || args.length !== (dryRun ? 2 : 1))
    throw new Error('Usage: wechatide --cli-open-simulator <project-dir> [--dry-run]');
  return { project: resolveSimulatorProject(paths[0]), dryRun };
}

// cmd.exe expands %NAME% even inside quotes; refuse ambiguous batch paths rather than open the wrong application.
export function localOpenArgs(bin, project, platform = process.platform) {
  if (platform === 'win32' && [bin, project].some(value => /[%"\r\n]/.test(value)))
    throw new Error('Windows batch paths containing %, quotes, or line breaks cannot be passed literally. Choose a safe project path.');
  return ['open', '--project', project];
}
