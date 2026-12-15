import {render} from 'ink-testing-library';
import {describe, expect, it, vi} from 'vitest';
import {ProjectSelector, type ProjectSelectorProps} from '../src/app.js';
import type {Project} from '../src/types.js';
import {panelText} from './selector-frame.js';

const alpha = {name: 'Alpha', path: '/work/a', group: 'Apps'};
const beta = {name: 'Beta', path: '/work/b', group: 'Apps'};
const tools = {name: 'CLI', path: '/tools/c', group: 'Tools'};
const projects = [alpha, beta, tools];

function openSelector(
  onSave: NonNullable<ProjectSelectorProps['onSave']>,
  initialQuery = '',
  entries: Project[] = projects,
  colors: Pick<ProjectSelectorProps, 'groupColor' | 'onSaveColor'> = {},
) {
  const onSelect = vi.fn();
  const onCancel = vi.fn();
  const instance = render(
    <ProjectSelector
      {...colors}
      projects={entries}
      initialQuery={initialQuery}
      onSave={onSave}
      onSelect={onSelect}
      onCancel={onCancel}
      onInterrupt={vi.fn()}
    />,
  );
  async function keys(...inputs: string[]) {
    for (const input of inputs) instance.stdin.write(input);
    await new Promise(resolve => setTimeout(resolve, 40));
    return panelText(instance.lastFrame());
  }
  return {keys, onSelect, onCancel};
}

