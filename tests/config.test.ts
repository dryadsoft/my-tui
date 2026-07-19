import {mkdir, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {
  addRoot,
  defaultConfig,
  getConfigPath,
  readConfig,
  removeRoot,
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
    expect(getConfigPath({XDG_CONFIG_HOME: '/tmp/custom'}, '/Users/test')).toBe(
      '/tmp/custom/my-tui/config.json',
    );
    expect(getConfigPath({}, '/Users/test')).toBe(
      '/Users/test/.config/my-tui/config.json',
    );
  });

  it('returns an empty config when the file does not exist', async () => {
    const directory = await makeTemporaryDirectory();
    await expect(readConfig(path.join(directory, 'missing.json'))).resolves.toEqual(
      defaultConfig(),
    );
  });

  it('adds, updates, writes, reads, and removes a canonical root', async () => {
    const directory = await makeTemporaryDirectory();
    const rootPath = path.join(directory, 'projects');
    const configPath = path.join(directory, 'config', 'config.json');
    await mkdir(rootPath);

    const added = await addRoot(defaultConfig(), './projects', undefined, {
      cwd: directory,
      home: directory,
    });
    const canonicalRootPath = await realpath(rootPath);
    expect(added.root).toEqual({path: canonicalRootPath, label: 'projects'});

    const updated = await addRoot(added.config, rootPath, 'Work', {
      cwd: directory,
      home: directory,
    });
    expect(updated.config.roots).toEqual([{path: canonicalRootPath, label: 'Work'}]);

    await writeConfig(configPath, updated.config);
    await expect(readConfig(configPath)).resolves.toEqual(updated.config);
    expect(await readFile(configPath, 'utf8')).toContain('"version": 1');

    const removed = await removeRoot(updated.config, rootPath, {
      cwd: directory,
      home: directory,
    });
    expect(removed.removed?.label).toBe('Work');
    expect(removed.config.roots).toEqual([]);
  });

  it('removes a registered root after its directory is deleted', async () => {
    const directory = await makeTemporaryDirectory();
    const rootPath = path.join(directory, 'gone');
    await mkdir(rootPath);
    const added = await addRoot(defaultConfig(), rootPath, undefined);
    const canonicalRootPath = await realpath(rootPath);
    await rm(rootPath, {recursive: true});

    const removed = await removeRoot(added.config, rootPath);
    expect(removed.removed?.path).toBe(canonicalRootPath);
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
    await expect(addRoot(defaultConfig(), `${directory}\nunsafe`, undefined)).rejects.toThrow(
      'cannot contain',
    );
    await expect(addRoot(defaultConfig(), directory, 'bad\tlabel')).rejects.toThrow(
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
