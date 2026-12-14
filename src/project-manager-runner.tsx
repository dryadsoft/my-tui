import {render} from 'ink';
import {
  listDirectories,
  normalizeProjectEntries,
  resolveInitialBrowsePath,
} from './browser.js';
import {ProjectManager} from './project-manager.js';
import type {AppConfig, BrowseDirectory, ProjectEntry} from './types.js';

export interface ProjectManagerStreams {
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WriteStream;
  stderr: NodeJS.WriteStream;
}

export interface ProjectManagerResult {
  exitCode: number;
  saved: boolean;
  initialProjects: ProjectEntry[];
  projects: ProjectEntry[];
}

export interface ProjectManagerDependencies {
  scanResults?: BrowseDirectory[];
  loadDirectories?: (directoryPath: string) => Promise<BrowseDirectory[]>;
}

export async function runProjectManager(
  config: AppConfig,
  cwd: string,
  streams: ProjectManagerStreams,
  dependencies: ProjectManagerDependencies = {},
): Promise<ProjectManagerResult> {
  if (!streams.stdin.isTTY || !streams.stderr.isTTY) {
    throw new Error('Project registration requires an interactive TTY.');
  }

  const loadDirectories = dependencies.loadDirectories ?? listDirectories;
  const initialProjects = await normalizeProjectEntries(config.projects);
  const initialPath = dependencies.scanResults ? cwd : await resolveInitialBrowsePath(initialProjects, cwd);
  const initialDirectories = dependencies.scanResults ?? await loadDirectories(initialPath);
  let exitCode = 0;
  let savedProjects: ProjectEntry[] | undefined;

  const instance = render(
    <ProjectManager
      scan={dependencies.scanResults !== undefined}
      initialPath={initialPath}
      initialDirectories={initialDirectories}
      initialProjects={initialProjects}
      loadDirectories={loadDirectories}
      onSave={projects => {
        savedProjects = projects;
      }}
      onCancel={() => {
        exitCode = 0;
      }}
      onInterrupt={() => {
        exitCode = 130;
      }}
    />,
    {
      stdin: streams.stdin,
      stdout: streams.stderr,
      exitOnCtrlC: false,
    },
  );

  await instance.waitUntilExit();
  return {
    exitCode,
    saved: savedProjects !== undefined,
    initialProjects,
    projects: savedProjects ?? initialProjects,
  };
}
