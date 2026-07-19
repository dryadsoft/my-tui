import {parseArgs} from 'node:util';
import {addRoot, getConfigPath, readConfig, removeRoot, writeConfig} from './config.js';
import {discoverProjects} from './discovery.js';
import {runSelector} from './selector.js';
import {renderZshInit} from './shell.js';

const VERSION = '0.1.0';

export interface CliContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  home: string;
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WriteStream;
  stderr: NodeJS.WriteStream;
}

export async function runCli(argv: string[], context: CliContext): Promise<number> {
  try {
    if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
      context.stdout.write(helpText());
      return 0;
    }
    if (argv[0] === '--version' || argv[0] === '-v') {
      context.stdout.write(`${VERSION}\n`);
      return 0;
    }

    const [command, ...args] = argv;
    switch (command) {
      case 'roots':
        return await runRoots(args, context);
      case 'select':
        return await runSelect(context);
      case 'init':
        if (args.length === 1 && args[0] === 'zsh') {
          context.stdout.write(`${renderZshInit()}\n`);
          return 0;
        }
        throw new Error('Usage: my-tui init zsh');
      default:
        throw new Error(`Unknown command: ${command ?? ''}`);
    }
  } catch (error) {
    context.stderr.write(`Error: ${errorMessage(error)}\n`);
    return 1;
  }
}

async function runRoots(args: string[], context: CliContext): Promise<number> {
  const [action, ...actionArgs] = args;
  const configPath = getConfigPath(context.env, context.home);
  const config = await readConfig(configPath);

  switch (action) {
    case 'add': {
      const parsed = parseArgs({
        args: actionArgs,
        options: {label: {type: 'string'}},
        allowPositionals: true,
        strict: true,
      });
      if (parsed.positionals.length !== 1) {
        throw new Error('Usage: my-tui roots add <path> [--label <label>]');
      }
      const result = await addRoot(config, parsed.positionals[0]!, parsed.values.label, {
        cwd: context.cwd,
        home: context.home,
      });
      await writeConfig(configPath, result.config);
      context.stdout.write(
        `${result.updated ? 'Saved' : 'Already registered'}: ${result.root.label} (${result.root.path})\n`,
      );
      return 0;
    }
    case 'remove': {
      if (actionArgs.length !== 1) {
        throw new Error('Usage: my-tui roots remove <path>');
      }
      const result = await removeRoot(config, actionArgs[0]!, {
        cwd: context.cwd,
        home: context.home,
      });
      if (!result.removed) {
        throw new Error(`Root is not registered: ${actionArgs[0]}`);
      }
      await writeConfig(configPath, result.config);
      context.stdout.write(`Removed: ${result.removed.label} (${result.removed.path})\n`);
      return 0;
    }
    case 'list':
      if (actionArgs.length !== 0) {
        throw new Error('Usage: my-tui roots list');
      }
      if (!config.roots.length) {
        context.stdout.write('No project roots configured.\n');
        return 0;
      }
      for (const root of config.roots) {
        context.stdout.write(`${root.label}\t${root.path}\n`);
      }
      return 0;
    default:
      throw new Error('Usage: my-tui roots add|remove|list');
  }
}

async function runSelect(context: CliContext): Promise<number> {
  const configPath = getConfigPath(context.env, context.home);
  const config = await readConfig(configPath);
  if (!config.roots.length) {
    throw new Error('No project roots configured. Run: my-tui roots add <path>');
  }

  const {projects, warnings, readableRootCount} = await discoverProjects(config);
  for (const warning of warnings) {
    context.stderr.write(`Warning: ${warning}\n`);
  }

  if (readableRootCount === 0) {
    throw new Error('No configured project roots are readable.');
  }

  return runSelector(projects, {
    stdin: context.stdin,
    stdout: context.stdout,
    stderr: context.stderr,
  });
}

function helpText(): string {
  return `my-tui ${VERSION}

Usage:
  my-tui roots add <path> [--label <label>]
  my-tui roots remove <path>
  my-tui roots list
  my-tui select
  my-tui init zsh
  my-tui --help
  my-tui --version
`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
