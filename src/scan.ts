import type {Dirent} from 'node:fs';
import {readdir, realpath} from 'node:fs/promises';
import path from 'node:path';
import {normalizeDirectory} from './browser.js';
import type {BrowseDirectory} from './types.js';

const SCAN_CONCURRENCY = 16;
const UNSAFE_PATH_CHARACTER = /[\0\r\n]/u;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/gu;
const EXCLUDED_DIRECTORIES = new Set(['node_modules', 'dist', 'build', 'Pods', 'vendor', 'target', 'coverage']);
const PROJECT_MARKERS = [
  ['.git', 'Git'],
  ['package.json', 'Node.js'],
  ['pyproject.toml', 'Python'],
  ['Cargo.toml', 'Rust'],
  ['go.mod', 'Go'],
] as const;

export interface ScanCandidate extends BrowseDirectory {
  kind: string;
}

export async function scanProjects(
  root: string,
  signal?: AbortSignal,
): Promise<{projects: ScanCandidate[]; skipped: number}> {
  signal?.throwIfAborted();
  if (!root.trim() || UNSAFE_PATH_CHARACTER.test(root)) {
    throw new Error('Invalid scan root path.');
  }

  const canonicalRoot = await normalizeDirectory(root);
  if (UNSAFE_PATH_CHARACTER.test(canonicalRoot)) {
    throw new Error('Invalid scan root path.');
  }

  const projects = new Map<string, ScanCandidate>();
  const pendingDirectories = [canonicalRoot];
  let skipped = 0;

  while (pendingDirectories.length > 0) {
    signal?.throwIfAborted();
    const batch = pendingDirectories.splice(-SCAN_CONCURRENCY);
    await Promise.all(batch.map(async directoryPath => {
      let entries: Dirent[];
      try {
        if (directoryPath !== canonicalRoot && await realpath(directoryPath) !== directoryPath) {
          // The directory was replaced by a link after its parent was listed.
          return;
        }
        signal?.throwIfAborted();
        entries = await readdir(directoryPath, {withFileTypes: true});
      } catch (error) {
        signal?.throwIfAborted();
        if (directoryPath === canonicalRoot) {
          throw error;
        }
        skipped += 1;
        return;
      }

      signal?.throwIfAborted();
      const kind = projectKind(entries);
      if (kind) {
        const name = path.basename(directoryPath).replace(CONTROL_CHARACTER, '�');
        projects.set(directoryPath, {
          name: name.trim() ? name : directoryPath.replace(CONTROL_CHARACTER, '�'),
          path: directoryPath,
          kind,
        });
      }

      for (const entry of entries) {
        if (
          entry.isDirectory() &&
          !entry.name.startsWith('.') &&
          !EXCLUDED_DIRECTORIES.has(entry.name) &&
          !UNSAFE_PATH_CHARACTER.test(entry.name)
        ) {
          pendingDirectories.push(path.join(directoryPath, entry.name));
        }
      }
    }));
  }

  signal?.throwIfAborted();
  return {
    projects: [...projects.values()].sort((left, right) => (
      left.name.localeCompare(right.name, undefined, {sensitivity: 'base', numeric: true}) ||
      (left.path < right.path ? -1 : Number(left.path > right.path))
    )),
    skipped,
  };
}

function projectKind(entries: Dirent[]): string | undefined {
  const markers = new Set<string>();
  for (const entry of entries) {
    if (entry.isFile() || (entry.name === '.git' && entry.isDirectory())) {
      markers.add(entry.name);
    }
  }

  return PROJECT_MARKERS.find(([marker]) => markers.has(marker))?.[1];
}
