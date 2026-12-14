import {randomUUID} from 'node:crypto';
import {
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import type {AppConfig, ProjectEntry} from './types.js';

const UNSAFE_PATH_CHARACTER = /[\0\r\n]/u;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/u;

export interface PathContext {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
}

export function defaultConfig(): AppConfig {
  return {version: 2, projects: []};
}

export function getConfigPath(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  const configuredBase = env.XDG_CONFIG_HOME?.trim();
  const base = configuredBase
    ? path.resolve(expandHome(configuredBase, home))
    : path.join(home, '.config');

  return path.join(base, 'my-tui', 'config.json');
}

export async function readConfig(configPath: string): Promise<AppConfig> {
  let content: string;

  try {
    content = await readFile(configPath, 'utf8');
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') {
      return defaultConfig();
    }
    throw error;
  }

  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error(`Invalid JSON in config: ${configPath}`);
  }

  return validateConfig(value, configPath);
}

export async function writeConfig(
  configPath: string,
  config: AppConfig,
): Promise<void> {
  validateConfig(config, configPath);
  const directory = path.dirname(configPath);
  await mkdir(directory, {recursive: true});

  const temporaryPath = path.join(
    directory,
    `.${path.basename(configPath)}.${process.pid}.${randomUUID()}.tmp`,
  );

  try {
    await writeFile(temporaryPath, `${JSON.stringify(config, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    await rename(temporaryPath, configPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

export async function addProject(
  config: AppConfig,
  inputPath: string,
  label: string | undefined,
  context: PathContext = {},
): Promise<{config: AppConfig; project: ProjectEntry; updated: boolean}> {
  const normalizedPath = await normalizeExistingDirectory(inputPath, context);
  const normalizedLabel = label
    ? validateLabel(label)
    : path.basename(normalizedPath) || normalizedPath;
  const existingIndex = config.projects.findIndex(project => project.path === normalizedPath);

  if (existingIndex >= 0) {
    const existing = config.projects[existingIndex];
    if (!existing) {
      throw new Error('Failed to read the existing project.');
    }

    const project = label
      ? {...existing, label: normalizedLabel}
      : existing;
    const projects = [...config.projects];
    projects[existingIndex] = project;
    return {
      config: {...config, projects},
      project,
      updated: Boolean(label && existing.label !== normalizedLabel),
    };
  }

  const project = {path: normalizedPath, label: normalizedLabel};
  return {
    config: {...config, projects: [...config.projects, project]},
    project,
    updated: true,
  };
}

export async function removeProject(
  config: AppConfig,
  inputPath: string,
  context: PathContext = {},
): Promise<{config: AppConfig; removed: ProjectEntry | undefined}> {
  const normalizedPath = await normalizePath(inputPath, context, false);
  const removed = config.projects.find(project => project.path === normalizedPath);

  return {
    config: {
      ...config,
      projects: config.projects.filter(project => project.path !== normalizedPath),
    },
    removed,
  };
}

export async function normalizeExistingDirectory(
  inputPath: string,
  context: PathContext,
): Promise<string> {
  const normalizedPath = await normalizePath(inputPath, context, true);
  const metadata = await stat(normalizedPath);

  if (!metadata.isDirectory()) {
    throw new Error(`Not a directory: ${normalizedPath}`);
  }

  return normalizedPath;
}

async function normalizePath(
  inputPath: string,
  context: PathContext,
  mustExist: boolean,
): Promise<string> {
  if (!inputPath.trim()) {
    throw new Error('Project path cannot be empty.');
  }
  if (UNSAFE_PATH_CHARACTER.test(inputPath)) {
    throw new Error('Project paths cannot contain NUL, carriage return, or newline characters.');
  }

  const home = context.home ?? homedir();
  const cwd = context.cwd ?? process.cwd();
  const absolutePath = path.resolve(cwd, expandHome(inputPath, home));

  try {
    return await realpath(absolutePath);
  } catch (error) {
    if (!mustExist && isNodeError(error) && error.code === 'ENOENT') {
      return canonicalizeMissingPath(absolutePath);
    }
    if (mustExist && isNodeError(error) && error.code === 'ENOENT') {
      throw new Error(`Directory does not exist: ${absolutePath}`);
    }
    throw error;
  }
}

async function canonicalizeMissingPath(absolutePath: string): Promise<string> {
  const missingSegments: string[] = [];
  let existingAncestor = absolutePath;

  while (true) {
    try {
      const canonicalAncestor = await realpath(existingAncestor);
      return path.join(canonicalAncestor, ...missingSegments.reverse());
    } catch (error) {
      if (!isNodeError(error) || error.code !== 'ENOENT') {
        throw error;
      }

      const parent = path.dirname(existingAncestor);
      if (parent === existingAncestor) {
        return absolutePath;
      }
      missingSegments.push(path.basename(existingAncestor));
      existingAncestor = parent;
    }
  }
}

function expandHome(value: string, home: string): string {
  if (value === '~') {
    return home;
  }
  if (value.startsWith('~/')) {
    return path.join(home, value.slice(2));
  }
  return value;
}

function validateLabel(label: string): string {
  const normalized = label.trim();
  if (!normalized) {
    throw new Error('Project label cannot be empty.');
  }
  if (CONTROL_CHARACTER.test(normalized)) {
    throw new Error('Project labels cannot contain control characters.');
  }
  return normalized;
}

function validateConfig(value: unknown, configPath: string): AppConfig {
  if (!isRecord(value)) {
    throw new Error(`Unsupported config schema: ${configPath}`);
  }

  if (value.version === 2 && Array.isArray(value.projects)) {
    return {version: 2, projects: validateEntries(value.projects, configPath)};
  }

  if (value.version === 1 && Array.isArray(value.roots)) {
    return {version: 2, projects: validateEntries(value.roots, configPath)};
  }

  throw new Error(`Unsupported config schema: ${configPath}`);
}

function validateEntries(values: unknown[], configPath: string): ProjectEntry[] {
  return values.map((project, index) => {
    if (
      !isRecord(project) ||
      typeof project.path !== 'string' ||
      !path.isAbsolute(project.path) ||
      UNSAFE_PATH_CHARACTER.test(project.path) ||
      typeof project.label !== 'string' ||
      !project.label.trim() ||
      CONTROL_CHARACTER.test(project.label)
    ) {
      throw new Error(`Invalid project at config index ${index}: ${configPath}`);
    }

    return {path: project.path, label: project.label};
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}
