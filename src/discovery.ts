import {readdir, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import type {AppConfig, Project, ProjectRoot} from './types.js';

const UNSAFE_SHELL_OUTPUT = /[\0\r\n]/u;

export interface DiscoveryResult {
  projects: Project[];
  warnings: string[];
  readableRootCount: number;
}

interface DiscoveredProject extends Project {
  canonicalPath: string;
}

export async function discoverProjects(config: AppConfig): Promise<DiscoveryResult> {
  const results = await Promise.all(config.roots.map(discoverRoot));
  const warnings = results.flatMap(result => result.warnings);
  const readableRootCount = results.filter(result => result.readable).length;
  const projectsByCanonicalPath = new Map<string, DiscoveredProject>();

  for (const result of results) {
    for (const project of result.projects) {
      if (!projectsByCanonicalPath.has(project.canonicalPath)) {
        projectsByCanonicalPath.set(project.canonicalPath, project);
      }
    }
  }

  const projects = [...projectsByCanonicalPath.values()]
    .map(({canonicalPath: _canonicalPath, ...project}) => project)
    .sort(compareProjects);

  return {projects, warnings, readableRootCount};
}

async function discoverRoot(root: ProjectRoot): Promise<{
  projects: DiscoveredProject[];
  warnings: string[];
  readable: boolean;
}> {
  let entries;
  try {
    entries = await readdir(root.path, {withFileTypes: true});
  } catch (error) {
    return {
      projects: [],
      warnings: [`Cannot read root "${root.label}" (${root.path}): ${errorMessage(error)}`],
      readable: false,
    };
  }

  const warnings: string[] = [];
  const candidates = await Promise.all(
    entries
      .filter(entry => !entry.name.startsWith('.'))
      .map(async entry => {
        const projectPath = path.join(root.path, entry.name);
        if (UNSAFE_SHELL_OUTPUT.test(projectPath)) {
          warnings.push(`Skipped a path with an unsupported newline or NUL: ${root.label}`);
          return undefined;
        }

        try {
          const isDirectory = entry.isDirectory()
            ? true
            : entry.isSymbolicLink() && (await stat(projectPath)).isDirectory();
          if (!isDirectory) {
            return undefined;
          }

          return {
            name: entry.name,
            path: projectPath,
            rootLabel: root.label,
            rootPath: root.path,
            canonicalPath: await realpath(projectPath),
          } satisfies DiscoveredProject;
        } catch {
          return undefined;
        }
      }),
  );

  return {
    projects: candidates.filter(
      (project): project is DiscoveredProject => project !== undefined,
    ),
    warnings,
    readable: true,
  };
}

function compareProjects(left: Project, right: Project): number {
  const byName = left.name.localeCompare(right.name, undefined, {
    sensitivity: 'base',
    numeric: true,
  });
  return byName || left.path.localeCompare(right.path, undefined, {numeric: true});
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
