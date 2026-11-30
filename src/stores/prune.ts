import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Delete the files in `dir` untouched for 30 days: raw captures and renders would otherwise pile up forever. */
export function pruneOldFiles(dir: string): void {
  const cutoff = Date.now() - 30 * 86_400_000;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isFile() && statSync(path).mtimeMs < cutoff) rmSync(path);
  }
}
