import {parseArgs} from 'node:util';
import {diffProjectSelections} from './browser.js';
import {addProject, getConfigPath, readConfig, removeProject, writeConfig} from './config.js';
import {discoverProjects} from './discovery.js';
import type {runProjectManager} from './project-manager-runner.js';
import {orderByRecent, previousProject, recordVisit} from './recent.js';
import {filterProjects} from './search.js';
import {renderShellInit} from './shell.js';

const VERSION = '0.3.1';

export interface CliContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  home: string;
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WriteStream;
  stderr: NodeJS.WriteStream;
}

export interface CliDependencies {
  runProjectManager: typeof runProjectManager;
}

export async function runCli(
  argv: string[],
  context: CliContext,
  dependencies?: CliDependencies,
): Promise<number> {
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
      case '_visit': {
        const [target] = args;
        if (!target || args.length !== 1) {
          throw new Error('Expected one project path.');
        }
        await recordVisit(target, getConfigPath(context.env, context.home));
        return 0;
      }
      case 'projects':
        return await runProjects(args, context, dependencies);
      case 'roots':
        context.stderr.write(
          'Warning: `my-tui roots` is deprecated; use `my-tui projects`.\n',
        );
        return await runProjects(args, context, dependencies);
      case 'select':
        return await runSelect(args, context);
      case 'init':
        if (args.length === 1 && (args[0] === 'zsh' || args[0] === 'bash')) {
          context.stdout.write(`${renderShellInit()}\n`);
          return 0;
        }
        throw new Error('Usage: my-tui init <zsh|bash>');
      default:
        throw new Error(`Unknown command: ${command ?? ''}`);
    }
  } catch (error) {
    context.stderr.write(`Error: ${errorMessage(error)}\n`);
    return 1;
  }
}

async function runProjects(
  args: string[],
  context: CliContext,
  dependencies?: CliDependencies,
): Promise<number> {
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
      if (parsed.positionals.length === 0) {
        if (parsed.values.label) {
          throw new Error('`--label` requires a project path.');
        }
        const runManager = dependencies?.runProjectManager
          ?? (await import('./project-manager-runner.js')).runProjectManager;
        const result = await runManager(config, context.cwd, {
          stdin: context.stdin,
          stdout: context.stdout,
          stderr: context.stderr,
        });
        if (result.exitCode !== 0 || !result.saved) {
          return result.exitCode;
        }
        const diff = diffProjectSelections(result.initialProjects, result.projects);
        await writeConfig(configPath, {version: 2, projects: result.projects});
        context.stdout.write(
          `Added ${diff.added}, removed ${diff.removed}, total ${result.projects.length}.\n`,
        );
        return 0;
      }
      if (parsed.positionals.length !== 1) {
        throw new Error('Usage: my-tui projects add [path] [--label <label>]');
      }
      const result = await addProject(config, parsed.positionals[0]!, parsed.values.label, {
        cwd: context.cwd,
        home: context.home,
      });
      await writeConfig(configPath, result.config);
      context.stdout.write(
        `${result.updated ? 'Saved' : 'Already registered'}: ${result.project.label} (${result.project.path})\n`,
      );
      return 0;
    }
    case 'remove': {
      if (actionArgs.length !== 1) {
        throw new Error('Usage: my-tui projects remove <path>');
      }
      const result = await removeProject(config, actionArgs[0]!, {
        cwd: context.cwd,
        home: context.home,
      });
      if (!result.removed) {
        throw new Error(`Project is not registered: ${actionArgs[0]}`);
      }
      await writeConfig(configPath, result.config);
      context.stdout.write(`Removed: ${result.removed.label} (${result.removed.path})\n`);
      return 0;
    }
    case 'list':
      if (actionArgs.length !== 0) {
        throw new Error('Usage: my-tui projects list');
      }
      if (!config.projects.length) {
        context.stdout.write('No projects configured.\n');
        return 0;
      }
      for (const project of config.projects) {
        context.stdout.write(`${project.label}\t${project.path}\n`);
      }
      return 0;
    default:
      throw new Error('Usage: my-tui projects add|remove|list');
  }
}

async function runSelect(args: string[], context: CliContext): Promise<number> {
  const configPath = getConfigPath(context.env, context.home);
  const config = await readConfig(configPath);
  if (!config.projects.length) {
    throw new Error('No projects configured. Run: my-tui projects add <path>');
  }

  const {projects, warnings, readableProjectCount} = await discoverProjects(config);
  for (const warning of warnings) {
    context.stderr.write(`Warning: ${warning}\n`);
  }

  if (readableProjectCount === 0) {
    throw new Error('No configured projects are readable.');
  }

  if (args.length === 1 && args[0] === '-') {
    const previous = await previousProject(projects, configPath, context.cwd);
    if (!previous) {
      throw new Error('No previous project is available.');
    }
    context.stdout.write(`${previous.path}\n`);
    return 0;
  }

  const orderedProjects = await orderByRecent(projects, configPath);
  const initialQuery = args.join(' ');
  if (initialQuery.trim()) {
    const matches = filterProjects(orderedProjects, initialQuery);
    if (matches.length === 1) {
      context.stdout.write(`${matches[0]!.path}\n`);
      return 0;
    }
  }

  const {runSelector} = await import('./selector.js');
  return runSelector(orderedProjects, {
    stdin: context.stdin,
    stdout: context.stdout,
    stderr: context.stderr,
  }, initialQuery);
}

function helpText(): string {
  return `my-tui ${VERSION}

Usage:
  my-tui projects add [path] [--label <label>]
  my-tui projects remove <path>
  my-tui projects list
  my-tui select [query...]
  my-tui select -
  my-tui init <zsh|bash>
  my-tui --help
  my-tui --version
`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
