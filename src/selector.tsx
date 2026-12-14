import {render} from 'ink';
import {ProjectSelector} from './app.js';
import type {Project} from './types.js';

export interface SelectorStreams {
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WriteStream;
  stderr: NodeJS.WriteStream;
}

export async function runSelector(
  projects: Project[],
  streams: SelectorStreams,
  initialQuery = '',
): Promise<number> {
  if (!streams.stdin.isTTY || !streams.stderr.isTTY) {
    throw new Error('Project selection requires an interactive TTY.');
  }

  let selectedPath: string | undefined;
  let exitCode = 0;
  const instance = render(
    <ProjectSelector
      projects={projects}
      initialQuery={initialQuery}
      onSelect={project => {
        selectedPath = project.path;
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
  if (selectedPath) {
    streams.stdout.write(`${selectedPath}\n`);
  }
  return exitCode;
}
