import {mkdir, readFile, realpath, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {readConfig, setGroupColor} from '../src/config.js';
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

it.each(['bash', 'zsh'])('initializes pj for %s', async shell => {
  const context = createContext(await makeTemporaryDirectory());
  expect(await runCli(['init', shell], context.value)).toBe(0);
  expect(context.stdout.content).toContain('pj() {');
  expect(context.stderr.content).toBe('');
});

it.each(['--help', '-h'])('shows pj usage with %s', async option => {
  const context = createContext(await makeTemporaryDirectory());
  expect(await runCli([option], context.value)).toBe(0);
  expect(context.stdout.content).toMatch(/^pj \d+\.\d+\.\d+\+src\.[\da-f]{12}\n/u);
  expect(context.stdout.content).toContain('pj add [path] [--label <label>]');
  expect(context.stdout.content).toContain('--group <name>');
  expect(context.stdout.content).toContain('Ctrl+G Set group');
  expect(context.stdout.content).toContain('Ctrl+N Rename group');
  expect(context.stdout.content).toContain('Ctrl+R Reorder');
  expect(context.stdout.content).toContain('Ctrl+S Settings');
  expect(context.stdout.content).toContain('pj remove <path>');
  expect(context.stdout.content).toContain('pj [query...]');
  expect(context.stdout.content).not.toContain('my-tui projects');
  expect(context.stderr.content).toBe('');
});

it.each(['--version', '-v'])('prints the version with %s', async option => {
  const context = createContext(await makeTemporaryDirectory());
  expect(await runCli([option], context.value)).toBe(0);
  expect(context.stdout.content).toMatch(/^\d+\.\d+\.\d+\+src\.[\da-f]{12}\n$/u);
  expect(context.stderr.content).toBe('');
});

describe('project commands', () => {
  it.each(['add', 'scan'])('preserves the group title color after interactive %s', async command => {
    const directory = await makeTemporaryDirectory();
    const context = interactiveContext(directory);
    const configPath = path.join(directory, 'config', 'my-tui', 'config.json');
    const project = {path: path.join(directory, 'Example'), label: 'Example'};
    await mkdir(path.join(project.path, '.git'), {recursive: true});
    await setGroupColor(configPath, 'magenta');
    const status = await runCli([command], context.value, {
      runProjectManager: async () => ({
        exitCode: 0, saved: true, initialProjects: [], projects: [project],
      }),
    });
    expect(status).toBe(0);
    expect(await readConfig(configPath)).toEqual({version: 2, groupColor: 'magenta', projects: [project]});
  });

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
      ['add'],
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
      ['add'],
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
    expect(await runCli(['list'], context.value)).toBe(0);
    expect(context.stdout.content).toBe(`Selected\t${canonicalPath}\n`);
    expect(context.stdout.content).not.toContain('nested-child');
  });

  it('prints a registration hint on stdout for an empty list', async () => {
    const context = createContext(await makeTemporaryDirectory());

    expect(await runCli(['list'], context.value)).toBe(0);
    expect(context.stdout.content).toBe('No projects registered. Run: pj add\n');
    expect(context.stderr.content).toBe('');
  });

  it('assigns a group by path and retains the label and list output on reassignment', async () => {
    const directory = await makeTemporaryDirectory();
    const context = createContext(directory);
    const config = path.join(directory, 'config', 'my-tui', 'config.json');
    expect(await runCli(['add', '.', '--label', 'Demo', '--group', 'Web'], context.value)).toBe(0);
    expect(await runCli(['add', '.', '--group', '내 앱'], context.value)).toBe(0);
    const before = await readFile(config, 'utf8');
    const canonical = await realpath(directory);
    expect(JSON.parse(before).projects).toEqual([{path: canonical, label: 'Demo', group: '내 앱'}]);
    context.stdout.clear();
    expect(await runCli(['list'], context.value)).toBe(0);
    expect(context.stdout.content).toBe(`Demo\t${canonical}\n`);
    expect(await runCli(['add', '--group', 'Team'], context.value)).toBe(1);
    expect(context.stderr.content).toContain('`--group` requires a project path');
    expect(await runCli(['add', '.', '--group', '  '], context.value)).toBe(1);
    expect(await readFile(config, 'utf8')).toBe(before);
  });

  it.each([
    {args: ['scan', 'one', 'two'], usage: 'pj scan [path]'},
    {args: ['add', 'one', 'two'], usage: 'pj add [path] [--label <label>] [--group <name>]'},
    {args: ['remove'], usage: 'pj remove <path>'},
    {args: ['list', 'extra'], usage: 'pj list'},
  ])('names the pj command in usage errors for $args', async ({args, usage}) => {
    const context = createContext(await makeTemporaryDirectory());
    expect(await runCli(args, context.value)).toBe(1);
    expect(context.stdout.content).toBe('');
    expect(context.stderr.content).toContain(`Usage: ${usage}\n`);
  });
});

