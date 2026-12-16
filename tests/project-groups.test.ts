import {describe, expect, it} from 'vitest';
import {orderProjects, projectList, projectRows, visibleRows} from '../src/project-groups.js';
import type {Project} from '../src/types.js';

describe('project groups', () => {
  it('keeps manual positions ahead of recent additions and sorts group names with ungrouped last', () => {
    const input: Project[] = [
      {name: 'Latest', path: '/latest'},
      {name: 'New', path: '/new', group: 'Team 10'},
      {name: 'Second', path: '/second', group: 'Team 10', order: 1},
      {name: 'Older', path: '/older', group: 'Team 10'},
      {name: 'First', path: '/first', group: 'Team 10', order: 0},
      {name: 'Two', path: '/two', group: 'Team 2'},
      {name: 'Pinned', path: '/pinned', order: 0},
    ];
    expect(orderProjects(input).map(project => project.name)).toEqual([
      'Two', 'First', 'Second', 'New', 'Older', 'Pinned', 'Latest',
    ]);
  });

  it('starts with the strongest search match even when it is last in manual order', () => {
    const ordered = orderProjects([
      {name: 'App One', path: '/one', group: 'A'},
      {name: 'My App', path: '/my', group: 'B', order: 0},
      {name: 'App', path: '/app', group: 'B', order: 1},
    ]);
    expect(projectList(ordered, 'app').items.map(item => item.project.name)).toEqual([
      'App', 'My App', 'App One',
    ]);
  });

  it.each([1, 2, 3])('keeps the cursor and headings in bounds with %i columns', columns => {
    const projects = Array.from({length: 40}, (_, index) => ({
      name: String(index), path: `/work/${index}`, group: index < 24 ? 'Long' : String(index),
    }));
    const list = projectList(projects, '');
    const rows = projectRows(list, columns);
    for (const height of [1, 2, 3, 6, 18]) {
      for (const current of list.items) {
        const visible = visibleRows(rows, current.index, height);
        expect(visible.flatMap(row => row.items)).toContain(current);
        const headings = height === 1 ? 0 : new Set(visible.map(item => item.group)).size;
        expect(visible.length + headings).toBeLessThanOrEqual(height);
      }
    }
  });
});
