import {randomUUID} from 'node:crypto';
import {mkdir, readFile, realpath, rename, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import type {Project} from './types.js';

const MAX_RECENT_PROJECTS = 100;
const UNSAFE_PATH_CHARACTER = /[\0\r\n]/u;
const pendingWrites = new Map<string, Promise<void>>();

export async function orderByRecent(projects: Project[], configPath: string): Promise<Project[]> {
  const recent = await readRecent(recentPath(configPath)).catch(() => []);
  const ranks = new Map(recent.map((projectPath, index) => [projectPath, index]));

  return projects.toSorted((left, right) =>
    (ranks.get(left.path) ?? MAX_RECENT_PROJECTS) - (ranks.get(right.path) ?? MAX_RECENT_PROJECTS),
  );
}

export async function previousProject(
  projects: Project[],
  configPath: string,
  cwd: string,
): Promise<Project | undefined> {
  const recent = await readRecent(recentPath(configPath)).catch(() => []);
  const knownProjects = new Map(projects.map(project => [project.path, project]));
  const currentPath = await realpath(cwd).catch(() => path.resolve(cwd));

  for (const projectPath of recent) {
    const project = knownProjects.get(projectPath);
    if (!project) {
      continue;
    }
    const canonicalPath = await realpath(project.path).catch(() => path.resolve(project.path));
    if (canonicalPath !== currentPath) {
      return project;
    }
  }

  return undefined;
}

export async function recordVisit(projectPath: string, configPath: string): Promise<void> {
  if (!isProjectPath(projectPath)) {
    throw new Error('Recent project paths must be absolute and cannot contain NUL, carriage return, or newline characters.');
  }

  const historyPath = recentPath(configPath);
  const previousWrite = pendingWrites.get(historyPath);
  const write = (async () => {
    await previousWrite?.catch(() => undefined);
    const recent = await readRecent(historyPath);
    const updated = [projectPath, ...recent.filter(value => value !== projectPath)];
    await writeRecent(historyPath, updated.slice(0, MAX_RECENT_PROJECTS));
  })();
  pendingWrites.set(historyPath, write);

  try {
    await write;
  } finally {
    if (pendingWrites.get(historyPath) === write) {
      pendingWrites.delete(historyPath);
    }
  }
}

function recentPath(configPath: string): string {
  return path.resolve(path.dirname(configPath), 'recent.json');
}

async function readRecent(historyPath: string): Promise<string[]> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(historyPath, 'utf8'));
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error instanceof Error && 'code' in error && error.code === 'ENOENT')
    ) {
      return [];
    }
    throw error;
  }

  if (!Array.isArray(value)) {
    return [];
  }

  return [...new Set(value.filter(isProjectPath))].slice(0, MAX_RECENT_PROJECTS);
}

function isProjectPath(value: unknown): value is string {
  return typeof value === 'string' && path.isAbsolute(value) && !UNSAFE_PATH_CHARACTER.test(value);
}

async function writeRecent(historyPath: string, recent: string[]): Promise<void> {
  await mkdir(path.dirname(historyPath), {recursive: true});
  const temporaryPath = `${historyPath}.${process.pid}.${randomUUID()}.tmp`;

  try {
    await writeFile(temporaryPath, `${JSON.stringify(recent, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    await rename(temporaryPath, historyPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}
