import {render} from 'ink-testing-library';
import {describe, expect, it, vi} from 'vitest';
import {ProjectManager} from '../src/project-manager.js';
import type {BrowseDirectory, ProjectEntry} from '../src/types.js';

const workspace = '/workspace';
const alpha = {name: 'Alpha', path: '/workspace/Alpha'};
const beta = {name: 'Beta', path: '/workspace/Beta'};

describe('ProjectManager', () => {
  it('shows only the highlighted item path below the names in both views', async () => {
    const directory = {
      name: '한글 폴더',
      path: `${workspace}/${'long-parent/'.repeat(12)}한글 폴더`,
    };
    const instance = renderManager({
      initialDirectories: [directory, beta],
      initialProjects: [{path: directory.path, label: '등록된 프로젝트'}],
    });

    expect(instance.lastFrame()).toMatch(/^› \[x\] 한글 폴더$/mu);
    expect(instance.lastFrame()).toMatch(/^  \[ \] Beta$/mu);
    expect(instance.lastFrame()).toMatch(/\nPath: ….*\/한글 폴더\nSpace Toggle/u);
    expect(instance.lastFrame()).not.toContain(beta.path);

    instance.stdin.write('\u001B[B');
    await renderTick();
    expect(instance.lastFrame()).toContain(`\nPath: ${beta.path}\nSpace Toggle`);
    expect(instance.lastFrame()).not.toContain('long-parent');

    instance.stdin.write('\t');
    await renderTick();

    expect(instance.lastFrame()).toMatch(/^› \[x\] 등록된 프로젝트$/mu);
    expect(instance.lastFrame()).toMatch(/\nPath: ….*\/한글 폴더\nSpace Toggle/u);
  });

  it('clears the path when no folder matches or the next folder is loading', async () => {
    const instance = renderManager({loadDirectories: () => new Promise(() => {})});

    instance.stdin.write('zzz');
    await renderTick();
    expect(instance.lastFrame()).toContain('No folders found.');
    expect(instance.lastFrame()).not.toContain('Path:');

    instance.stdin.write('\t');
    await renderTick();
    expect(instance.lastFrame()).toContain('No projects selected.');
    expect(instance.lastFrame()).not.toContain('Path:');

    instance.stdin.write('\t');
    await renderTick();
    instance.stdin.write('\r');
    await renderTick();
    expect(instance.lastFrame()).toContain('Loading…');
    expect(instance.lastFrame()).not.toContain('Path:');
    instance.unmount();
  });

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

  it.each([false, true])('bulk-selects all matches, including offscreen items (scan: %s)', async scan => {
    const matches = Array.from({length: 20}, (_, index) => ({
      name: `Match ${index}`,
      path: `${workspace}/Match ${index}`,
    }));
    const first = matches[0]!;
    const custom = {path: first.path, label: 'Custom Match', group: 'Apps', order: 1};
    const outside = {path: '/elsewhere/Registered', label: 'Registered', group: 'Tools', order: 0};
    const onSave = vi.fn();
    const instance = renderManager({
      scan,
      initialDirectories: [...matches, beta],
      initialProjects: [custom, outside],
      onSave,
    });

    expect(instance.lastFrame()).not.toContain('Match 19');
    instance.stdin.write('match');
    await renderTick();
    instance.stdin.write('\u0004');
    await renderTick();
    expect(instance.lastFrame()).toContain('[ ] Match 0');
    instance.stdin.write('\u0001');
    await renderTick();
    expect(instance.lastFrame()).toContain('[x] Match 0');
    instance.stdin.write('\u0013');
    await renderTick();

    expect(onSave).toHaveBeenCalledWith([
      outside,
      custom,
      ...matches.slice(1).map(directory => ({path: directory.path, label: directory.name})),
    ]);
  });

  it('confirms filtered bulk deselection and retains nonmatching registrations', async () => {
    const keep = {path: beta.path, label: 'Custom Beta'};
    const outside = {path: '/elsewhere/Registered', label: 'Registered'};
    const onSave = vi.fn();
    const instance = renderManager({
      scan: true,
      initialProjects: [{path: alpha.path, label: 'Custom Alpha'}, keep, outside],
      onSave,
    });

    expect(instance.lastFrame()).toContain('Discover Projects (2 results, 2 selected)');
    instance.stdin.write('alpha');
    await renderTick();
    instance.stdin.write('\u0004');
    await renderTick();
    expect(instance.lastFrame()).toContain('Discover Projects (2 results, 1 selected)');
    expect(instance.lastFrame()).toContain('Search: alpha (1 match)');
    instance.stdin.write('\u0013');
    await renderTick();
    expect(instance.lastFrame()).toContain('Remove 1 project(s)?');
    expect(onSave).not.toHaveBeenCalled();
    instance.stdin.write('y');
    await renderTick();

    expect(onSave).toHaveBeenCalledWith([keep, outside]);
  });

  it('shows names and project kinds in a flat scan list and keeps the path in the footer', async () => {
    const loadDirectories = vi.fn(async () => []);
    const instance = renderManager({
      scan: true,
      initialDirectories: [{...alpha, kind: 'Expo'}, {...beta, kind: 'React Native'}],
      loadDirectories,
    });

    expect(instance.lastFrame()).toContain('Discover Projects (2 results, 0 selected)');
    expect(instance.lastFrame()).toContain('› [ ] Alpha · Expo');
    expect(instance.lastFrame()).toContain('[ ] Beta · React Native');
    expect(instance.lastFrame()).toContain(`\nPath: ${alpha.path}\nSpace Toggle`);
    expect(instance.lastFrame()).not.toContain(beta.path);
    expect(instance.lastFrame()).not.toContain('Tab Review');
    for (const key of ['\r', '\u001B[D', '\t', ' ']) {
      instance.stdin.write(key);
      await renderTick();
    }

    expect(loadDirectories).not.toHaveBeenCalled();
    expect(instance.lastFrame()).toContain('› [x] Alpha · Expo');
    expect(instance.lastFrame()).not.toContain('All selected projects');
    instance.unmount();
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
    expect(instance.lastFrame()).toContain(`Path: ${alpha.path}/Nested`);

    instance.stdin.write('\u001B[D');
    await renderTick();
    expect(instance.lastFrame()).toContain(`Path: ${alpha.path}`);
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
    expect(instance.lastFrame()).toContain(`Path: ${alpha.path}`);
  });
});

function renderManager(overrides: Partial<{
  initialDirectories: BrowseDirectory[];
  initialProjects: ProjectEntry[];
  scan: boolean;
  loadDirectories: (directoryPath: string) => Promise<BrowseDirectory[]>;
  onSave: (projects: ProjectEntry[]) => void;
  onCancel: () => void;
  onInterrupt: () => void;
}> = {}) {
  return render(
    <ProjectManager
      initialPath={workspace}
      initialDirectories={overrides.initialDirectories ?? [alpha, beta]}
      initialProjects={overrides.initialProjects ?? []}
      scan={overrides.scan ?? false}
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
