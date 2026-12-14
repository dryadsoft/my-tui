import {mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {orderByRecent, previousProject, recordVisit} from '../src/recent.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory =>
    rm(directory, {recursive: true, force: true}),
  ));
});

describe('recent projects', () => {
  it('orders visited projects first and preserves the input order of unvisited projects', async () => {
    const {directory, configPath} = await makeTemporaryConfig();
    const delta = {name: 'Delta', path: path.join(directory, 'Delta')};
    const alpha = {name: 'Alpha', path: path.join(directory, 'Alpha')};
    const charlie = {name: 'Charlie', path: path.join(directory, 'Charlie')};
    const bravo = {name: 'Bravo', path: path.join(directory, 'Bravo')};
    const projects = [delta, alpha, charlie, bravo];
    await writeFile(configPath, '{}\n');

    await expect(orderByRecent(projects, configPath)).resolves.toEqual(projects);
    await recordVisit(charlie.path, configPath);
    await recordVisit(alpha.path, configPath);
    await recordVisit(path.join(directory, 'removed'), configPath);

    await expect(orderByRecent(projects, configPath)).resolves.toEqual([alpha, charlie, delta, bravo]);
    expect(projects).toEqual([delta, alpha, charlie, bravo]);
    await expect(readFile(configPath, 'utf8')).resolves.toBe('{}\n');
  });

  it('ignores corrupt history and replaces it on the next recorded visit', async () => {
    const {directory, configPath, historyPath} = await makeTemporaryConfig();
    const alpha = {name: 'Alpha', path: path.join(directory, 'Alpha')};
    const bravo = {name: 'Bravo', path: path.join(directory, 'Bravo')};

    await writeFile(historyPath, '{broken');
    await expect(orderByRecent([alpha, bravo], configPath)).resolves.toEqual([alpha, bravo]);
    await expect(previousProject([alpha, bravo], configPath, alpha.path)).resolves.toBeUndefined();

    await recordVisit(bravo.path, configPath);
    await expect(orderByRecent([alpha, bravo], configPath)).resolves.toEqual([bravo, alpha]);
  });

  it('keeps selection available when the history path cannot be read as a file', async () => {
    const {directory, configPath, historyPath} = await makeTemporaryConfig();
    const projects = [{name: 'Alpha', path: path.join(directory, 'Alpha')}];
    await mkdir(historyPath);

    await expect(orderByRecent(projects, configPath)).resolves.toEqual(projects);
    await expect(previousProject(projects, configPath, directory)).resolves.toBeUndefined();
  });

  it('deduplicates and bounds history, including overlapping calls', async () => {
    const {directory, configPath, historyPath} = await makeTemporaryConfig();
    const visits = Array.from({length: 101}, (_, index) => path.join(directory, `Project ${index}`));
    const first = path.join(directory, 'Project 0');
    const last = path.join(directory, 'Project 100');
    await writeFile(historyPath, JSON.stringify(['relative', 42, ...visits, first]));

    await Promise.all([recordVisit(last, configPath), recordVisit(first, configPath)]);

    const history = JSON.parse(await readFile(historyPath, 'utf8'));
    expect(history).toEqual([first, last, ...visits.slice(1, 99)]);
  });

  it('finds the latest visited project other than the current directory', async () => {
    const {directory, configPath} = await makeTemporaryConfig();
    const current = {name: 'Current', path: path.join(directory, 'Current')};
    const previous = {name: 'Previous', path: path.join(directory, 'Previous')};
    const unvisited = {name: 'Unvisited', path: path.join(directory, 'Unvisited')};
    const alias = path.join(directory, 'alias');

    await Promise.all([mkdir(current.path), mkdir(previous.path), mkdir(unvisited.path)]);
    await symlink(current.path, alias, 'dir');
    await recordVisit(previous.path, configPath);
    await recordVisit(path.join(directory, 'removed'), configPath);
    await recordVisit(current.path, configPath);

    await expect(previousProject([current, unvisited, previous], configPath, alias)).resolves.toEqual(previous);
    await expect(previousProject([current, unvisited], configPath, alias)).resolves.toBeUndefined();
  });
});

async function makeTemporaryConfig() {
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-recent-'));
  temporaryDirectories.push(directory);
  return {
    directory,
    configPath: path.join(directory, 'config.json'),
    historyPath: path.join(directory, 'recent.json'),
  };
}
