import {readdir, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import type {
  BrowseDirectory,
  ProjectEntry,
  ProjectSelectionDiff,
} from './types.js';

export async function listDirectories(directoryPath: string): Promise<BrowseDirectory[]> {
  const canonicalDirectory = await normalizeDirectory(directoryPath);
  const entries = await readdir(canonicalDirectory, {withFileTypes: true});
  const directories = await Promise.all(
    entries
      .filter(entry => !entry.name.startsWith('.'))
      .map(async entry => {
        const childPath = path.join(canonicalDirectory, entry.name);
        try {
          const isDirectory = entry.isDirectory()
            ? true
            : entry.isSymbolicLink() && (await stat(childPath)).isDirectory();
          if (!isDirectory) {
            return undefined;
          }
          return {
            name: entry.name,
            path: await realpath(childPath),
          } satisfies BrowseDirectory;
        } catch {
          return undefined;
        }
      }),
  );

  const uniqueDirectories = new Map<string, BrowseDirectory>();
  for (const directory of directories) {
    if (directory && !uniqueDirectories.has(directory.path)) {
      uniqueDirectories.set(directory.path, directory);
    }
  }

  return [...uniqueDirectories.values()].sort((left, right) =>
    left.name.localeCompare(right.name, undefined, {
      sensitivity: 'base',
      numeric: true,
    }),
  );
}

export async function normalizeDirectory(directoryPath: string): Promise<string> {
  const canonicalPath = await realpath(directoryPath);
  const metadata = await stat(canonicalPath);
  if (!metadata.isDirectory()) {
    throw new Error(`Not a directory: ${canonicalPath}`);
  }
  return canonicalPath;
}

export async function normalizeProjectEntries(
  projects: ProjectEntry[],
): Promise<ProjectEntry[]> {
  const normalized = new Map<string, ProjectEntry>();

  for (const project of projects) {
    let projectPath = project.path;
    try {
      projectPath = await normalizeDirectory(project.path);
    } catch {
      // Missing projects stay visible in the selected-project view so they can be removed.
    }

    if (!normalized.has(projectPath)) {
      normalized.set(projectPath, {...project, path: projectPath});
    }
  }

  return [...normalized.values()];
}

export async function resolveInitialBrowsePath(
  projects: ProjectEntry[],
  cwd: string,
): Promise<string> {
  const proposedPath = projects.length
    ? findCommonParent(projects.map(project => path.dirname(project.path)))
    : cwd;

  try {
    return await normalizeDirectory(proposedPath);
  } catch {
    return normalizeDirectory(cwd);
  }
}

export function findCommonParent(paths: string[]): string {
  if (!paths.length) {
    throw new Error('At least one path is required.');
  }

  let candidate = path.resolve(paths[0]!);
  const absolutePaths = paths.map(value => path.resolve(value));

  while (!absolutePaths.every(value => isWithin(candidate, value))) {
    const parent = path.dirname(candidate);
    if (parent === candidate) {
      return candidate;
    }
    candidate = parent;
  }

  return candidate;
}

export function diffProjectSelections(
  initialProjects: ProjectEntry[],
  selectedProjects: ProjectEntry[],
): ProjectSelectionDiff {
  const initialPaths = new Set(initialProjects.map(project => project.path));
  const selectedPaths = new Set(selectedProjects.map(project => project.path));

  return {
    added: [...selectedPaths].filter(projectPath => !initialPaths.has(projectPath)).length,
    removed: [...initialPaths].filter(projectPath => !selectedPaths.has(projectPath)).length,
  };
}

function isWithin(parent: string, value: string): boolean {
  const relativePath = path.relative(parent, value);
  return relativePath === '' || (
    !relativePath.startsWith(`..${path.sep}`) &&
    relativePath !== '..' &&
    !path.isAbsolute(relativePath)
  );
}
