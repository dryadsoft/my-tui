import {mkdir, readFile, realpath, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {
  runCli,
  type CliContext,
  type CliDependencies,
} from '../src/commands.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(directory =>
      rm(directory, {recursive: true, force: true}),
    ),
  );
});

describe('project commands', () => {
  it('opens the multi-select manager when add has no path and writes one batch result', async () => {
    const directory = await makeTemporaryDirectory();
    const first = path.join(directory, 'first');
    const second = path.join(directory, 'second');
    await mkdir(first);
    await mkdir(second);
    const context = createContext(directory);
    const runProjectManager: CliDependencies['runProjectManager'] = async () => ({
      exitCode: 0,
      saved: true,
      initialProjects: [],
      projects: [
        {path: first, label: 'first'},
        {path: second, label: 'second'},
      ],
    });

    expect(await runCli(
      ['projects', 'add'],
      context.value,
      {runProjectManager},
    )).toBe(0);

    const configPath = path.join(directory, 'config', 'my-tui', 'config.json');
    expect(JSON.parse(await readFile(configPath, 'utf8'))).toEqual({
      version: 2,
      projects: [
        {path: first, label: 'first'},
        {path: second, label: 'second'},
      ],
    });
    expect(context.stdout.content).toContain('Added 2, removed 0, total 2.');
  });

  it('does not write config when the multi-select manager is canceled', async () => {
    const directory = await makeTemporaryDirectory();
    const context = createContext(directory);
    const runProjectManager: CliDependencies['runProjectManager'] = async () => ({
      exitCode: 0,
      saved: false,
      initialProjects: [],
      projects: [],
    });

    expect(await runCli(
      ['projects', 'add'],
      context.value,
      {runProjectManager},
    )).toBe(0);
    await expect(readFile(
      path.join(directory, 'config', 'my-tui', 'config.json'),
      'utf8',
    )).rejects.toMatchObject({code: 'ENOENT'});
  });

  it('adds and lists the selected folder itself as a project', async () => {
    const directory = await makeTemporaryDirectory();
    const projectPath = path.join(directory, 'Selected Project');
    await mkdir(path.join(projectPath, 'nested-child'), {recursive: true});
    const context = createContext(directory);

    expect(await runCli([
      'projects',
      'add',
      projectPath,
      '--label',
      'Selected',
    ], context.value)).toBe(0);

    const canonicalPath = await realpath(projectPath);
    const configPath = path.join(directory, 'config', 'my-tui', 'config.json');
    expect(JSON.parse(await readFile(configPath, 'utf8'))).toEqual({
      version: 2,
      projects: [{path: canonicalPath, label: 'Selected'}],
    });

    context.stdout.clear();
    expect(await runCli(['projects', 'list'], context.value)).toBe(0);
    expect(context.stdout.content).toBe(`Selected\t${canonicalPath}\n`);
    expect(context.stdout.content).not.toContain('nested-child');
  });

  it('keeps roots as a deprecated compatibility alias', async () => {
    const directory = await makeTemporaryDirectory();
    const projectPath = path.join(directory, 'legacy-command');
    await mkdir(projectPath);
    const context = createContext(directory);

    expect(await runCli(['roots', 'add', projectPath], context.value)).toBe(0);
    expect(context.stderr.content).toContain('`my-tui roots` is deprecated');

    context.stdout.clear();
    context.stderr.clear();
    expect(await runCli(['roots', 'list'], context.value)).toBe(0);
    expect(context.stdout.content).toContain('legacy-command');
    expect(context.stderr.content).toContain('`my-tui roots` is deprecated');
  });
});

function createContext(directory: string): {
  value: CliContext;
  stdout: CaptureStream;
  stderr: CaptureStream;
} {
  const stdout = new CaptureStream();
  const stderr = new CaptureStream();
  return {
    value: {
      cwd: directory,
      env: {XDG_CONFIG_HOME: path.join(directory, 'config')},
      home: directory,
      stdin: process.stdin,
      stdout: stdout as unknown as NodeJS.WriteStream,
      stderr: stderr as unknown as NodeJS.WriteStream,
    },
    stdout,
    stderr,
  };
}

class CaptureStream {
  content = '';

  write(chunk: string | Uint8Array): boolean {
    this.content += chunk.toString();
    return true;
  }

  clear(): void {
    this.content = '';
  }
}

async function makeTemporaryDirectory(): Promise<string> {
  const {mkdtemp} = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-commands-'));
  temporaryDirectories.push(directory);
  return directory;
}
