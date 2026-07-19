import {mkdir, rm, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {
  diffProjectSelections,
  findCommonParent,
  listDirectories,
  normalizeProjectEntries,
  resolveInitialBrowsePath,
} from '../src/browser.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(directory =>
      rm(directory, {recursive: true, force: true}),
    ),
  );
});

describe('folder browser', () => {
  it('finds the common parent of registered project parent folders', () => {
    expect(findCommonParent([
      '/workspace/reactnative',
      '/workspace/reactnative',
      '/workspace/server',
    ])).toBe('/workspace');
  });

  it('starts from the registered projects common parent or falls back to cwd', async () => {
    const directory = await makeTemporaryDirectory();
    const workspace = path.join(directory, 'workspace');
    const first = path.join(workspace, 'first');
    const second = path.join(workspace, 'second');
    await mkdir(first, {recursive: true});
    await mkdir(second);

    await expect(resolveInitialBrowsePath([
      {path: first, label: 'first'},
      {path: second, label: 'second'},
    ], directory)).resolves.toBe(await realPath(workspace));
    await expect(resolveInitialBrowsePath([], directory)).resolves.toBe(
      await realPath(directory),
    );
  });

  it('lists direct visible folders, supports directory symlinks, and deduplicates targets', async () => {
    const directory = await makeTemporaryDirectory();
    const alpha = path.join(directory, 'Alpha');
    await mkdir(path.join(alpha, 'nested'), {recursive: true});
    await mkdir(path.join(directory, '.hidden'));
    await symlink(alpha, path.join(directory, 'AlphaAlias'));

    const result = await listDirectories(directory);

    expect(result).toHaveLength(1);
    expect(result[0]?.path).toBe(await realPath(alpha));
    expect(result.some(item => item.name === 'nested')).toBe(false);
    expect(result.some(item => item.name === '.hidden')).toBe(false);
  });

  it('keeps missing configured projects removable and calculates selection changes', async () => {
    const directory = await makeTemporaryDirectory();
    const existing = path.join(directory, 'existing');
    const missing = path.join(directory, 'missing');
    await mkdir(existing);

    const normalized = await normalizeProjectEntries([
      {path: existing, label: 'existing'},
      {path: missing, label: 'missing'},
    ]);
    expect(normalized[1]).toEqual({path: missing, label: 'missing'});
    expect(diffProjectSelections(normalized, [normalized[0]!])).toEqual({
      added: 0,
      removed: 1,
    });
  });
});

async function realPath(value: string): Promise<string> {
  const {realpath} = await import('node:fs/promises');
  return realpath(value);
}

async function makeTemporaryDirectory(): Promise<string> {
  const {mkdtemp} = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-browser-'));
  temporaryDirectories.push(directory);
  return directory;
}
