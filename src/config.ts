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
import {parseGroupColor, type GroupColor} from './group-color.js';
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
  const normalizedConfig = validateConfig(config, configPath);
  const directory = path.dirname(configPath);
  await mkdir(directory, {recursive: true});

  const temporaryPath = path.join(
    directory,
    `.${path.basename(configPath)}.${process.pid}.${randomUUID()}.tmp`,
  );

  try {
    await writeFile(temporaryPath, `${JSON.stringify(normalizedConfig, null, 2)}\n`, {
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

export async function setGroupColor(configPath: string, groupColor: GroupColor): Promise<void> {
  const config = await readConfig(configPath);
  await writeConfig(configPath, {...config, groupColor});
}

export async function addProject(
  config: AppConfig,
  inputPath: string,
  label: string | undefined,
  context: PathContext = {},
  group?: string,
): Promise<{config: AppConfig; project: ProjectEntry; updated: boolean}> {
  const normalizedGroup = group === undefined ? undefined : validateGroup(group);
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

    const project = {
      ...existing,
      label: label ? normalizedLabel : existing.label,
      ...(normalizedGroup === undefined ? {} : {group: normalizedGroup}),
    };
    if (project.group !== existing.group) {
      delete project.order;
    }
    const projects = [...config.projects];
    projects[existingIndex] = project;
    return {
      config: {...config, projects},
      project,
      updated: project.label !== existing.label || project.group !== existing.group,
    };
  }

  const project = {
    path: normalizedPath,
    label: normalizedLabel,
    ...(normalizedGroup === undefined ? {} : {group: normalizedGroup}),
  };
  return {
    config: {...config, projects: [...config.projects, project]},
    project,
    updated: true,
  };
}

export async function setProjectGroup(
  configPath: string,
  paths: string[],
  group: string | undefined,
): Promise<AppConfig> {
  const normalizedGroup = group === undefined ? undefined : validateGroup(group);
  const config = await readConfig(configPath);
  getRegisteredProjects(config, paths);
  const selectedPaths = new Set(paths);
  const projects = config.projects.map(project => {
    if (!selectedPaths.has(project.path) || project.group === normalizedGroup) {
      return project;
    }
    const {path, label} = project;
    return normalizedGroup === undefined ? {path, label} : {path, label, group: normalizedGroup};
  });
  const updated = {...config, projects};
  await writeConfig(configPath, updated);
  return updated;
}

export async function renameProjectGroup(
  configPath: string,
  previousName: string,
  newName: string,
): Promise<AppConfig> {
  const source = validateGroup(previousName);
  const destination = validateGroup(newName);
  const config = await readConfig(configPath);

  if (!config.projects.some(project => project.group === source)) {
    throw new Error('Group no longer exists.');
  }
  if (source === destination) {
    return config;
  }
  if (config.projects.some(project => project.group === destination)) {
    throw new Error('Group name already in use.');
  }

  const projects = config.projects.map(project =>
    project.group === source ? {...project, group: destination} : project,
  );
  const updated = {...config, projects};
  await writeConfig(configPath, updated);
  return updated;
}

export async function setProjectOrder(configPath: string, paths: string[]): Promise<AppConfig> {
  const orders = new Map(paths.map((projectPath, index) => [projectPath, index]));
  if (orders.size !== paths.length) {
    throw new Error('Project order must contain distinct paths.');
  }

  const config = await readConfig(configPath);
  const selectedProjects = getRegisteredProjects(config, paths);
  if (selectedProjects.some(project => project.group !== selectedProjects[0]?.group)) {
    throw new Error('Projects must belong to the same group to change their order.');
  }

  const projects = config.projects.map(project => {
    const order = orders.get(project.path);
    return order === undefined ? project : {...project, order};
  });
  const updated = {...config, projects};
  await writeConfig(configPath, updated);
  return updated;
}

function getRegisteredProjects(config: AppConfig, paths: string[]): ProjectEntry[] {
  if (!paths.length) {
    throw new Error('No projects selected.');
  }
  const byPath = new Map(config.projects.map(project => [project.path, project]));
  return paths.map(projectPath => {
    const project = byPath.get(projectPath);
    if (!project) {
      throw new Error(`Project is not registered: ${projectPath}`);
    }
    return project;
  });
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

function validateGroup(group: unknown): string {
  if (typeof group !== 'string') {
    throw new Error('Project group must be a string.');
  }
  if (CONTROL_CHARACTER.test(group)) {
    throw new Error('Project groups cannot contain control characters.');
  }
  const normalized = group.trim();
  if (!normalized) {
    throw new Error('Project group cannot be empty.');
  }
  return normalized;
}

function validateConfig(value: unknown, configPath: string): AppConfig {
  if (!isRecord(value)) {
    throw new Error(`Unsupported config schema: ${configPath}`);
  }

  if (value.version === 2 && Array.isArray(value.projects)) {
    const groupColor = parseGroupColor(value.groupColor);
    return {
      version: 2,
      projects: validateEntries(value.projects, configPath),
      ...(groupColor === undefined ? {} : {groupColor}),
    };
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

    const entry: ProjectEntry = {path: project.path, label: project.label};
    if (project.group !== undefined) {
      try {
        entry.group = validateGroup(project.group);
      } catch (error) {
        throw new Error(`Invalid project group at config index ${index}: ${configPath}`, {cause: error});
      }
    }
    if (project.order !== undefined) {
      if (typeof project.order !== 'number' || !Number.isSafeInteger(project.order) || project.order < 0) {
        throw new Error(`Invalid project order at config index ${index}: ${configPath}`);
      }
      entry.order = project.order;
    }
    return entry;
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}