describe('editing in the project selector', () => {
  it('previews from yellow, cancels without saving and keeps the search, focus and marks after saving', async () => {
    const onSaveColor = vi.fn(async () => {});
    const onSave = vi.fn(async () => projects);
    const {keys, onSelect, onCancel} = openSelector(onSave, '', projects, {onSaveColor});
    const original = await keys('a', '\u001B[B', '\u0018');
    expect(original).toContain('Ctrl+S Settings');
    expect(original).toContain('› [x] Beta');
    const settings = await keys('\u0013');
    expect(settings).toContain('Settings · Group title color');
    expect(settings).toContain('Preview  # Apps (2)');
    expect(settings).toContain('› ■ Yellow (default) ✓');
    expect(await keys('\u001B[A')).toContain('› ■ Terminal text');
    expect(await keys('\u001B')).toBe(original);
    expect(onSaveColor).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();

    expect(await keys('\u0013', '\u001B[B', '\r')).toBe(original);
    expect(onSaveColor).toHaveBeenCalledExactlyOnceWith('cyan');
    expect(onSave).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(await keys('\u0013')).toContain('› ■ Cyan ✓');
    expect(await keys('\u001B')).toContain('› [x] Beta');
    expect(await keys('\u0012')).toContain('Reorder (2/2)');
    await keys('\r');
    expect(onSave).toHaveBeenCalledOnce();
    expect(await keys('\u0013')).toContain('› ■ Cyan ✓');
    expect(await keys('\u001B')).toContain('› [x] Beta');
    await keys('\r');
    expect(onSelect).toHaveBeenCalledWith(beta);
  });

  it('shows the saved color even without search results and keeps the draft on a failed save', async () => {
    const onSaveColor = vi.fn<NonNullable<ProjectSelectorProps['onSaveColor']>>()
      .mockRejectedValueOnce(new Error('Cannot write settings'))
      .mockResolvedValueOnce(undefined);
    const {keys, onSelect} = openSelector(vi.fn(), 'no-match', projects, {groupColor: 'green', onSaveColor});
    expect(await keys('\u0013')).toContain('› ■ Green ✓');
    const failed = await keys('\u001B[B', '\r');
    expect(failed).toContain('Cannot write settings');
    expect(failed).toContain('› ■ Blue');
    expect(failed).toContain('■ Green ✓');
    expect(await keys('\r')).toContain('No matching projects.');
    expect(onSaveColor).toHaveBeenLastCalledWith('blue');
    expect(await keys('\u0013')).toContain('› ■ Blue ✓');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('renames the focused group through a filter and keeps the query, marks and cursor', async () => {
    const saved = [{...alpha, group: '모바일 앱'}, {...beta, group: '모바일 앱'}, tools];
    const onSave = vi.fn(async () => saved);
    const {keys, onSelect} = openSelector(onSave);
    expect(await keys('\t', ' ', 'Beta')).toContain('1 marked');
    const draft = await keys('\u000E');
    expect(draft).toContain('Rename group · # Apps');
    expect(draft).toContain('New name: Apps');
    const frame = await keys('모바일 앱\r');
    expect(onSave).toHaveBeenCalledWith({type: 'rename', previousName: 'Apps', newName: '모바일 앱'});
    expect(frame).toContain('Search › Beta');
    expect(frame).toContain('# 모바일 앱 (1)\n › [ ] Beta');
    expect(frame).toContain('1 marked');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('inserts a prefix, keeps the cursor after group sorting, and supports editing from the end', async () => {
    const saved = [alpha, beta, {...tools, group: '01 Tools'}];
    const onSave = vi.fn(async () => saved);
    const {keys, onSelect} = openSelector(onSave);
    const frame = await keys('\t', '\u000E', '\u001B[D', '01 \r');
    expect(onSave).toHaveBeenCalledWith({type: 'rename', previousName: 'Tools', newName: '01 Tools'});
    expect(frame).toContain('# 01 Tools (1)\n › CLI');
    expect(frame.indexOf('01 Tools')).toBeLessThan(frame.indexOf('Apps'));
    expect(await keys('\u000E', '\u001B[C', '\u007F', 'box')).toContain('New name: 01 Toolbox');
    expect(await keys('\u001B')).toBe(frame);
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the draft after blank or duplicate names and allows retry', async () => {
    const onSave = vi.fn<NonNullable<ProjectSelectorProps['onSave']>>()
      .mockRejectedValueOnce(new Error('Group name already in use.'))
      .mockResolvedValueOnce([{...alpha, group: 'Work'}, {...beta, group: 'Work'}, tools]);
    const {keys} = openSelector(onSave);
    expect(await keys('\u000E', '  \r')).toContain('Enter a group name.');
    expect(onSave).not.toHaveBeenCalled();
    const error = await keys('\u0015', 'Tools\r');
    expect(error).toContain('Group name already in use.');
    expect(error).toContain('New name: Tools');
    expect(await keys('\u0015', 'Work\r')).toContain('# Work (2)');
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it('leaves Ungrouped alone and directs the user to assign a group instead', async () => {
    const onSave = vi.fn(async () => projects);
    const {keys} = openSelector(onSave, '', [{name: 'Misc', path: '/misc'}]);
    const frame = await keys('\u000E');
    expect(frame).toContain('Ungrouped (1)\n › Misc');
    expect(frame).toContain('Use Ctrl+G');
    expect(frame).not.toContain('New name:');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('marks across groups and search results, saves a new group, and stays on the moved project', async () => {
    const saved = [{...alpha, group: '내 앱'}, beta, {...tools, group: '내 앱'}];
    const onSave = vi.fn(async () => saved);
    const {keys, onSelect} = openSelector(onSave);
    const marked = await keys(' ', 'CLI', '\u0018');
    expect(marked).toContain('2 marked');
    expect(marked).toContain('# Tools (1)\n › [x] CLI');
    expect(await keys('\u0007')).toContain('Set group · 2 marked projects');
    const frame = await keys('내 앱\r');
    expect(onSave).toHaveBeenCalledWith({type: 'group', paths: [alpha.path, tools.path], group: '내 앱'});
    expect(frame).toContain('Search › CLI');
    expect(frame).toContain('# 내 앱 (1)\n › CLI');
    expect(frame).not.toContain('marked');
    expect(onSelect).not.toHaveBeenCalled();
    await keys('\r');
    expect(onSelect).toHaveBeenCalledWith(saved[2]);
  });

  it('chooses an existing group and can return the same project to Ungrouped', async () => {
    const ungrouped = {name: alpha.name, path: alpha.path};
    const onSave = vi.fn<() => Promise<Project[]>>()
      .mockResolvedValueOnce([{...alpha, group: 'Tools'}, beta, tools])
      .mockResolvedValueOnce([ungrouped, beta, tools]);
    const {keys} = openSelector(onSave);
    const moved = await keys('\u0007', '\u001B[B\r');
    expect(onSave).toHaveBeenCalledWith({type: 'group', paths: [alpha.path], group: 'Tools'});
    expect(moved).toContain('# Tools (2)');
    expect(moved).toContain('› Alpha');
    const cleared = await keys('\u0007', '\u001B[B\r');
    expect(onSave).toHaveBeenLastCalledWith({type: 'group', paths: [alpha.path], group: undefined});
    expect(cleared).toContain('Ungrouped (1)\n › Alpha');
  });

  it('previews the entire current group from search and cancels either edit without saving', async () => {
    const onSave = vi.fn(async () => projects);
    const {keys, onCancel} = openSelector(onSave, 'Beta');
    const preview = await keys('\u0012', '\u001B[A\u001B[A');
    expect(preview).toContain('Reorder (1/2) · Apps');
    expect(preview).toContain('› Beta\n  Alpha');
    expect(preview).not.toContain('CLI');
    const original = await keys('\u001B');
    expect(original).toContain('Search › Beta');
    expect(original).not.toContain('Alpha');
    await keys('\u0007', 'Another');
    expect(await keys('\u001B')).toBe(original);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('reorders within the group, keeps focus by path and only selects on a second Enter', async () => {
    const saved = [{...alpha, order: 1}, {...beta, order: 0}, tools];
    const onSave = vi.fn(async () => saved);
    const {keys, onSelect} = openSelector(onSave);
    const frame = await keys('\u0012', '\u001B[B\u001B[B\r');
    expect(onSave).toHaveBeenCalledWith({type: 'order', paths: [beta.path, alpha.path]});
    expect(frame).toContain('# Apps (2)\n   Beta\n › Alpha');
    expect(onSelect).not.toHaveBeenCalled();
    await keys('\r');
    expect(onSelect).toHaveBeenCalledWith(saved[0]);
  });

  it('keeps the draft for retry when saving fails and ignores input during a pending save', async () => {
    let rejectSave!: (error: Error) => void;
    const pending = new Promise<Project[]>((_, reject) => { rejectSave = reject; });
    const onSave = vi.fn(() => pending);
    const {keys, onSelect} = openSelector(onSave);
    expect(await keys('\u0007', 'Web\r', '\r')).toContain('Saving…');
    rejectSave(new Error('Cannot write config'));
    const error = await keys();
    expect(error).toContain('Cannot write config');
    expect(error).toContain('Name: Web');
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
    expect(await keys('\u001B')).toContain('› Alpha');
  });
});
