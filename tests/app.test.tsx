import {render} from 'ink-testing-library';
import {describe, expect, it, vi} from 'vitest';
import {ProjectSelector, sanitize} from '../src/app.js';
import {filterProjects} from '../src/search.js';
import type {Project} from '../src/types.js';

const projects: Project[] = [
  {
    name: 'Alpha',
    path: '/work/Alpha',
  },
  {
    name: '베타 Project',
    path: '/개발/베타 Project',
  },
  {
    name: 'Gamma',
    path: '/server/Gamma',
  },
];

describe('ProjectSelector', () => {
  it('shows labels in rows and only the selected project path in the detail line', async () => {
    const instance = render(
      <ProjectSelector
        projects={projects}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );

    const initialFrame = instance.lastFrame() ?? '';
    expect(initialFrame.split('\n').find(line => line.includes('› Alpha'))?.trim()).toBe(
      '› Alpha',
    );
    expect(initialFrame).toContain('Path: /work/Alpha');
    expect(initialFrame).not.toContain('/개발/베타 Project');

    instance.stdin.write('\u001B[B');
    await renderTick();
    const movedFrame = instance.lastFrame() ?? '';
    expect(movedFrame).toContain('Path: /개발/베타 Project');
    expect(movedFrame).not.toContain('/work/Alpha');
  });

  it('filters by project path and selects with Enter', async () => {
    const onSelect = vi.fn();
    const instance = render(
      <ProjectSelector
        projects={projects}
        onSelect={onSelect}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );

    instance.stdin.write('개발');
    await renderTick();
    expect(instance.lastFrame()).toContain('베타 Project');
    expect(instance.lastFrame()).not.toContain('Alpha');

    instance.stdin.write('\r');
    await renderTick();
    expect(onSelect).toHaveBeenCalledWith(projects[1]);
  });

  it('uses the latest filter when text and Enter arrive in one input chunk', async () => {
    const onSelect = vi.fn();
    const instance = render(
      <ProjectSelector
        projects={projects}
        onSelect={onSelect}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );

    instance.stdin.write('server\r');
    await renderTick();
    expect(onSelect).toHaveBeenCalledWith(projects[2]);
  });

  it('prefills the initial query and waits for Enter after editing down to one match', async () => {
    const onSelect = vi.fn();
    const instance = render(
      <ProjectSelector
        projects={projects}
        initialQuery="gmz"
        onSelect={onSelect}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );

    expect(instance.lastFrame()).toContain('Search: gmz');
    expect(instance.lastFrame()).toContain('No matching projects.');
    instance.stdin.write('\r');
    instance.stdin.write('\u007F');
    await renderTick();
    expect(instance.lastFrame()).toContain('› Gamma');
    expect(onSelect).not.toHaveBeenCalled();

    instance.stdin.write('\r');
    await renderTick();
    expect(onSelect).toHaveBeenCalledWith(projects[2]);
  });

  it('clamps arrow navigation at both list boundaries', async () => {
    const onSelect = vi.fn();
    const instance = render(
      <ProjectSelector
        projects={projects}
        onSelect={onSelect}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );

    instance.stdin.write('\u001B[A\u001B[B\u001B[B\u001B[B\r');
    await renderTick();

    expect(onSelect).toHaveBeenCalledWith(projects[2]);
  });

  it('handles no matches, backspace, cancel, and interrupt', async () => {
    const onCancel = vi.fn();
    const onInterrupt = vi.fn();
    const first = render(
      <ProjectSelector
        projects={projects}
        onSelect={vi.fn()}
        onCancel={onCancel}
        onInterrupt={vi.fn()}
      />,
    );

    first.stdin.write('zzz');
    await renderTick();
    expect(first.lastFrame()).toContain('No matching projects.');
    expect(first.lastFrame()).toContain('Path: —');
    first.stdin.write('\u007F');
    await renderTick();
    expect(first.lastFrame()).toContain('Search: zz');
    first.stdin.write('\u001B');
    await renderTick();
    expect(onCancel).toHaveBeenCalledOnce();

    const second = render(
      <ProjectSelector
        projects={projects}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
        onInterrupt={onInterrupt}
      />,
    );
    second.stdin.write('\u0003');
    await renderTick();
    expect(onInterrupt).toHaveBeenCalledOnce();
  });
});

describe('filterProjects', () => {
  it('matches names and paths without case sensitivity', () => {
    expect(filterProjects(projects, 'alpha')).toEqual([projects[0]]);
    expect(filterProjects(projects, 'SERVER')).toEqual([projects[2]]);
    expect(filterProjects(projects, '  ')).toEqual(projects);
  });

  it('ranks name matches above path matches and preserves input order within a rank', () => {
    const pathMatch = {name: 'Tools', path: '/work/abc/tools'};
    const fuzzy = {name: 'A Big Client', path: '/work/client'};
    const substring = {name: 'Open ABC', path: '/work/open'};
    const firstPrefix = {name: 'ABC Two', path: '/work/two'};
    const secondPrefix = {name: 'ABC One', path: '/work/one'};
    const exact = {name: 'ABC', path: '/work/term'};
    const fuzzyPath = {name: 'Tools', path: '/alpha/beta/charlie/tools'};
    const candidates = [pathMatch, fuzzy, substring, firstPrefix, secondPrefix, exact, fuzzyPath];

    expect(filterProjects(candidates, 'abc')).toEqual([
      exact, firstPrefix, secondPrefix, substring, fuzzy, pathMatch,
    ]);
  });
});

describe('sanitize', () => {
  it('replaces control characters before terminal rendering', () => {
    expect(sanitize('safe\u001B[31m')).toBe('safe�[31m');
  });
});

async function renderTick(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 30));
}