describe('pj scan', () => {
  it('scans the working directory and saves only after review', async () => {
    const directory = await makeTemporaryDirectory();
    const context = interactiveContext(directory);
    const project = path.join(directory, 'nested', 'Example');
    await mkdir(path.join(project, '.git'), {recursive: true});
    const canonical = await realpath(project);
    const config = path.join(directory, 'config', 'my-tui', 'config.json');
    const status = await runCli(['scan'], context.value, {
      runProjectManager: async (_, __, ___, options) => {
        expect(options?.scanResults).toEqual([{name: 'Example', path: canonical, kind: 'Git'}]);
        await expect(readFile(config)).rejects.toMatchObject({code: 'ENOENT'});
        return {
          exitCode: 0, saved: true, initialProjects: [],
          projects: [{path: canonical, label: 'Example'}],
        };
      },
    });
    expect(status).toBe(0);
    expect(context.stdout.content).toContain('Added 1, removed 0, total 1.');
    expect(JSON.parse(await readFile(config, 'utf8')).projects).toEqual([
      {path: canonical, label: 'Example'},
    ]);
  });

  it('restricts discovery to the supplied path and leaves existing data alone on cancel', async () => {
    const directory = await makeTemporaryDirectory();
    const context = interactiveContext(directory);
    await mkdir(path.join(directory, '.git'));
    await mkdir(path.join(directory, 'my folder', '.git'), {recursive: true});
    await runCli(['add', '.', '--label', 'Keep'], context.value);
    const config = path.join(directory, 'config', 'my-tui', 'config.json');
    const before = await readFile(config, 'utf8');
    context.stdout.clear();
    const status = await runCli(['scan', '~/my folder'], context.value, {
      runProjectManager: async ({projects}, _, __, options) => {
        expect(options?.scanResults?.map(item => item.name)).toEqual(['my folder']);
        return {exitCode: 0, saved: false, initialProjects: projects, projects: []};
      },
    });
    expect(status).toBe(0);
    expect(context.stdout.content).toBe('');
    expect(await readFile(config, 'utf8')).toBe(before);
  });

  it('handles empty, missing and noninteractive roots without writing a config', async () => {
    const directory = await makeTemporaryDirectory();
    const context = interactiveContext(directory);
    expect(await runCli(['scan'], context.value)).toBe(0);
    expect(context.stderr.content).toContain('No projects found');
    expect(await runCli(['scan', 'missing'], context.value)).toBe(1);
    expect(context.stderr.content).toContain('Directory does not exist');
    context.value.stderr.isTTY = false;
    expect(await runCli(['scan'], context.value)).toBe(1);
    expect(context.stderr.content).toContain('interactive TTY');
    expect(context.stdout.content).toBe('');
    await expect(readFile(path.join(directory, 'config', 'my-tui', 'config.json')))
      .rejects.toMatchObject({code: 'ENOENT'});
  });
});

