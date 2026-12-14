import {chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {scanProjects} from '../src/scan.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory =>
    rm(directory, {recursive: true, force: true}),
  ));
});

describe('scanProjects', () => {
  it('finds projects at the canonical root and below with one strongest kind per directory', async () => {
    const directory = await makeTemporaryDirectory();
    const workspace = path.join(directory, 'workspace');
    const alias = path.join(directory, 'alias');
    await mkdir(path.join(workspace, '.git'), {recursive: true});
    await writeFile(path.join(workspace, 'package.json'), '{}');
    await symlink(workspace, alias, 'dir');

    const go = await makeProject(workspace, 'Go', 'go.mod');
    const node2 = await makeProject(workspace, 'Node2', 'package.json', 'pyproject.toml');
    const node10 = await makeProject(workspace, 'Node10', 'package.json');
    const python = await makeProject(node2, 'Python', 'pyproject.toml', 'Cargo.toml');
    const rust = await makeProject(workspace, 'Rust', 'Cargo.toml', 'go.mod');
    const submodule = await makeProject(node10, 'Submodule', '.git', 'package.json');
    await writeFile(path.join(submodule, '.git'), 'gitdir: ../../.git/modules/submodule\n');

    await expect(scanProjects(alias)).resolves.toEqual({
      projects: [
        {name: 'Go', path: go, kind: 'Go'},
        {name: 'Node2', path: node2, kind: 'Node.js'},
        {name: 'Node10', path: node10, kind: 'Node.js'},
        {name: 'Python', path: python, kind: 'Python'},
        {name: 'Rust', path: rust, kind: 'Rust'},
        {name: 'Submodule', path: submodule, kind: 'Git'},
        {name: 'workspace', path: workspace, kind: 'Git'},
      ],
      skipped: 0,
    });
  });

  it('prunes hidden, dependency, build, unsafe, and symlink directories', async () => {
    const directory = await makeTemporaryDirectory();
    const workspace = path.join(directory, 'workspace');
    const project = await makeProject(workspace, 'project', 'package.json');
    await Promise.all([
      ...['.hidden', 'node_modules', 'dist', 'build', 'Pods', '.venv', 'vendor', 'target', 'bad\npath'].map(name =>
        makeProject(workspace, path.join(name, 'ignored'), 'package.json'),
      ),
      mkdir(path.join(workspace, 'not-a-project', 'package.json'), {recursive: true}),
      symlink(workspace, path.join(project, 'cycle'), 'dir'),
      symlink(project, path.join(workspace, 'duplicate'), 'dir'),
    ]);
    const external = await makeProject(directory, 'external', 'go.mod');
    await symlink(external, path.join(workspace, 'external'), 'dir');

    await expect(scanProjects(workspace)).resolves.toEqual({
      projects: [{name: 'project', path: project, kind: 'Node.js'}],
      skipped: 0,
    });
  });

  it('counts unreadable descendants, but rejects an unreadable root', async () => {
    if (process.getuid?.() === 0) {
      return;
    }

    const directory = await makeTemporaryDirectory();
    const blocked = await makeProject(directory, 'blocked', 'package.json');
    const readable = await makeProject(directory, 'readable', 'go.mod');
    await chmod(blocked, 0o000);
    try {
      await expect(scanProjects(directory)).resolves.toEqual({
        projects: [{name: 'readable', path: readable, kind: 'Go'}],
        skipped: 1,
      });
      await expect(scanProjects(blocked)).rejects.toThrow(/EACCES|EPERM/u);
    } finally {
      await chmod(blocked, 0o700);
    }
  });

  it('rejects missing, unsafe, and non-directory roots', async () => {
    const directory = await makeTemporaryDirectory();
    const file = path.join(directory, 'file');
    await writeFile(file, '');

    await expect(scanProjects(path.join(directory, 'missing'))).rejects.toThrow('ENOENT');
    await expect(scanProjects(`${directory}\n`)).rejects.toThrow('Invalid scan root path');
    await expect(scanProjects(file)).rejects.toThrow('Not a directory');
  });

  it('honors cancellation before and during a scan', async () => {
    const directory = await makeTemporaryDirectory();
    const controller = new AbortController();
    const reason = new Error('stop scan');
    const activeScan = scanProjects(directory, controller.signal);
    controller.abort(reason);

    await expect(activeScan).rejects.toBe(reason);
    await expect(scanProjects(directory, controller.signal)).rejects.toBe(reason);
  });
});

async function makeProject(parent: string, name: string, ...markers: string[]): Promise<string> {
  const directory = path.join(parent, name);
  await mkdir(directory, {recursive: true});
  await Promise.all(markers.map(marker => writeFile(path.join(directory, marker), '')));
  return directory;
}

async function makeTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-scan-'));
  temporaryDirectories.push(directory);
  return realpath(directory);
}
