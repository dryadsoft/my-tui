import {realpath, stat} from 'node:fs/promises';
import type {AppConfig, Project, ProjectEntry} from './types.js';

export interface DiscoveryResult {
  projects: Project[];
  warnings: string[];
  readableProjectCount: number;
}

interface DiscoveredProject extends Project {
  canonicalPath: string;
}

export async function discoverProjects(config: AppConfig): Promise<DiscoveryResult> {
  const results = await Promise.all(config.projects.map(discoverProject));
  const warnings = results.flatMap(result => result.warning ? [result.warning] : []);
  const projectsByCanonicalPath = new Map<string, DiscoveredProject>();

  for (const result of results) {
    if (result.project && !projectsByCanonicalPath.has(result.project.canonicalPath)) {
      projectsByCanonicalPath.set(result.project.canonicalPath, result.project);
    }
  }

  const projects = [...projectsByCanonicalPath.values()]
    .map(({canonicalPath: _canonicalPath, ...project}) => project)
    .sort(compareProjects);

  return {
    projects,
    warnings,
    readableProjectCount: projectsByCanonicalPath.size,
  };
}

async function discoverProject(entry: ProjectEntry): Promise<{
  project?: DiscoveredProject;
  warning?: string;
}> {
  try {
    const metadata = await stat(entry.path);
    if (!metadata.isDirectory()) {
      return {warning: `Configured project is not a directory: ${entry.label} (${entry.path})`};
    }

    return {
      project: {
        name: entry.label,
        path: entry.path,
        ...(entry.group === undefined ? {} : {group: entry.group}),
        ...(entry.order === undefined ? {} : {order: entry.order}),
        canonicalPath: await realpath(entry.path),
      },
    };
  } catch (error) {
    return {
      warning: `Cannot read project "${entry.label}" (${entry.path}): ${errorMessage(error)}`,
    };
  }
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