describe('project selection', () => {
  it('prints the first-run hint on stderr without writing a path', async () => {
    const context = createContext(await makeTemporaryDirectory());

    expect(await runCli([], context.value)).toBe(1);
    expect(context.stdout.content).toBe('');
    expect(context.stderr.content).toBe('No projects registered. Run: pj add\n');
  });

  it.each(['roots list', 'projects list', 'select alpha'])('treats %s as a query', async label => {
    const directory = await makeTemporaryDirectory();
    const projectPath = path.join(directory, 'sample');
    await mkdir(projectPath);
    const context = createContext(directory);
    expect(await runCli(['add', projectPath, '--label', label], context.value)).toBe(0);
    context.stdout.clear();

    expect(await runCli(label.split(' '), context.value)).toBe(0);
    expect(context.stdout.content).toBe(`${await realpath(projectPath)}\n`);
    expect(context.stderr.content).toBe('');
  });

  it('emits only the unique initial match on stdout without a TTY', async () => {
    const directory = await makeTemporaryDirectory();
    const projectPath = path.join(directory, 'two-words');
    await mkdir(projectPath);
    const context = createContext(directory);
    expect(await runCli(['add', projectPath, '--label', 'Alpha Team'], context.value)).toBe(0);
    context.stdout.clear();

    expect(await runCli(['alpha', 'team'], context.value)).toBe(0);
    expect(context.stdout.content).toBe(`${await realpath(projectPath)}\n`);
    expect(context.stderr.content).toBe('');
  });

  it('requires an interactive selector for zero matches and for an ambiguous exact match', async () => {
    const directory = await makeTemporaryDirectory();
    const exact = path.join(directory, 'exact');
    const prefix = path.join(directory, 'prefix');
    await mkdir(exact);
    await mkdir(prefix);
    const context = createContext(directory);
    expect(await runCli(['add', exact, '--label', 'Alpha'], context.value)).toBe(0);
    expect(await runCli(['add', prefix, '--label', 'Alpha Team'], context.value)).toBe(0);

    for (const args of [[], ['unknown'], ['Alpha'], ['  ']]) {
      context.stdout.clear();
      context.stderr.clear();
      expect(await runCli(args, context.value)).toBe(1);
      expect(context.stdout.content).toBe('');
      expect(context.stderr.content).toContain('Project selection requires an interactive TTY.');
    }
  });

  it('returns the previous visited project and keeps visit recording silent', async () => {
    const directory = await makeTemporaryDirectory();
    const context = createContext(directory);
    const root = await realpath(directory);
    for (const name of ['first', 'second']) {
      const target = path.join(root, name);
      await mkdir(target);
      expect(await runCli(['add', target], context.value)).toBe(0);
      context.stdout.clear();
      context.value.cwd = target;
      expect(await runCli(['_visit', target], context.value)).toBe(0);
      expect(context.stdout.content).toBe('');
    }
    expect(await runCli(['-'], context.value)).toBe(0);
    expect(context.stdout.content).toBe(`${path.join(root, 'first')}\n`);
    expect(context.stderr.content).toBe('');
  });

  it('reports a missing previous project without opening a selector', async () => {
    const directory = await makeTemporaryDirectory();
    const projectPath = path.join(directory, 'first');
    await mkdir(projectPath);
    const context = createContext(directory);
    expect(await runCli(['add', projectPath], context.value)).toBe(0);
    context.stdout.clear();

    expect(await runCli(['-'], context.value)).toBe(1);
    expect(context.stdout.content).toBe('');
    expect(context.stderr.content).toContain('No previous project is available.');
  });
});

function interactiveContext(directory: string) {
  const context = createContext(directory);
  context.value.stdin = {isTTY: true} as NodeJS.ReadStream;
  context.value.stderr.isTTY = true;
  return context;
}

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
