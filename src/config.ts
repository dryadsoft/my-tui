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
import type {AppConfig, ProjectRoot} from './types.js';

const UNSAFE_PATH_CHARACTER = /[\0\r\n]/u;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/u;

export interface PathContext {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
}

export function defaultConfig(): AppConfig {
  return {version: 1, roots: []};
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

export async function addRoot(
  config: AppConfig,
  inputPath: string,
  label: string | undefined,
  context: PathContext = {},
): Promise<{config: AppConfig; root: ProjectRoot; updated: boolean}> {
  const normalizedPath = await normalizeExistingDirectory(inputPath, context);
  const normalizedLabel = label
    ? validateLabel(label)
    : path.basename(normalizedPath) || normalizedPath;
  const existingIndex = config.roots.findIndex(root => root.path === normalizedPath);

  if (existingIndex >= 0) {
    const existing = config.roots[existingIndex];
    if (!existing) {
      throw new Error('Failed to read the existing root.');
    }

    const root = label
      ? {...existing, label: normalizedLabel}
      : existing;
    const roots = [...config.roots];
    roots[existingIndex] = root;
    return {
      config: {...config, roots},
      root,
      updated: Boolean(label && existing.label !== normalizedLabel),
    };
  }

  const root = {path: normalizedPath, label: normalizedLabel};
  return {
    config: {...config, roots: [...config.roots, root]},
    root,
    updated: true,
  };
}

export async function removeRoot(
  config: AppConfig,
  inputPath: string,
  context: PathContext = {},
): Promise<{config: AppConfig; removed: ProjectRoot | undefined}> {
  const normalizedPath = await normalizePath(inputPath, context, false);
  const removed = config.roots.find(root => root.path === normalizedPath);

  return {
    config: {
      ...config,
      roots: config.roots.filter(root => root.path !== normalizedPath),
    },
    removed,
  };
}

async function normalizeExistingDirectory(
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
    throw new Error('Root path cannot be empty.');
  }
  if (UNSAFE_PATH_CHARACTER.test(inputPath)) {
    throw new Error('Root paths cannot contain NUL, carriage return, or newline characters.');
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
    throw new Error('Root label cannot be empty.');
  }
  if (CONTROL_CHARACTER.test(normalized)) {
    throw new Error('Root labels cannot contain control characters.');
  }
  return normalized;
}

function validateConfig(value: unknown, configPath: string): AppConfig {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.roots)) {
    throw new Error(`Unsupported config schema: ${configPath}`);
  }

  const roots = value.roots.map((root, index) => {
    if (
      !isRecord(root) ||
      typeof root.path !== 'string' ||
      !path.isAbsolute(root.path) ||
      UNSAFE_PATH_CHARACTER.test(root.path) ||
      typeof root.label !== 'string' ||
      !root.label.trim() ||
      CONTROL_CHARACTER.test(root.label)
    ) {
      throw new Error(`Invalid root at config index ${index}: ${configPath}`);
    }

    return {path: root.path, label: root.label};
  });

  return {version: 1, roots};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}
