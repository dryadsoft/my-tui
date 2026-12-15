import {render} from 'ink';
import {ProjectSelector} from './app.js';
import {renameProjectGroup, setGroupColor, setProjectGroup, setProjectOrder} from './config.js';
import {discoverProjects} from './discovery.js';
import {DEFAULT_GROUP_COLOR, type GroupColor} from './group-color.js';
import type {ProjectEdit} from './project-editor.js';
import {orderByRecent} from './recent.js';
import type {Project} from './types.js';

export interface SelectorStreams {
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WriteStream;
  stderr: NodeJS.WriteStream;
}

export async function runSelector(
  projects: Project[],
  streams: SelectorStreams,
  initialQuery: string,
  configPath: string,
  groupColor: GroupColor = DEFAULT_GROUP_COLOR,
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
      groupColor={groupColor}
      onSaveColor={color => setGroupColor(configPath, color)}
      onSave={async edit => {
        const saved = await saveEdit(configPath, edit);
        const refreshed = await discoverProjects(saved);
        return orderByRecent(refreshed.projects, configPath);
      }}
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

function saveEdit(configPath: string, edit: ProjectEdit) {
  switch (edit.type) {
    case 'group':
      return setProjectGroup(configPath, edit.paths, edit.group);
    case 'rename':
      return renameProjectGroup(configPath, edit.previousName, edit.newName);
    case 'order':
      return setProjectOrder(configPath, edit.paths);
  }
}
