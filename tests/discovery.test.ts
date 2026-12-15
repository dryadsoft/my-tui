import {mkdir, rm, writeFile} from 'node:fs/promises';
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
  it('returns each configured directory with its group and order without reading children', async () => {
    const directory = await makeTemporaryDirectory();
    const alpha = path.join(directory, 'Alpha');
    const beta = path.join(directory, 'Beta');
    await mkdir(path.join(alpha, 'nested', 'ignored'), {recursive: true});
    await mkdir(path.join(beta, 'another-child'), {recursive: true});

    const result = await discoverProjects(config([
      {path: beta, label: 'Beta Project', group: 'Tools', order: 0},
      {path: alpha, label: 'Alpha Project'},
    ]));

    expect(result.warnings).toEqual([]);
    expect(result.readableProjectCount).toBe(2);
    expect(result.projects).toEqual([
      {name: 'Alpha Project', path: alpha},
      {name: 'Beta Project', path: beta, group: 'Tools', order: 0},
    ]);
    expect(result.projects.some(project => project.path.includes('nested'))).toBe(false);
  });

  it('warns and continues when one configured project is unavailable', async () => {
    const directory = await makeTemporaryDirectory();
    const available = path.join(directory, 'available');
    await mkdir(available);

    const result = await discoverProjects(config([
      {path: path.join(directory, 'missing'), label: 'missing'},
      {path: available, label: 'available'},
    ]));

    expect(result.projects).toEqual([{name: 'available', path: available}]);
    expect(result.readableProjectCount).toBe(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('Cannot read project "missing"');
  });

  it('rejects configured files and deduplicates canonical directories', async () => {
    const directory = await makeTemporaryDirectory();
    const project = path.join(directory, 'project');
    const file = path.join(directory, 'README.md');
    await mkdir(project);
    await writeFile(file, 'not a directory');

    const result = await discoverProjects(config([
      {path: project, label: 'First'},
      {path: project, label: 'Duplicate'},
      {path: file, label: 'File'},
    ]));

    expect(result.projects).toEqual([{name: 'First', path: project}]);
    expect(result.readableProjectCount).toBe(1);
    expect(result.warnings[0]).toContain('Configured project is not a directory');
  });
});

function config(projects: AppConfig['projects']): AppConfig {
  return {version: 2, projects};
}

async function makeTemporaryDirectory(): Promise<string> {
  const {mkdtemp} = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-discovery-'));
  temporaryDirectories.push(directory);
  return directory;
}
