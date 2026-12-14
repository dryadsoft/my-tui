import {writeFile} from 'node:fs/promises';
import {computeSourceVersion} from '../dist/version.js';

const root = new URL('../', import.meta.url);
const version = await computeSourceVersion(root);
await writeFile(new URL('dist/version.txt', root), `${version}\n`);
