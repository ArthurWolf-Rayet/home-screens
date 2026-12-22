import { copyFileSync, linkSync, lstatSync, symlinkSync } from 'fs';

/**
 * Make `dst` point at `src` for the test sandboxes (vitest.setup.ts and
 * e2e/helpers/sandbox.ts).
 *
 * POSIX uses a symlink. Windows needs Developer Mode or admin to create a
 * symlink, so a directory gets a junction (no privilege needed) and a file
 * gets a hard link on the same volume, or a copy on another volume. Removing
 * the sandbox removes the links and never touches the repository.
 */
export function linkInto(src: string, dst: string): void {
  if (process.platform !== 'win32') {
    symlinkSync(src, dst);
    return;
  }
  if (lstatSync(src).isDirectory()) {
    symlinkSync(src, dst, 'junction');
    return;
  }
  try {
    linkSync(src, dst);
  } catch {
    copyFileSync(src, dst);
  }
}
