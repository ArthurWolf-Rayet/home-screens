import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'fs';
import path from 'path';

/**
 * Line endings of the scripts that run on the Pi.
 *
 * The Pi's bash stops with a syntax error at the first `do`/`case`/`fi` when
 * a script has Windows CRLF line endings. The files that reached the Pi came
 * from a Windows working tree copied over SSH, so both the committed files
 * and the working tree on disk must stay LF, and .gitattributes must keep
 * forcing LF on Windows checkouts.
 *
 * If the working-tree check fails after cloning on Windows, re-checkout the
 * scripts (`git checkout -- '*.sh'`) or run `git add --renormalize .`.
 */

const ROOT = process.cwd();

function walk(dir: string, match: (name: string, full: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, match, out);
    else if (match(name, full)) out.push(full);
  }
  return out;
}

function deployedScripts(): string[] {
  const files: string[] = [];
  for (const dir of ['scripts', 'image-creation']) {
    const full = path.join(ROOT, dir);
    if (!existsSync(full)) continue;
    walk(full, (name) => /\.(sh|py)$/.test(name), files);
  }
  const systemFiles = path.join(ROOT, 'scripts', 'system-files');
  if (existsSync(systemFiles)) walk(systemFiles, () => true, files);
  return files;
}

describe('script line endings', () => {
  it('.gitattributes forces LF for every script type deployed to the Pi', () => {
    const attrs = readFileSync(path.join(ROOT, '.gitattributes'), 'utf-8');
    expect(attrs).toMatch(/^\*\.sh\s+text\s+eol=lf$/m);
    expect(attrs).toMatch(/^\*\.py\s+text\s+eol=lf$/m);
    expect(attrs).toMatch(/^\*\.mjs\s+text\s+eol=lf$/m);
    expect(attrs).toMatch(/^scripts\/system-files\/\*\s+text\s+eol=lf$/m);
  });

  it('no script on disk has Windows CRLF line endings', () => {
    const bad = deployedScripts()
      .filter((file) => readFileSync(file, 'utf-8').includes('\r'))
      .map((file) => path.relative(ROOT, file).replace(/\\/g, '/'));
    expect(bad).toEqual([]);
  });
});
