import {chmod, mkdir, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {afterEach, describe, expect, it} from 'vitest';
import {renderShellInit} from '../src/shell.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(directory =>
      rm(directory, {recursive: true, force: true}),
    ),
  );
});

const shells = ['bash', 'zsh'].filter(shell => spawnSync(shell, ['-c', 'exit 0']).status === 0);

describe.each(shells)('%s integration', shell => {
  function runShell(cwd: string, bin: string, target: string, script: string) {
    const flags = shell === 'zsh' ? ['-dfc'] : ['--noprofile', '--norc', '-c'];
    return spawnSync(shell, [...flags, script], {
      cwd,
      encoding: 'utf8',
      env: {
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        TARGET_PROJECT: target,
      },
    });
  }

  it('changes the current shell directory, including spaces and Korean text', async () => {
    const directory = await makeTemporaryDirectory();
    const target = path.join(directory, '한글 project');
    const bin = path.join(directory, 'bin');
    await mkdir(target);
    await mkdir(bin);
    await installFakeCli(bin, `#!/bin/sh
[ "$1" = _visit ] && exit 0
[ "$#" -eq 0 ] || exit 99
printf '%s\\n' "$TARGET_PROJECT"
`);

    const result = runShell(directory, bin, target, `${renderShellInit()}\npj\nprintf '%s\\n' "$PWD"`);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout.trim()).toBe(target);
  });

  it.each(['swp', '한글 project', '-'])('records a successful pj %s after changing directories', async query => {
    const directory = await makeTemporaryDirectory();
    const bin = path.join(directory, 'bin');
    const target = path.join(await realpath(directory), 'Project Name');
    await mkdir(bin);
    await mkdir(target);
    await installFakeCli(bin, `#!/bin/sh
if [ "$#" -eq 1 ] && [ "$1" = "${query}" ]; then
  printf '%s\\n' "$TARGET_PROJECT"
elif [ "$1" = _visit ]; then
  printf '%s\\n' "$PWD" "$2"
  exit 1
else
  exit 99
fi
`);

    const result = runShell(directory, bin, target, `${renderShellInit()}\npj "${query}"`);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`${target}\n${target}\n`);
  });

  it('does not record a failed directory change', async () => {
    const directory = await makeTemporaryDirectory();
    const bin = path.join(directory, 'bin');
    await mkdir(bin);
    await installFakeCli(bin, `#!/bin/sh
if [ "$#" -eq 0 ]; then
  printf '%s\\n' "$TARGET_PROJECT"
else
  echo unexpected-visit
fi
`);
    const result = runShell(directory, bin, path.join(directory, 'missing'), `${renderShellInit()}\npj`);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
  });

  it('does not move on cancel and propagates command failures', async () => {
    const directory = await makeTemporaryDirectory();
    const bin = path.join(directory, 'bin');
    await mkdir(bin);
    await installFakeCli(bin, '#!/bin/sh\nexit "${FAKE_STATUS:-0}"\n');

    const cancel = runShell(
      directory,
      bin,
      directory,
      `${renderShellInit()}\npj\nprintf '%s\\n' "$PWD:$?"`,
    );
    expect(cancel.stdout.trim()).toBe(`${await realpath(directory)}:0`);

    const interrupted = runShell(
      directory,
      bin,
      directory,
      `${renderShellInit()}\nFAKE_STATUS=130 pj\nprintf '%s\\n' $?`,
    );
    expect(interrupted.stdout.trim()).toBe('130');
  });

  it.each([
    ['scan', ['scan'], 0],
    ['scan "한글 project"', ['scan', '한글 project'], 0],
    ['add', ['add'], 0],
    ['add "한글 project" --label "Project label"', ['add', '한글 project', '--label', 'Project label'], 0],
    ['list', ['list'], 0],
    ['remove "한글 project"', ['remove', '한글 project'], 1],
    ['init bash', ['init', 'bash'], 0],
    ['--help', ['--help'], 0],
    ['-h', ['-h'], 0],
    ['--version', ['--version'], 0],
    ['-v', ['-v'], 0],
  ])('forwards pj %s directly to the binary', async (command, args, status) => {
    const directory = await makeTemporaryDirectory();
    const target = path.join(directory, '한글 project');
    const bin = path.join(directory, 'bin');
    await mkdir(target);
    await mkdir(bin);
    await installFakeCli(bin, `#!/bin/sh
printf '%s\\n' "$TARGET_PROJECT" "$@"
printf '%s\\n' 'command stderr' >&2
exit "$FAKE_STATUS"
`);

    const result = runShell(
      directory,
      bin,
      target,
      `${renderShellInit()}\nFAKE_STATUS=${status} pj ${command}\nprintf '%s\\n' "$PWD:$?"`,
    );

    expect(result.status).toBe(0);
    expect(result.stdout.trim().split('\n')).toEqual([
      target,
      ...args,
      `${await realpath(directory)}:${status}`,
    ]);
    expect(result.stderr).toBe('command stderr\n');
  });
});

async function installFakeCli(bin: string, script: string): Promise<void> {
  const executable = path.join(bin, 'pj');
  await writeFile(executable, script, 'utf8');
  await chmod(executable, 0o755);
}

async function makeTemporaryDirectory(): Promise<string> {
  const {mkdtemp} = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-shell-'));
  temporaryDirectories.push(directory);
  return directory;
}
