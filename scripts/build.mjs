/**
 * Cross-platform `npm run build`: sets NODE_OPTIONS and runs Next's build.
 * A bare `NODE_OPTIONS=... next build` script fails in cmd.exe on Windows.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const nodeOptions = [process.env.NODE_OPTIONS, '--max-old-space-size=3072'].filter(Boolean).join(' ');

const result = spawnSync(process.execPath, [nextBin, 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});

process.exit(result.status ?? 1);
