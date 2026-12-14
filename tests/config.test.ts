import {mkdir, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {
  addProject,
  defaultConfig,
  getConfigPath,
  readConfig,
  removeProject,
  writeConfig,
} from '../src/config.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(directory =>
      rm(directory, {recursive: true, force: true}),
    ),
  );
});

describe('config', () => {
  it('uses XDG_CONFIG_HOME when configured', () => {
    expect(getConfigPath({XDG_CONFIG_HOME: '/tmp/custom'}, '/example/home')).toBe(
      '/tmp/custom/my-tui/config.json',
    );
    expect(getConfigPath({}, '/example/home')).toBe(
      '/example/home/.config/my-tui/config.json',
    );
  });

  it('preserves the existing file when a bulk selection contains an invalid label', async () => {
    const configPath = path.join(await makeTemporaryDirectory(), 'config.json');
    await writeConfig(configPath, defaultConfig());
    await expect(writeConfig(configPath, {
      version: 2, projects: [{path: '/example', label: 'bad\tname'}],
    })).rejects.toThrow('Invalid project');
    expect(await readConfig(configPath)).toEqual(defaultConfig());
  });

  it('returns an empty config when the file does not exist', async () => {
    const directory = await makeTemporaryDirectory();
    await expect(readConfig(path.join(directory, 'missing.json'))).resolves.toEqual(
      defaultConfig(),
    );
  });

  it('adds, updates, writes, reads, and removes a canonical project', async () => {
    const directory = await makeTemporaryDirectory();
    const rootPath = path.join(directory, 'projects');
    const configPath = path.join(directory, 'config', 'config.json');
    await mkdir(rootPath);

    const added = await addProject(defaultConfig(), './projects', undefined, {
      cwd: directory,
      home: directory,
    });
    const canonicalRootPath = await realpath(rootPath);
    expect(added.project).toEqual({path: canonicalRootPath, label: 'projects'});

    const updated = await addProject(added.config, rootPath, 'Work', {
      cwd: directory,
      home: directory,
    });
    expect(updated.config.projects).toEqual([{path: canonicalRootPath, label: 'Work'}]);

    await writeConfig(configPath, updated.config);
    await expect(readConfig(configPath)).resolves.toEqual(updated.config);
    expect(await readFile(configPath, 'utf8')).toContain('"version": 2');

    const removed = await removeProject(updated.config, rootPath, {
      cwd: directory,
      home: directory,
    });
    expect(removed.removed?.label).toBe('Work');
    expect(removed.config.projects).toEqual([]);
  });

  it('removes a registered project after its directory is deleted', async () => {
    const directory = await makeTemporaryDirectory();
    const rootPath = path.join(directory, 'gone');
    await mkdir(rootPath);
    const added = await addProject(defaultConfig(), rootPath, undefined);
    const canonicalRootPath = await realpath(rootPath);
    await rm(rootPath, {recursive: true});

    const removed = await removeProject(added.config, rootPath);
    expect(removed.removed?.path).toBe(canonicalRootPath);
  });

  it('converts each v1 root into one v2 project without expanding children', async () => {
    const directory = await makeTemporaryDirectory();
    const configPath = path.join(directory, 'config.json');
    const legacyPath = path.join(directory, 'workspace');
    await writeFile(configPath, JSON.stringify({
      version: 1,
      roots: [{path: legacyPath, label: 'workspace'}],
    }), 'utf8');

    await expect(readConfig(configPath)).resolves.toEqual({
      version: 2,
      projects: [{path: legacyPath, label: 'workspace'}],
    });
  });

  it('reports malformed and unsupported config data', async () => {
    const directory = await makeTemporaryDirectory();
    const configPath = path.join(directory, 'config.json');

    await writeFile(configPath, '{broken', 'utf8');
    await expect(readConfig(configPath)).rejects.toThrow('Invalid JSON in config');

    await writeFile(configPath, JSON.stringify({version: 2, roots: []}), 'utf8');
    await expect(readConfig(configPath)).rejects.toThrow('Unsupported config schema');
  });

  it('rejects invalid paths and labels', async () => {
    const directory = await makeTemporaryDirectory();
    await expect(addProject(defaultConfig(), `${directory}\nunsafe`, undefined)).rejects.toThrow(
      'cannot contain',
    );
    await expect(addProject(defaultConfig(), directory, 'bad\tlabel')).rejects.toThrow(
      'control characters',
    );
  });
});

async function makeTemporaryDirectory(): Promise<string> {
  const {mkdtemp} = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-config-'));
  temporaryDirectories.push(directory);
  return directory;
}
