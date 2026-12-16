import {render} from 'ink-testing-library';
import {describe, expect, it, vi} from 'vitest';
import {groupTitleStyle, ProjectSelector, sanitize} from '../src/app.js';
import {filterProjects} from '../src/search.js';
import type {Project} from '../src/types.js';
import {panelText} from './selector-frame.js';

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

const groupedProjects: Project[] = [
  {name: 'Target Mobile', path: '/work/apps/mobile', group: 'Apps'},
  {name: 'Target Server', path: '/work/server', group: 'Servers'},
  {name: 'Target Tablet', path: '/work/apps/tablet', group: 'Apps'},
  {name: 'Utilities', path: '/work/utilities', group: 'Tools'},
  {name: 'Worker', path: '/work/worker', group: 'Servers'},
];

async function resize(instance: ReturnType<typeof render>, columns: number) {
  Object.defineProperty(instance.stdout, 'columns', {value: columns, configurable: true});
  instance.stdout.emit('resize');
  await renderTick();
}

describe('ProjectSelector', () => {
  it('moves across grid cells, skips headers and keeps the selected path on resize', async () => {
    const onSelect = vi.fn();
    const entries = [...projects, {name: 'Delta', path: '/d'}, {name: 'Echo', path: '/e'}];
    const instance = render(
      <ProjectSelector projects={entries} onSelect={onSelect} onCancel={vi.fn()} onInterrupt={vi.fn()} />,
    );
    await resize(instance, 80);
    expect(instance.lastFrame()).toMatch(/› Alpha +베타 Project +│/u);
    instance.stdin.write('\u001B[C\u001B[B');
    await renderTick();
    expect(instance.lastFrame()).toContain('Path: /d');
    await resize(instance, 120);
    expect(instance.lastFrame()).toMatch(/Alpha +베타 Project +Gamma/u);
    expect(instance.lastFrame()).toContain('› Delta');
    instance.stdin.write('\u001B[A\u001B[C\u001B[C\u001B[B');
    await renderTick();
    expect(instance.lastFrame()).toContain('› Echo');
    instance.stdin.write('\u001B[C\u001B[D\r');
    await renderTick();
    expect(onSelect).toHaveBeenCalledWith(entries[3]);
  });

  it('moves vertically between groups in the same column and jumps by Tab', async () => {
    const instance = render(
      <ProjectSelector projects={groupedProjects} onSelect={vi.fn()} onCancel={vi.fn()} onInterrupt={vi.fn()} />,
    );
    instance.stdin.write('\u001B[C\u001B[B');
    await renderTick();
    expect(instance.lastFrame()).toContain('› Worker');
    instance.stdin.write('\t');
    await renderTick();
    expect(instance.lastFrame()).toContain('› Utilities');
  });

  it('separates search from the list and keeps the selected path at a stable row', async () => {
    const instance = render(
      <ProjectSelector
        projects={groupedProjects}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );
    const initial = instance.lastFrame()!.split('\n');
    expect(initial[0]).toMatch(/^╭─+╮$/u);
    expect(initial[1]).toMatch(/^│ Search › ▏ +Group 1\/3 +5\/5 │$/u);
    expect(initial[2]).toMatch(/^╰─+╯$/u);
    expect(initial[3]).toMatch(/^╭(─+) Projects \1╮$/u);
    expect(initial[4]).toMatch(/^│ # Apps \(2\) +│$/u);
    expect(initial[5]).toMatch(/^│  › Target Mobile +Target Tablet +│$/u);
    const footer = initial.indexOf('Path: /work/apps/mobile');
    expect(initial[footer - 1]).toMatch(/^╰─+╯$/u);

    instance.stdin.write('worker');
    await renderTick();
    const filtered = instance.lastFrame()!.split('\n');
    expect(filtered[1]).toMatch(/^│ Search › worker▏ +Group 1\/1 +1\/5 │$/u);
    expect(filtered[footer]).toBe('Path: /work/worker');
    expect(filtered[footer - 1]).toBe(initial[footer - 1]);
    instance.stdin.write('x');
    await renderTick();
    const empty = instance.lastFrame()!.split('\n');
    expect(empty[1]).toMatch(/0\/5 │$/u);
    expect(empty[4]).toContain('No matching projects.');
    expect(empty[footer]).toBe('Path: —');
  });

  it('keeps long queries, marks and counts visible on resize and drops frames in short terminals', async () => {
    const instance = render(
      <ProjectSelector
        projects={groupedProjects}
        onSave={vi.fn()}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );
    Object.defineProperty(instance.stdout, 'columns', {value: 24});
    Object.defineProperty(instance.stdout, 'rows', {value: 12, configurable: true});
    instance.stdout.emit('resize');
    instance.stdin.write(' ');
    instance.stdin.write('가나다라마바사아자차');
    await renderTick();
    const narrow = instance.lastFrame()!.split('\n');
    expect(narrow).toHaveLength(11);
    expect(narrow[1]).toMatch(/^│ › ….*자차▏ +\+1 +0\/5 │$/u);
    expect(narrow[3]).toMatch(/^╭─+ Projects ─+╮$/u);

    Object.defineProperty(instance.stdout, 'rows', {value: 8});
    instance.stdout.emit('resize');
    for (let index = 0; index < 10; index++) instance.stdin.write('\u007F');
    instance.stdin.write('\t');
    await renderTick();
    const short = instance.lastFrame()!;
    expect(short.split('\n')).toHaveLength(7);
    expect(short).not.toContain('╭');
    expect(short).toContain('# Servers (2)\n › [ ] Target Server');
    expect(short).toContain('Path: /work/server');
  });

  it('shows labels in rows and only the selected project path in the detail line', async () => {
    const instance = render(
      <ProjectSelector
        projects={projects}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );
    await resize(instance, 79);

    const initialFrame = panelText(instance.lastFrame());
    expect(initialFrame).toContain('Ungrouped (3)\n › Alpha\n   베타 Project\n   Gamma');
    expect(initialFrame).toContain('Path: /work/Alpha');
    expect(initialFrame).not.toContain('/개발/베타 Project');

    instance.stdin.write('\u001B[B');
    await renderTick();
    const movedFrame = panelText(instance.lastFrame());
    expect(movedFrame).toContain('Ungrouped (3)\n   Alpha\n › 베타 Project\n   Gamma');
    expect(movedFrame).toContain('Path: /개발/베타 Project');
    expect(movedFrame).not.toContain('/work/Alpha');
  });

  it('groups interleaved projects in display order and skips headers on row movement', async () => {
    const instance = render(
      <ProjectSelector
        projects={groupedProjects}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );
    await resize(instance, 79);

    const lines = (panelText(instance.lastFrame())).split('\n');
    expect(lines.filter(line => /Apps|Servers|Tools|Target |Worker|Utilities/u.test(line))).toEqual([
      '# Apps (2)',
      ' › Target Mobile',
      '   Target Tablet',
      '# Servers (2)',
      '   Target Server',
      '   Worker',
      '# Tools (1)',
      '   Utilities',
    ]);

    instance.stdin.write('\u001B[B\u001B[B');
    await renderTick();
    expect(panelText(instance.lastFrame())).toContain('# Servers (2)\n › Target Server\n   Worker');
    expect(instance.lastFrame()).toContain('Path: /work/server');
    expect(instance.lastFrame()).not.toContain('/work/apps/mobile');

    instance.stdin.write('\u001B[A');
    await renderTick();
    expect(panelText(instance.lastFrame())).toContain('# Apps (2)\n   Target Mobile\n › Target Tablet');
  });

  it('jumps to the first project in each group and wraps with arrows and Tab', async () => {
    const onSelect = vi.fn();
    const instance = render(
      <ProjectSelector
        projects={groupedProjects}
        onSelect={onSelect}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );
    await resize(instance, 79);

    const steps = [
      ['\u001B[B', 'Target Tablet'],
      ['\u001B[C', 'Target Server'],
      ['\t', 'Utilities'],
      ['\t', 'Target Mobile'],
      ['\u001B[D', 'Utilities'],
      ['\u001B[Z', 'Target Server'],
      ['\u001B[Z', 'Target Mobile'],
      ['\u001B[Z', 'Utilities'],
    ] as const;
    for (const [input, name] of steps) {
      instance.stdin.write(input);
      await renderTick();
      expect(instance.lastFrame()).toContain(`› ${name}`);
    }

    instance.stdin.write('\u001B[C\r');
    await renderTick();
    expect(onSelect.mock.calls[0]?.[0]).toBe(groupedProjects[0]);
  });

  it('regroups search results, resets the cursor, and selects through rapid input', async () => {
    const onSelect = vi.fn();
    const instance = render(
      <ProjectSelector
        projects={groupedProjects}
        onSelect={onSelect}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );

    instance.stdin.write('\t');
    await renderTick();
    expect(instance.lastFrame()).toContain('› Target Server');

    instance.stdin.write('Target');
    await renderTick();
    const frame = panelText(instance.lastFrame());
    expect(frame).toContain('› Target Mobile');
    expect(frame).toContain('Target Tablet');
    expect(frame).toContain('Target Server');
    expect(frame).toMatch(/Servers.*\b1\b/u);
    expect(frame).not.toContain('Tools');

    instance.stdin.write(' ');
    instance.stdin.write('\t\r');
    await renderTick();
    expect(onSelect.mock.calls[0]?.[0]).toBe(groupedProjects[1]);
  });

  it.each(['/work/apps', 'zzz'])('keeps group navigation idle for query %s', async initialQuery => {
    const instance = render(
      <ProjectSelector
        projects={groupedProjects}
        initialQuery={initialQuery}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
        onInterrupt={vi.fn()}
      />,
    );
    await resize(instance, 79);

    instance.stdin.write('\u001B[B');
    await renderTick();
    const frame = instance.lastFrame();
    expect(frame).toContain(initialQuery === 'zzz' ? 'No matching projects.' : '› Target Tablet');
    for (const input of ['\u001B[D', '\u001B[C', '\u001B[Z', '\t']) {
      instance.stdin.write(input);
      await renderTick();
      expect(instance.lastFrame()).toBe(frame);
    }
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

    expect(instance.lastFrame()).toContain('Search › gmz');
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
    expect(first.lastFrame()).toContain('Search › zz');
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

describe('groupTitleStyle', () => {
  it('defaults to yellow and lets the user restore the terminal foreground', () => {
    expect(groupTitleStyle(' Yellow ')).toEqual({color: 'yellow'});
    expect(groupTitleStyle('magenta')).toEqual({color: 'magenta'});
    expect(groupTitleStyle('terminal')).toEqual({});
    for (const value of ['', 'constructor', 'bold', '\u001B[31m']) {
      expect(groupTitleStyle(value)).toEqual({color: 'yellow'});
    }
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
