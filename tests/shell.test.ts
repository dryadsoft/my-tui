import {chmod, mkdir, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {afterEach, describe, expect, it} from 'vitest';
import {renderZshInit} from '../src/shell.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(directory =>
      rm(directory, {recursive: true, force: true}),
    ),
  );
});

describe('zsh integration', () => {
  it('changes the current shell directory, including spaces and Korean text', async () => {
    const directory = await makeTemporaryDirectory();
    const target = path.join(directory, '한글 project');
    const bin = path.join(directory, 'bin');
    await mkdir(target);
    await mkdir(bin);
    await installFakeCli(bin, `#!/bin/sh
[ "$1" = _visit ] && exit 0
[ "$#" -eq 1 ] && [ "$1" = select ] || exit 99
printf '%s\\n' "$TARGET_PROJECT"
`);

    const result = runZsh(directory, bin, target, `${renderZshInit()}\npj\nprint -r -- "$PWD"`);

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
if [ "$1" = select ] && [ "$#" -eq 2 ] && [ "$2" = "${query}" ]; then
  printf '%s\\n' "$TARGET_PROJECT"
elif [ "$1" = _visit ]; then
  printf '%s\\n' "$PWD" "$2"
  exit 1
else
  exit 99
fi
`);

    const result = runZsh(directory, bin, target, `${renderZshInit()}\npj "${query}"`);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`${target}\n${target}\n`);
  });

  it('does not record a failed directory change', async () => {
    const directory = await makeTemporaryDirectory();
    const bin = path.join(directory, 'bin');
    await mkdir(bin);
    await installFakeCli(bin, `#!/bin/sh
if [ "$1" = select ]; then
  printf '%s\\n' "$TARGET_PROJECT"
else
  echo unexpected-visit
fi
`);
    const result = runZsh(directory, bin, path.join(directory, 'missing'), `${renderZshInit()}\npj`);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
  });

  it('does not move on cancel and propagates command failures', async () => {
    const directory = await makeTemporaryDirectory();
    const bin = path.join(directory, 'bin');
    await mkdir(bin);
    await installFakeCli(bin, '#!/bin/sh\nexit "${FAKE_STATUS:-0}"\n');

    const cancel = runZsh(
      directory,
      bin,
      directory,
      `${renderZshInit()}\npj\nprint -r -- "$PWD:$?"`,
    );
    expect(cancel.stdout.trim()).toBe(`${await realpath(directory)}:0`);

    const interrupted = runZsh(
      directory,
      bin,
      directory,
      `${renderZshInit()}\nFAKE_STATUS=130 pj\nprint -r -- $?`,
    );
    expect(interrupted.stdout.trim()).toBe('130');
  });

  it.each([
    ['add', ['add'], 0],
    ['add "한글 project" --label "Project label"', ['add', '한글 project', '--label', 'Project label'], 0],
    ['list', ['list'], 0],
    ['remove "한글 project"', ['remove', '한글 project'], 1],
  ])('forwards pj %s directly to project management', async (command, args, status) => {
    const directory = await makeTemporaryDirectory();
    const target = path.join(directory, '한글 project');
    const bin = path.join(directory, 'bin');
    await mkdir(target);
    await mkdir(bin);
    await installFakeCli(bin, `#!/bin/sh
printf '%s\\n' "$TARGET_PROJECT" "$@"
printf '%s\\n' 'project command stderr' >&2
exit "$FAKE_STATUS"
`);

    const result = runZsh(
      directory,
      bin,
      target,
      `${renderZshInit()}\nFAKE_STATUS=${status} pj ${command}\nprint -r -- "$PWD:$?"`,
    );

    expect(result.status).toBe(0);
    expect(result.stdout.trim().split('\n')).toEqual([
      target,
      'projects',
      ...args,
      `${await realpath(directory)}:${status}`,
    ]);
    expect(result.stderr).toBe('project command stderr\n');
  });
});

async function installFakeCli(bin: string, script: string): Promise<void> {
  const executable = path.join(bin, 'my-tui');
  await writeFile(executable, script, 'utf8');
  await chmod(executable, 0o755);
}

function runZsh(
  cwd: string,
  bin: string,
  target: string,
  script: string,
): {status: number | null; stdout: string; stderr: string} {
  return spawnSync('/bin/zsh', ['-dfc', script], {
    cwd,
    encoding: 'utf8',
    env: {
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      TARGET_PROJECT: target,
    },
  });
}

async function makeTemporaryDirectory(): Promise<string> {
  const {mkdtemp} = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(tmpdir(), 'my-tui-shell-'));
  temporaryDirectories.push(directory);
  return directory;
}
