import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export async function readVersion(): Promise<string> {
  if (import.meta.url.endsWith('.ts')) {
    return computeSourceVersion(new URL('../', import.meta.url));
  }
  return (await readFile(new URL('./version.txt', import.meta.url), 'utf8')).trim();
}

export async function computeSourceVersion(root: URL): Promise<string> {
  const directory = fileURLToPath(root);
  const packageJson = await readFile(path.join(directory, 'package.json'));
  const {version} = JSON.parse(packageJson.toString('utf8')) as {version: string};
  const sourceFiles = await listSourceFiles(directory, 'src');
  const filenames = ['package.json', 'package-lock.json', 'tsconfig.json', ...sourceFiles].sort();
  const hash = createHash('sha256');
  for (const filename of filenames) {
    const contents = filename === 'package.json'
      ? packageJson
      : await readFile(path.join(directory, filename));
    // Frame each file with its name and byte length before adding its contents.
    hash.update(`${filename}\0${contents.length}\0`).update(contents);
  }
  return `${version}+src.${hash.digest('hex').slice(0, 12)}`;
}

async function listSourceFiles(root: string, relativeDirectory: string): Promise<string[]> {
  const filenames: string[] = [];
  const entries = await readdir(path.join(root, relativeDirectory), {withFileTypes: true});
  for (const entry of entries) {
    const relativePath = path.posix.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      filenames.push(...await listSourceFiles(root, relativePath));
    } else if (entry.isFile() && /\.tsx?$/u.test(entry.name)) {
      filenames.push(relativePath);
    }
  }
  return filenames;
}
