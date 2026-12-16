import {filterProjects} from './search.js';
import type {Project} from './types.js';

export interface ProjectGroup {
  name: string | undefined;
  index: number;
  start: number;
  count: number;
}

interface ProjectItem {
  project: Project;
  index: number;
  group: ProjectGroup;
}

export interface ProjectList {
  items: ProjectItem[];
  groups: ProjectGroup[];
}

// The input is in visit order. Keep it for ties and for projects without a saved position.
export function orderProjects(projects: Project[]): Project[] {
  return projects.toSorted((left, right) => {
    if (left.group !== right.group) {
      if (left.group === undefined) {
        return 1;
      }
      if (right.group === undefined) {
        return -1;
      }
      return left.group.localeCompare(right.group, undefined, {numeric: true}) ||
        (left.group < right.group ? -1 : 1);
    }
    return left.order === right.order ? 0 : (left.order ?? Infinity) - (right.order ?? Infinity);
  });
}

export function projectList(ordered: Project[], query: string): ProjectList {
  // Group after ranking so the strongest match stays at the cursor.
  const byGroup = new Map<string | undefined, Project[]>();
  for (const project of filterProjects(ordered, query)) {
    const members = byGroup.get(project.group);
    if (members) {
      members.push(project);
    } else {
      byGroup.set(project.group, [project]);
    }
  }

  const groups: ProjectGroup[] = [];
  const items: ProjectItem[] = [];
  for (const [name, members] of byGroup) {
    const group = {name, index: groups.length, start: items.length, count: members.length};
    groups.push(group);
    for (const project of members) {
      items.push({project, index: items.length, group});
    }
  }
  return {items, groups};
}

export function projectRows(list: ProjectList, columns: number) {
  return list.groups.flatMap(group => {
    const end = group.start + group.count;
    return Array.from({length: Math.ceil(group.count / columns)}, (_, offset) => {
      const start = group.start + offset * columns;
      return {group, start, items: list.items.slice(start, Math.min(start + columns, end))};
    });
  });
}

type ProjectRow = ReturnType<typeof projectRows>[number];

export function moveInGrid(rows: ProjectRow[], index: number, dx: number, dy: number): number {
  const y = rows.findIndex(row => index >= row.start && index < row.start + row.items.length);
  const current = rows[y];
  const target = rows[y + dy];
  if (!current || !target) return index;
  const x = index - current.start + dx;
  // A shorter row may end before the current column.
  return target.items[dy ? Math.min(x, target.items.length - 1) : x]?.index ?? index;
}

export function visibleRows(rows: ProjectRow[], index: number, height: number): ProjectRow[] {
  const selected = rows.findIndex(row => index >= row.start && index < row.start + row.items.length);
  if (selected < 0) return [];
  if (height < 2) return rows.slice(selected, selected + 1);

  // Reserve the top line for a heading even when scrolling within a group.
  const selectedRow = selected + rows[selected]!.group.index + 1;
  const lastStart = rows.length + rows.at(-1)!.group.index + 1 - height;
  const start = Math.max(0, Math.min(selectedRow - Math.floor(height / 2), lastStart));
  return rows.filter(({group}, offset) => {
    const row = offset + group.index + 1;
    return row > start && row < start + height;
  });
}
