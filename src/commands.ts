import {parseArgs} from 'node:util';
import {diffProjectSelections} from './browser.js';
import {addProject, getConfigPath, normalizeExistingDirectory, readConfig, removeProject, writeConfig} from './config.js';
import {discoverProjects} from './discovery.js';
import {parseGroupColor} from './group-color.js';
import type {AppConfig, BrowseDirectory} from './types.js';
import type {runProjectManager} from './project-manager-runner.js';
import {orderByRecent, previousProject, recordVisit} from './recent.js';
import {filterProjects} from './search.js';
import {renderShellInit} from './shell.js';

const PJ_EMPTY_PROJECTS_HINT = 'No projects registered. Run: pj add';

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
    if (argv[0] === '--help' || argv[0] === '-h') {
      const {readVersion} = await import('./version.js');
      context.stdout.write(helpText(await readVersion()));
      return 0;
    }
    if (argv[0] === '--version' || argv[0] === '-v') {
      const {readVersion} = await import('./version.js');
      context.stdout.write(`${await readVersion()}\n`);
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
      case 'scan':
      case 'add':
      case 'remove':
      case 'list':
        return await runProjects(argv, context, dependencies);
      case 'init':
        if (args.length === 1 && (args[0] === 'zsh' || args[0] === 'bash')) {
          context.stdout.write(`${renderShellInit()}\n`);
          return 0;
        }
        throw new Error('Usage: pj init <zsh|bash>');
      default:
        return await runSelect(argv, context);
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
    case 'scan': {
      if (actionArgs.length > 1) {
        throw new Error('Usage: pj scan [path]');
      }
      const root = await normalizeExistingDirectory(actionArgs[0] ?? '.', context);
      if (!context.stdin.isTTY || !context.stderr.isTTY) {
        throw new Error('Project registration requires an interactive TTY.');
      }
      const {scanProjects} = await import('./scan.js');
      context.stderr.write('Scanning for projects… Ctrl+C to cancel\n');
      const {projects, skipped} = await scanProjects(root);
      if (skipped) {
        context.stderr.write(`Warning: Skipped ${skipped} unreadable folder(s).\n`);
      }
      if (!projects.length) {
        context.stderr.write('No projects found. Try another folder or use pj add.\n');
        return 0;
      }
      return runRegistration(config, configPath, context, dependencies, projects);
    }
    case 'add': {
      const parsed = parseArgs({
        args: actionArgs,
        options: {label: {type: 'string'}, group: {type: 'string'}},
        allowPositionals: true,
        strict: true,
      });
      if (parsed.positionals.length === 0) {
        if (parsed.values.group !== undefined) {
          throw new Error('`--group` requires a project path.');
        }
        if (parsed.values.label) {
          throw new Error('`--label` requires a project path.');
        }
        return runRegistration(config, configPath, context, dependencies);
      }
      if (parsed.positionals.length !== 1) {
        throw new Error('Usage: pj add [path] [--label <label>] [--group <name>]');
      }
      const result = await addProject(config, parsed.positionals[0]!, parsed.values.label, {
        cwd: context.cwd,
        home: context.home,
      }, parsed.values.group);
      await writeConfig(configPath, result.config);
      context.stdout.write(
        `${result.updated ? 'Saved' : 'Already registered'}: ${result.project.label} (${result.project.path})\n`,
      );
      return 0;
    }
    case 'remove': {
      if (actionArgs.length !== 1) {
        throw new Error('Usage: pj remove <path>');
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
        throw new Error('Usage: pj list');
      }
      if (!config.projects.length) {
        context.stdout.write(`${PJ_EMPTY_PROJECTS_HINT}\n`);
        return 0;
      }
      for (const project of config.projects) {
        context.stdout.write(`${project.label}\t${project.path}\n`);
      }
      return 0;
    default:
      throw new Error('Usage: pj add|scan|remove|list');
  }
}

async function runRegistration(
  config: AppConfig,
  configPath: string,
  context: CliContext,
  dependencies?: CliDependencies,
  scanResults?: BrowseDirectory[],
): Promise<number> {
  const runManager = dependencies?.runProjectManager
    ?? (await import('./project-manager-runner.js')).runProjectManager;
  const result = await runManager(config, context.cwd, {
    stdin: context.stdin,
    stdout: context.stdout,
    stderr: context.stderr,
  }, scanResults ? {scanResults} : {});
  if (result.exitCode !== 0 || !result.saved) {
    return result.exitCode;
  }
  const diff = diffProjectSelections(result.initialProjects, result.projects);
  await writeConfig(configPath, {...config, projects: result.projects});
  context.stdout.write(
    `Added ${diff.added}, removed ${diff.removed}, total ${result.projects.length}.\n`,
  );
  return 0;
}

async function runSelect(args: string[], context: CliContext): Promise<number> {
  const configPath = getConfigPath(context.env, context.home);
  const config = await readConfig(configPath);
  if (!config.projects.length) {
    context.stderr.write(`${PJ_EMPTY_PROJECTS_HINT}\n`);
    return 1;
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
  }, initialQuery, configPath, parseGroupColor(context.env.PJ_GROUP_COLOR) ?? config.groupColor);
}

function helpText(version: string): string {
  return `pj ${version}

Usage:
  pj scan [path]
  pj add [path] [--label <label>] [--group <name>]
  pj remove <path>
  pj list
  pj [query...]
  pj -
  pj init <zsh|bash>
  pj --help
  pj --version

Selector:
  ↑↓ Move   ←→ or Tab/Shift+Tab Jump groups   Enter Select   Esc Cancel
  Space (empty search) or Ctrl+X Mark   Ctrl+G Set group
  Ctrl+N Rename group   Ctrl+R Reorder within group
  Ctrl+S Settings (group title color)   ↑↓ Preview   Enter Save   Esc Back
`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
