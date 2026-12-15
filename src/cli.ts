#!/usr/bin/env node
import {homedir} from 'node:os';
import {runCli} from './commands.js';

// The shell captures stdout for cd. Ink draws on stderr, so check that
// terminal before the interactive modules load their color support.
if (process.stdin.isTTY && process.stderr.isTTY && process.env.FORCE_COLOR === undefined) {
  const depth = process.stderr.getColorDepth();
  process.env.FORCE_COLOR = depth >= 24 ? '3' : depth >= 8 ? '2' : depth >= 4 ? '1' : '0';
}

process.exitCode = await runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  home: homedir(),
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
});
