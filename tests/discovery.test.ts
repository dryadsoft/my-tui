import {mkdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {discoverProjects} from '../src/discovery.js';
import type {AppConfig} from '../src/types.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(directory =>
      rm(directory, {recursive: true, force: true}),
    ),
  );
});

describe('discoverProjects', () => {
  it('finds direct child directories, includes symlinks, and deduplicates real paths', async () => {
    const directory = await makeTemporaryDirectory();
    const firstRoot = path.join(directory, 'first');
    const secondRoot = path.join(directory, 'second');
    await mkdir(path.join(firstRoot, 'alpha10'), {recursive: true});
    await mkdir(path.join(firstRoot, 'Alpha2'));
    await mkdir(path.join(firstRoot, '.hidden'));
    await mkdir(path.join(firstRoot, 'nested', 'ignored'), {recursive: true});
    await mkdir(path.join(secondRoot, 'Beta'), {recursive: true});
    await writeFile(path.join(firstRoot, 'README.md'), 'not a project');
    await symlink(path.join(firstRoot, 'Alpha2'), path.join(secondRoot, 'AlphaAlias'));

    const result = await discoverProjects(config([
      {path: firstRoot, label: 'first'},
      {path: secondRoot, label: 'second'},
    ]));

    expect(result.warnings).toEqual([]);
    expect(result.readableRootCount).toBe(2);
    expect(result.projects.map(project => project.name)).toEqual([
      'Alpha2',
      'alpha10',
      'Beta',
      'nested',
    ]);
    expect(result.projects.find(project => project.name === 'AlphaAlias')).toBeUndefined();
  });

  it('warns and continues when one root is unavailable', async () => {
    const directory = await makeTemporaryDirectory();
    const availableRoot = path.join(directory, 'available');
    await mkdir(path.join(availableRoot, 'project'), {recursive: true});

    const result = await discoverProjects(config([
      {path: path.join(directory, 'missing'), label: 'missing'},
      {path: availableRoot, label: 'available'},
    ]));

    expect(result.projects.map(project => project.name)).toEqual(['project']);
    expect(result.readableRootCount).toBe(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('Cannot read root "missing"');
  });

  it('skips paths that cannot be safely returned through the shell protocol', async () => {
    const directory = await makeTemporaryDirectory();
    const root = path.join(directory, 'root');
    await mkdir(path.join(root, 'bad\nname'), {recursive: true});

    const result = await discoverProjects(config([{path: root, label: 'root'}]));

    expect(result.projects).toEqual([]);
    expect(result.readableRootCount).toBe(1);
    expect(result.warnings[0]).toContain('unsupported newline or NUL');
  });
});

function config(roots: AppConfig['roots']): AppConfig {
  return {version: 1, roots};
}

async function makeTemporaryDirectory(): Promise<string> {
  const {mkdtemp} = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-discovery-'));
  temporaryDirectories.push(directory);
  return directory;
}
