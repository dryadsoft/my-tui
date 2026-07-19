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
    await installFakeCli(bin, '#!/bin/sh\nprintf \'%s\\n\' "$TARGET_PROJECT"\n');

    const result = runZsh(directory, bin, target, `${renderZshInit()}\npj\nprint -r -- "$PWD"`);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout.trim()).toBe(target);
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
