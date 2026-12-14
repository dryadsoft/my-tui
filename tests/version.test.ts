import {mkdir, mkdtemp, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {afterEach, describe, expect, it} from 'vitest';
import {computeSourceVersion} from '../src/version.js';

const temporaryDirectories: string[] = [];
const fixtureFiles = [
  ['package.json', '{"version":"1.2.3"}\n'],
  ['package-lock.json', '{}\n'],
  ['tsconfig.json', '{}\n'],
  ['src/a.ts', 'export const a = 1;\n'],
  ['src/nested/z.tsx', 'export const z = <Text />;\n'],
] as const;

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(directory => rm(directory, {recursive: true, force: true})),
  );
});

describe('computeSourceVersion', () => {
  it('uses the package version and is independent of checkout path and file creation order', async () => {
    const first = await createCheckout(fixtureFiles);
    const second = await createCheckout([...fixtureFiles].reverse());
    const version = await computeSourceVersion(first);

    expect(version).toMatch(/^1\.2\.3\+src\.[\da-f]{12}$/u);
    expect(await computeSourceVersion(second)).toBe(version);
  });

  it.each(['src/nested/z.tsx', 'package.json', 'package-lock.json', 'tsconfig.json'])(
    'changes when bytes in %s change',
    async filename => {
      const root = await createCheckout(fixtureFiles);
      const oldVersion = await computeSourceVersion(root);

      await writeFile(new URL(filename, root), '\n', {flag: 'a'});
      expect(await computeSourceVersion(root)).not.toBe(oldVersion);
    },
  );

  it('hashes source filenames and ignores files outside the fingerprint inputs', async () => {
    const root = await createCheckout(fixtureFiles);
    const oldVersion = await computeSourceVersion(root);
    await writeFile(new URL('README.md', root), '# Different title\n');
    await writeFile(new URL('src/notes.txt', root), 'Different notes\n');
    expect(await computeSourceVersion(root)).toBe(oldVersion);

    await rename(new URL('src/a.ts', root), new URL('src/b.ts', root));
    expect(await computeSourceVersion(root)).not.toBe(oldVersion);
  });
});

async function createCheckout(files: ReadonlyArray<readonly [string, string]>): Promise<URL> {
  const directory = await mkdtemp(path.join(tmpdir(), 'pj-version-'));
  temporaryDirectories.push(directory);

  for (const [filename, contents] of files) {
    const target = path.join(directory, filename);
    await mkdir(path.dirname(target), {recursive: true});
    await writeFile(target, contents);
  }
  return pathToFileURL(directory + path.sep);
}
