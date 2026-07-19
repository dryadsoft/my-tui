import {render} from 'ink-testing-library';
import {describe, expect, it, vi} from 'vitest';
import {ProjectManager} from '../src/project-manager.js';
import type {BrowseDirectory, ProjectEntry} from '../src/types.js';

const workspace = '/workspace';
const alpha = {name: 'Alpha', path: '/workspace/Alpha'};
const beta = {name: 'Beta', path: '/workspace/Beta'};

describe('ProjectManager', () => {
  it('selects multiple folders and saves them together', async () => {
    const onSave = vi.fn();
    const instance = renderManager({onSave});

    instance.stdin.write(' ');
    await renderTick();
    instance.stdin.write('\u001B[B');
    await renderTick();
    instance.stdin.write(' ');
    await renderTick();
    instance.stdin.write('\u0013');
    await renderTick();

    expect(onSave).toHaveBeenCalledWith([
      {path: alpha.path, label: alpha.name},
      {path: beta.path, label: beta.name},
    ]);
  });

  it('requires confirmation when an existing project is removed', async () => {
    const onSave = vi.fn();
    const instance = renderManager({
      initialProjects: [{path: alpha.path, label: 'Custom Alpha'}],
      onSave,
    });

    instance.stdin.write('\t');
    await renderTick();
    expect(instance.lastFrame()).toContain('All selected projects');
    instance.stdin.write(' ');
    await renderTick();
    instance.stdin.write('\u0013');
    await renderTick();
    expect(instance.lastFrame()).toContain('Remove 1 project(s)?');

    instance.stdin.write('n');
    await renderTick();
    expect(onSave).not.toHaveBeenCalled();
    instance.stdin.write('\u0013');
    await renderTick();
    instance.stdin.write('y');
    await renderTick();
    expect(onSave).toHaveBeenCalledWith([]);
  });

  it('navigates folders and returns to a parent while keeping selections', async () => {
    const loadDirectories = vi.fn(async (directoryPath: string) => {
      if (directoryPath === alpha.path) {
        return [{name: 'Nested', path: `${alpha.path}/Nested`}];
      }
      if (directoryPath === workspace) {
        return [alpha, beta];
      }
      throw new Error(`Unexpected path: ${directoryPath}`);
    });
    const instance = renderManager({loadDirectories});

    instance.stdin.write(' ');
    await renderTick();
    instance.stdin.write('\r');
    await renderTick();
    expect(instance.lastFrame()).toContain(alpha.path);
    expect(instance.lastFrame()).toContain('Nested');

    instance.stdin.write('\u001B[D');
    await renderTick();
    expect(instance.lastFrame()).toContain(workspace);
    expect(instance.lastFrame()).toContain('[x] Alpha');
  });

  it('shows all selected projects in review mode and supports cancel and interrupt', async () => {
    const onCancel = vi.fn();
    const first = renderManager({
      initialProjects: [{path: alpha.path, label: 'Custom Alpha'}],
      onCancel,
    });
    first.stdin.write('\t');
    await renderTick();
    expect(first.lastFrame()).toContain('All selected projects');
    expect(first.lastFrame()).toContain('Custom Alpha');
    first.stdin.write('\u001B');
    await renderTick(40);
    expect(onCancel).toHaveBeenCalledOnce();

    const onInterrupt = vi.fn();
    const second = renderManager({onInterrupt});
    second.stdin.write('\u0003');
    await renderTick();
    expect(onInterrupt).toHaveBeenCalledOnce();
  });

  it('displays directory loading errors without losing the current location', async () => {
    const instance = renderManager({
      loadDirectories: async () => {
        throw new Error('Permission denied');
      },
    });

    instance.stdin.write('\r');
    await renderTick();
    expect(instance.lastFrame()).toContain('Permission denied');
    expect(instance.lastFrame()).toContain(workspace);
  });
});

function renderManager(overrides: Partial<{
  initialProjects: ProjectEntry[];
  loadDirectories: (directoryPath: string) => Promise<BrowseDirectory[]>;
  onSave: (projects: ProjectEntry[]) => void;
  onCancel: () => void;
  onInterrupt: () => void;
}> = {}) {
  return render(
    <ProjectManager
      initialPath={workspace}
      initialDirectories={[alpha, beta]}
      initialProjects={overrides.initialProjects ?? []}
      loadDirectories={overrides.loadDirectories ?? (async () => [])}
      onSave={overrides.onSave ?? vi.fn()}
      onCancel={overrides.onCancel ?? vi.fn()}
      onInterrupt={overrides.onInterrupt ?? vi.fn()}
    />,
  );
}

async function renderTick(milliseconds = 30): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, milliseconds));
}
