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
  renameProjectGroup,
  setGroupColor,
  setProjectGroup,
  setProjectOrder,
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

  it('saves group color and preserves the latest project registrations and ordering', async () => {
    const configPath = path.join(await makeTemporaryDirectory(), 'config.json');
    const projects = [
      {path: '/example', label: 'Example', group: 'Work', order: 2},
      {path: '/offline', label: 'Offline', group: 'Work', order: 0},
      {path: '/other', label: 'Other'},
    ];
    await writeConfig(configPath, {version: 2, projects, groupColor: 'yellow'});

    await setGroupColor(configPath, 'cyan');
    await expect(readConfig(configPath)).resolves.toEqual({version: 2, projects, groupColor: 'cyan'});

    await setGroupColor(configPath, 'terminal');
    await expect(readConfig(configPath)).resolves.toEqual({version: 2, projects, groupColor: 'terminal'});
  });

  it('reads projects when the optional group color is invalid', async () => {
    const configPath = path.join(await makeTemporaryDirectory(), 'config.json');
    const config = {version: 2, projects: [{path: '/example', label: 'Example'}]};

    for (const groupColor of ['orange', '\u001B[31m', null, 42]) {
      await writeFile(configPath, JSON.stringify({...config, groupColor}), 'utf8');
      await expect(readConfig(configPath)).resolves.toStrictEqual(config);
    }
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

  it('preserves group and order when renaming, and resets order on a group change', async () => {
    const directory = await makeTemporaryDirectory();
    const configPath = path.join(directory, 'config.json');
    const added = await addProject(defaultConfig(), directory, 'First', {}, ' 모바일 ');
    expect(added.project.group).toBe('모바일');

    await writeConfig(configPath, {...added.config, projects: [{...added.project, order: 0}]});
    const config = await readConfig(configPath);
    const renamed = await addProject(config, directory, 'Renamed');
    expect(renamed.project).toEqual({...added.project, label: 'Renamed', order: 0});

    const sameGroup = await addProject(renamed.config, directory, undefined, {}, ' 모바일 ');
    expect(sameGroup.updated).toBe(false);
    expect(sameGroup.project).toEqual(renamed.project);

    const moved = await addProject(renamed.config, directory, undefined, {}, 'Tools');
    expect(moved.updated).toBe(true);
    expect(moved.project).toEqual({...added.project, label: 'Renamed', group: 'Tools'});
    await expect(addProject(config, directory, undefined, {}, '   ')).rejects.toThrow('cannot be empty');
    await expect(addProject(config, directory, undefined, {}, 'Tools\n')).rejects.toThrow('control characters');
  });

  it('updates and clears groups against the latest registrations', async () => {
    const configPath = path.join(await makeTemporaryDirectory(), 'config.json');
    const first = {path: '/first', label: 'Recently renamed', group: 'Old', order: 0};
    const second = {path: '/second', label: 'Second', group: 'Tools', order: 3};
    const unrelated = {path: '/unrelated', label: 'Unrelated', group: 'Work', order: 2};
    await writeConfig(configPath, {version: 2, projects: [first, second, unrelated]});

    await setProjectGroup(configPath, [first.path, second.path], ' Tools ');
    expect((await readConfig(configPath)).projects).toEqual([
      {path: first.path, label: first.label, group: 'Tools'}, second, unrelated,
    ]);

    await setProjectGroup(configPath, [second.path], undefined);
    expect((await readConfig(configPath)).projects[1]).toEqual({path: second.path, label: second.label});
    const before = await readFile(configPath, 'utf8');
    await expect(setProjectGroup(configPath, [first.path, '/removed'], 'Other')).rejects.toThrow(
      'Project is not registered: /removed',
    );
    expect(await readFile(configPath, 'utf8')).toBe(before);
  });

  it('saves the order of one group and rejects stale, duplicate, or mixed paths', async () => {
    const configPath = path.join(await makeTemporaryDirectory(), 'config.json');
    const first = {path: '/first', label: 'First'};
    const second = {path: '/second', label: 'Second', order: 5};
    const other = {path: '/other', label: 'Other', group: 'Tools', order: 4};
    const offline = {path: '/offline', label: 'Offline', order: 6};
    await writeConfig(configPath, {version: 2, projects: [first, second, other, offline]});

    await setProjectOrder(configPath, [second.path, first.path]);
    expect((await readConfig(configPath)).projects).toEqual([
      {...first, order: 1}, {...second, order: 0}, other, offline,
    ]);

    const before = await readFile(configPath, 'utf8');
    await expect(setProjectOrder(configPath, [first.path, first.path])).rejects.toThrow('distinct paths');
    await expect(setProjectOrder(configPath, [first.path, '/removed'])).rejects.toThrow('not registered');
    await expect(setProjectOrder(configPath, [first.path, other.path])).rejects.toThrow('same group');
    expect(await readFile(configPath, 'utf8')).toBe(before);
  });

  it('renames every member of the exact group and preserves its project metadata', async () => {
    const directory = await makeTemporaryDirectory();
    const configPath = path.join(directory, 'config.json');
    const first = {path: directory, label: 'Current label', group: 'Tools', order: 2};
    const offline = {path: path.join(directory, 'missing'), label: 'Offline', group: 'Tools', order: 0};
    const other = {path: '/other', label: 'Other', group: 'tools', order: 1};
    const ungrouped = {path: '/ungrouped', label: 'Ungrouped', order: 3};
    await writeConfig(configPath, {version: 2, projects: [first, other, offline, ungrouped]});

    const updated = await renameProjectGroup(configPath, ' Tools ', ' TOOLS ');

    expect(updated.projects).toEqual([
      {...first, group: 'TOOLS'}, other, {...offline, group: 'TOOLS'}, ungrouped,
    ]);
    await expect(readConfig(configPath)).resolves.toEqual(updated);
  });

  it('leaves the file untouched for a same-name, conflicting, missing, or invalid rename', async () => {
    const directory = await makeTemporaryDirectory();
    const configPath = path.join(directory, 'config.json');
    const config = {
      version: 2,
      projects: [
        {path: directory, label: 'Source', group: 'Tools'},
        {path: path.join(directory, 'missing'), label: 'Offline destination', group: 'Work'},
      ],
    };
    const original = JSON.stringify(config);
    await writeFile(configPath, original, 'utf8');

    await expect(renameProjectGroup(configPath, 'Tools', ' Tools ')).resolves.toEqual(config);
    await expect(renameProjectGroup(configPath, 'Tools', ' Work ')).rejects.toThrow('Group name already in use.');
    await expect(renameProjectGroup(configPath, 'Removed', 'Removed')).rejects.toThrow('Group no longer exists.');
    await expect(renameProjectGroup(configPath, 'Tools', ' ')).rejects.toThrow('cannot be empty');
    await expect(renameProjectGroup(configPath, 'Tools\n', 'Valid Name')).rejects.toThrow('control characters');
    expect(await readFile(configPath, 'utf8')).toBe(original);
  });

  it('normalizes persisted groups and rejects malformed group or order fields', async () => {
    const configPath = path.join(await makeTemporaryDirectory(), 'config.json');
    const project = {path: '/example', label: 'Example'};
    await writeFile(configPath, JSON.stringify({version: 2, projects: [{...project, group: ' Tools ', order: 0}]}));
    expect((await readConfig(configPath)).projects).toEqual([{...project, group: 'Tools', order: 0}]);

    for (const group of ['', '   ', 'Tools\t', null, 3]) {
      await writeFile(configPath, JSON.stringify({version: 2, projects: [{...project, group}]}));
      await expect(readConfig(configPath)).rejects.toThrow('Invalid project group');
    }
    for (const order of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, null, '0']) {
      await writeFile(configPath, JSON.stringify({version: 2, projects: [{...project, order}]}));
      await expect(readConfig(configPath)).rejects.toThrow('Invalid project order');
    }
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
